import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';
import {seedCentralPeople} from './accounts.ts';
import {reconcileCentralPeople} from './central-authority.ts';

const origin='http://127.0.0.1:22447',brokerOrigin='http://localhost:22446';
const settings=JSON.parse(readFileSync(resolve(process.env.PROJED_LOCAL_DATA_ROOT??'output/local-host/data','settings.json')));
assert.match(settings.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
const admin=new pg.Client({host:'127.0.0.1',port:settings.databasePort,user:'postgres',password:settings.password,database:settings.databaseName});
await admin.connect();
const suffix=randomBytes(8).toString('hex');
const people=['admin','viewer'].map((key,index)=>({identitySubject:'fence-'+key+'-'+suffix,principalId:'fence-'+key+'-'+suffix,
 employeeId:'fence-employee',localUserId:randomUUID(),label:'Fence '+key,mappingRevision:'1',authEpoch:1,role:index?'viewer':null}));
const principal=people[0].principalId;
await admin.query('BEGIN');
try {
 const known=(await admin.query("SELECT to_regclass('orgmaster_contract.v_projed_application_administrators_v1') AS projection,to_regclass('orgmaster_contract.projed_administration_fixture_v1') AS fixture")).rows[0];
 if(known.projection&&!known.fixture)throw Error('Never replace a real owner projection.');
 await admin.query(readFileSync('scripts/local-host/admin-projection-fixture.sql','utf8'));
 await seedCentralPeople(admin,people);
 await admin.query("INSERT INTO orgmaster_contract.projed_administration_fixture_v1(principal_id,employee_id,grant_id) VALUES($1,'fence-employee',$2)",[principal,randomUUID()]);
 for(const role of ['jenfu_orgmaster_migrator','jenfu_platform_migrator']){
  if(!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount)await admin.query('CREATE ROLE '+role+' NOLOGIN');
 }
 const migration=readFileSync('db/migrations/0057_principal_session_fence_v1.sql','utf8');
 await admin.query(migration.slice(migration.lastIndexOf('DO $$')));
 const acl=readFileSync('db/migrations/0058_principal_session_fence_acl_v1.sql','utf8');
 await admin.query(acl.slice(0,acl.indexOf('-- Qualify')));
 await admin.query(readFileSync('scripts/local-host/revocation-global-caller-v2.sql','utf8'));
 await admin.query('GRANT USAGE ON SCHEMA orgmaster_contract TO jenfu_orgmaster_migrator');
 await admin.query('GRANT SELECT,UPDATE(status,administration_version) ON orgmaster_contract.projed_administration_fixture_v1 TO jenfu_orgmaster_migrator');
 await admin.query('COMMIT');
}catch(error){await admin.query('ROLLBACK');await admin.end();throw error;}
const privateRoot=resolve('output/local-host/principal-fence-private');mkdirSync(privateRoot,{recursive:true});
const caller=randomBytes(32).toString('base64url');
writeFileSync(privateRoot+'/portal.json',JSON.stringify({brokerOrigin,callerToken:caller}),{mode:0o600});
const codes=new Map();let selected=people[0],exchanges=0,publication=15;
const broker=createServer(async(request,response)=>{
 const url=new URL(request.url,brokerOrigin);
 if(url.pathname==='/api/sso/authorize'){
  const code=randomBytes(32).toString('base64url');
  codes.set(code,{person:{...selected},publication,callback:url.searchParams.get('redirect_uri'),challenge:url.searchParams.get('code_challenge')});
  const callback=new URL(url.searchParams.get('redirect_uri'));callback.search=new URLSearchParams({code,state:url.searchParams.get('state'),iss:brokerOrigin+'/api/sso'}).toString();
  response.writeHead(303,{location:callback.href});response.end();return;
 }
 if(url.pathname!=='/api/sso/token'||request.headers['x-jenfu-service-identity']!=='Bearer '+caller){response.writeHead(403);response.end();return;}
 let text='';for await(const part of request)text+=part;
 const form=new URLSearchParams(text),entry=codes.get(form.get('code'));codes.delete(form.get('code'));
 if(!entry||entry.callback!==form.get('redirect_uri')||entry.challenge!==createHash('sha256').update(form.get('code_verifier')).digest('base64url')){response.writeHead(401);response.end();return;}
 // Windows processes can observe adjacent wall-clock ticks. Keep the synthetic
 // issuer safely in the past; the product still rejects future-issued proofs.
 const now=Date.now()-1000;exchanges++;response.writeHead(200,{'content-type':'application/json'});
 response.end(JSON.stringify({contractVersion:'jenfu.local-host-handoff.v1',issuer:brokerOrigin+'/api/sso',audience:'projed',source:'central-test',
  identity:{identityIssuer:'urn:jenfu:local-principal-sandbox',identitySubject:entry.person.identitySubject,principalId:entry.person.principalId,employeeId:'fence-employee'},
  mappingRevision:String(entry.publication),authState:{authEpoch:entry.person.authEpoch,revokedBefore:null},authenticatedAt:new Date(now-1000).toISOString(),issuedAt:new Date(now).toISOString(),
  expiresAt:new Date(now+60000).toISOString(),sourceSessionExpiresAt:new Date(now+3600000).toISOString(),authorization:null}));
});
await new Promise((done,reject)=>{broker.once('error',reject);broker.listen(22446,'127.0.0.1',done);});
const child=spawn(process.execPath,['--import','tsx','scripts/local-host/main.ts','--integrated'],{env:{...process.env,PROJED_LOCAL_PORT:'22447',PROJED_LOCAL_PORTAL_BINDING:privateRoot+'/portal.json'},windowsHide:true,stdio:['pipe','pipe','pipe']});
let log='';child.stdout.on('data',data=>{log+=data;});child.stderr.on('data',data=>{log+=data;});child.stdin.on('error',()=>{});
const results=[];
async function start(person){selected=person;const r=await fetch(origin+'/api/v1/session/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({entry:'main',returnPath:'/'})});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];const next=await fetch((await r.json()).data.authorizationUrl,{redirect:'manual'});assert.equal(next.status,303);return {cookie,url:next.headers.get('location')};}
async function finish(intent,status=303){const r=await fetch(intent.url,{headers:{cookie:intent.cookie},redirect:'manual'});assert.equal(r.status,status,'callback status; latest sanitized refusal: '+(log.split(/\r?\n/).filter(line=>line.startsWith('{"event":"local-host-callback-refused"')).at(-1)??'none'));return status===303?r.headers.get('set-cookie').split(';')[0]:null;}
const login=async person=>finish(await start(person));
const status=async cookie=>(await fetch(origin+'/api/v1/session',{headers:{cookie}})).status;
async function snapshot(cookie){const session=(await(await fetch(origin+'/api/v1/session',{headers:{cookie}})).json()).data;return(await admin.query('SELECT permission_snapshot FROM projed_core.app_sessions WHERE context_id=$1',[session.authContextId])).rows[0].permission_snapshot;}
async function publish(operation,expected,grantStatus,rollback=false){await admin.query('BEGIN');try{await admin.query('SET LOCAL ROLE jenfu_orgmaster_migrator');const r=(await admin.query('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,$3)',[principal,operation,expected])).rows[0];await admin.query('UPDATE orgmaster_contract.projed_administration_fixture_v1 SET status=$2,administration_version=administration_version+1 WHERE principal_id=$1',[principal,grantStatus]);await admin.query(rollback?'ROLLBACK':'COMMIT');if(!rollback)publication++;return r;}catch(error){await admin.query('ROLLBACK');throw error;}}
async function publisherQuery(sql,values,role='jenfu_orgmaster_migrator'){await admin.query('BEGIN');try{await admin.query('SET LOCAL ROLE '+role);const r=await admin.query(sql,values);await admin.query('COMMIT');return r;}catch(error){await admin.query('ROLLBACK');throw error;}}
try {
 for(let attempt=0;attempt<120&&!log.includes('local-host-ready');attempt++){if(child.exitCode!==null)throw Error('Task runtime exited');await wait(250);}
 assert.ok(log.includes('local-host-ready'));
 // Only the nonce-owned DB receives these versioned synthetic owner fixtures.
 const hasFixture=(await admin.query("SELECT to_regclass('orgmaster_contract.central_authority_fixture_v1') AS fixture,to_regclass('orgmaster_contract.v_active_principal_mappings_v1') AS source,to_regprocedure('platform_contract.read_principal_auth_state_v3(text)') AS epoch")).rows[0];
 if((hasFixture.source||hasFixture.epoch)&&!hasFixture.fixture)throw Error('Never replace a real canonical authority.');
 if(!hasFixture.fixture){
  await admin.query(`CREATE TABLE orgmaster_contract.central_authority_fixture_v1(principal_id text PRIMARY KEY,employee_id text,mapping_version bigint,auth_epoch bigint,active boolean);
   CREATE VIEW orgmaster_contract.v_active_principal_mappings_v1 AS SELECT 'organization.active-principal.v1'::text contract_version,'urn:jenfu:local-principal-sandbox'::text principal_issuer,principal_id principal_subject,principal_id,employee_id,mapping_version,'active'::text employee_status FROM orgmaster_contract.central_authority_fixture_v1 WHERE active;
   CREATE SCHEMA IF NOT EXISTS platform_contract;
   CREATE FUNCTION platform_contract.read_principal_auth_state_v3(text) RETURNS TABLE(principal_id text,auth_epoch bigint) LANGUAGE sql AS 'SELECT principal_id,auth_epoch FROM orgmaster_contract.central_authority_fixture_v1 WHERE principal_id=$1 AND active';
   REVOKE ALL ON orgmaster_contract.central_authority_fixture_v1,orgmaster_contract.v_active_principal_mappings_v1 FROM PUBLIC;
   REVOKE ALL ON FUNCTION platform_contract.read_principal_auth_state_v3(text) FROM PUBLIC`);
 }
 if(!(await admin.query('SELECT * FROM orgmaster_contract.v_active_principal_mappings_v1 LIMIT 0')).fields.some(field=>field.name==='contract_version')){
  await admin.query(`CREATE OR REPLACE VIEW orgmaster_contract.v_active_principal_mappings_v1 AS SELECT 'urn:jenfu:local-principal-sandbox'::text principal_issuer,principal_id principal_subject,principal_id,employee_id,mapping_version,'active'::text employee_status,'organization.active-principal.v1'::text contract_version FROM orgmaster_contract.central_authority_fixture_v1 WHERE active`);
 }
 const provenance=JSON.parse(readFileSync('qa/dev-139/local-host/orgmaster-authority-provenance.json'));
 for(const artifact of provenance.artifacts)assert.equal(createHash('sha256').update(readFileSync('qa/dev-139/local-host/'+artifact.file)).digest('hex'),artifact.sha256);
 await admin.query(`CREATE SCHEMA IF NOT EXISTS orgmaster_core;
  CREATE TABLE IF NOT EXISTS orgmaster_core.principal_lifecycle_events_v2(event_id uuid PRIMARY KEY,reason_code text,snapshot_text text);
  CREATE TABLE IF NOT EXISTS orgmaster_core.principal_lifecycle_delivery_v2(event_id uuid PRIMARY KEY,status text);
  GRANT USAGE,CREATE ON SCHEMA orgmaster_core,orgmaster_contract TO jenfu_orgmaster_migrator;
  GRANT SELECT ON orgmaster_core.principal_lifecycle_events_v2,orgmaster_core.principal_lifecycle_delivery_v2 TO jenfu_orgmaster_migrator;
  CREATE OR REPLACE VIEW orgmaster_contract.v_principal_lifecycle_targets_v2 AS SELECT event_id::text,p.value->>'principalId' principal_id FROM orgmaster_core.principal_lifecycle_events_v2 CROSS JOIN LATERAL jsonb_array_elements(snapshot_text::jsonb->'principals') p(value);
  CREATE OR REPLACE VIEW orgmaster_contract.v_active_principal_accounts_v1 AS SELECT principal_id,'active'::text employee_status FROM orgmaster_contract.central_authority_fixture_v1 WHERE active;
  GRANT SELECT ON orgmaster_contract.v_principal_lifecycle_targets_v2,orgmaster_contract.v_active_principal_accounts_v1 TO jenfu_orgmaster_migrator`);
 const scopeSql=readFileSync('qa/dev-139/local-host/orgmaster-083-scope.sql','utf8');
 if(!(await admin.query("SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='orgmaster_core' AND p.proname='lifecycle_blocks_application_v1'")).rowCount){
  await admin.query(scopeSql);await admin.query('ALTER FUNCTION orgmaster_core.lifecycle_blocks_application_v1(uuid,text,text) OWNER TO jenfu_orgmaster_migrator');
  await admin.query('REVOKE ALL ON FUNCTION orgmaster_core.lifecycle_blocks_application_v1(uuid,text,text) FROM PUBLIC');
 }
 const admissionBody=(await admin.query("SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='orgmaster_contract' AND p.proname='read_projed_authority_admission_v1'")).rows[0]?.prosrc;
 const producerSql=readFileSync('qa/dev-139/local-host/orgmaster-087.sql','utf8');
 if(admissionBody?.includes('central_pending_fixture_v1'))await admin.query('DROP FUNCTION orgmaster_contract.read_projed_authority_admission_v1(text)');
 else if(admissionBody&&!producerSql.includes(admissionBody))throw Error('Producer authority fixture source drift.');
 if(!admissionBody||admissionBody.includes('central_pending_fixture_v1'))await admin.query(producerSql);
 const ownerAclStart=producerSql.indexOf('DO $owner_acl$'),ownerAclEnd=producerSql.indexOf('$owner_acl$;',ownerAclStart)+12;
 assert.ok(ownerAclStart>=0&&ownerAclEnd>ownerAclStart);await admin.query(producerSql.slice(ownerAclStart,ownerAclEnd));
 const ownerAdmissionFunctionSha256=createHash('sha256').update((await admin.query("SELECT pg_get_functiondef('orgmaster_contract.read_projed_authority_admission_v1(text)'::regprocedure) AS definition")).rows[0].definition).digest('hex');
 const unknownAdmission=await admin.query('SELECT * FROM orgmaster_contract.read_projed_authority_admission_v1($1)',['unknown-'+suffix]);
 assert.equal(unknownAdmission.rowCount,1);assert.equal(unknownAdmission.rows[0].ready,false);
 await admin.query('BEGIN');try{await admin.query('SET LOCAL ROLE projed_migrator_disposable');
  assert.equal((await admin.query('SELECT * FROM orgmaster_contract.read_projed_authority_admission_v1($1)',['unknown-'+suffix])).rows[0].ready,false);
 }finally{await admin.query('ROLLBACK');}
 const readerAcl=(await admin.query("SELECT has_function_privilege('projed_runtime_disposable',p.oid,'EXECUTE') AS runtime,has_function_privilege('projed_migrator_disposable',p.oid,'EXECUTE') AS owner FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='orgmaster_contract' AND p.proname='read_projed_authority_admission_v1'")).rows[0];
 assert.equal(readerAcl.runtime,false);assert.equal(readerAcl.owner,true);
 const pending={identitySubject:'bootstrap-'+suffix,principalId:'bootstrap-'+suffix,employeeId:'fence-employee',localUserId:randomUUID(),label:'Unbound placeholder',mappingRevision:'1',authEpoch:1,role:null};
 // Keep login state independent of the local session and its permission snapshot.
 await admin.query(`CREATE TABLE IF NOT EXISTS platform_contract.fence_login_fixture(principal text PRIMARY KEY,epoch bigint)`);
 if(!(await admin.query("SELECT to_regprocedure('platform_contract.login_active_v1(text,bigint,text)') AS login")).rows[0].login){
  await admin.query(`CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text) RETURNS boolean
   LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $login$
   SELECT EXISTS(SELECT FROM platform_contract.fence_login_fixture WHERE principal=$1 AND epoch=$2 AND $3='portal')
   $login$;
   REVOKE ALL ON FUNCTION platform_contract.login_active_v1(text,bigint,text) FROM PUBLIC;
   GRANT USAGE ON SCHEMA platform_contract TO projed_runtime_disposable;
   GRANT EXECUTE ON FUNCTION platform_contract.login_active_v1(text,bigint,text) TO projed_runtime_disposable`);
 }
 for(const person of [...people,{...pending,authEpoch:0}])await admin.query(
  'INSERT INTO platform_contract.fence_login_fixture VALUES ($1,$2)',[person.principalId,person.authEpoch]);
 await seedCentralPeople(admin,[pending],true);
 await admin.query('INSERT INTO orgmaster_contract.central_authority_fixture_v1 VALUES($1,$2,15,0,true)',[pending.principalId,pending.employeeId]);
 async function reconcile(entries=[pending]){await admin.query('BEGIN');try{const result=await reconcileCentralPeople(admin,entries);await admin.query('COMMIT');return result;}catch(error){await admin.query('ROLLBACK');throw error;}}
 await assert.rejects(reconcile([{...pending,authEpoch:0}]),/Placeholder CAS/);
 const firstBinding=(await reconcile())[0];assert.equal(firstBinding.firstBinding,true);assert.equal(firstBinding.authEpoch,0);assert.equal(firstBinding.mappingPublicationFloor,'15');
 assert.equal((await reconcile())[0].firstBinding,false);
 const bound=await login({...pending,authEpoch:0});assert.equal(await status(bound),200);
 results.push('first canonical bind preserves UUID and binds actual zero epoch without a global bump; exact replay is idempotent');
 await admin.query('UPDATE orgmaster_contract.central_authority_fixture_v1 SET mapping_version=16 WHERE principal_id=$1',[pending.principalId]);
 publication=16;assert.equal(await status(await login({...pending,authEpoch:0})),200);assert.equal(await status(bound),200);
 const beforeReplay=(await admin.query('SELECT generation FROM projed_contract.v_principal_session_fences_v1 WHERE principal_id=$1',[pending.principalId])).rows;
 const beforeXmin=(await admin.query('SELECT xmin::text FROM projed_local.people WHERE principal_id=$1',[pending.principalId])).rows;
 assert.equal((await reconcile())[0].mappingPublicationFloor,'15');assert.equal(await status(bound),200);
 assert.deepEqual((await admin.query('SELECT xmin::text FROM projed_local.people WHERE principal_id=$1',[pending.principalId])).rows,beforeXmin);
 assert.deepEqual((await admin.query('SELECT generation FROM projed_contract.v_principal_session_fences_v1 WHERE principal_id=$1',[pending.principalId])).rows,beforeReplay);
 results.push('publication advances through normal callback without re-seeding or invalidating the existing Session');
 const pendingEvent=randomUUID();const eventSnapshot=apps=>JSON.stringify({principals:[{principalId:pending.principalId,affectedApplicationIds:apps}]});
 await admin.query("INSERT INTO orgmaster_core.principal_lifecycle_events_v2 VALUES($1,'administration_changed',$2)",[pendingEvent,eventSnapshot(['projed'])]);
 await admin.query("INSERT INTO orgmaster_core.principal_lifecycle_delivery_v2 VALUES($1,'pending')",[pendingEvent]);
 await assert.rejects(reconcile(),/publication is pending/);
 await admin.query("UPDATE orgmaster_core.principal_lifecycle_events_v2 SET reason_code='identity_changed' WHERE event_id=$1",[pendingEvent]);
 await assert.rejects(reconcile(),/publication is pending/);
 await admin.query("UPDATE orgmaster_core.principal_lifecycle_events_v2 SET reason_code='administration_changed',snapshot_text=$2 WHERE event_id=$1",[pendingEvent,eventSnapshot(['ai-pdm'])]);
 assert.equal((await reconcile())[0].firstBinding,false);assert.equal(await status(bound),200);
 results.push('real-PG reconcile rejects identity and ProJet pending despite active canonical, permits unrelated-App pending, and replay preserves floor/generation/Session');
 publication=14;await finish(await start({...pending,authEpoch:0}),401);publication=16;
 await admin.query('UPDATE orgmaster_contract.central_authority_fixture_v1 SET mapping_version=14 WHERE principal_id=$1',[pending.principalId]);
 await assert.rejects(reconcile(),/rollback/);await admin.query('UPDATE orgmaster_contract.central_authority_fixture_v1 SET mapping_version=16,auth_epoch=1 WHERE principal_id=$1',[pending.principalId]);
 await assert.rejects(reconcile(),/global change/);await admin.query('UPDATE orgmaster_contract.central_authority_fixture_v1 SET auth_epoch=0,active=false WHERE principal_id=$1',[pending.principalId]);
 await assert.rejects(reconcile(),/pending/);await admin.query('UPDATE orgmaster_contract.central_authority_fixture_v1 SET active=true,employee_id=$2 WHERE principal_id=$1',[pending.principalId,'wrong-employee']);
 await assert.rejects(reconcile(),/Canonical identity/);await admin.query('UPDATE orgmaster_contract.central_authority_fixture_v1 SET employee_id=$2 WHERE principal_id=$1',[pending.principalId,pending.employeeId]);
 results.push('normal reconcile and callbacks reject publication rollback, global epoch drift, pending publication and changed Employee');
 await admin.query('BEGIN');try{
  await admin.query('UPDATE projed_local.people SET authority_bound=false WHERE principal_id=$1',[pending.principalId]);
  await assert.rejects(reconcileCentralPeople(admin,[{...pending,mappingRevision:'15',authEpoch:0}]),/established identity/);
 }finally{await admin.query('ROLLBACK');}
 assert.equal((await admin.query('SELECT authority_bound FROM projed_local.people WHERE principal_id=$1',[pending.principalId])).rows[0].authority_bound,true);
 results.push('historical verified Sessions prevent placeholder reuse and transaction rollback preserves the original binding');
 const partial={...pending,identitySubject:'partial-'+suffix,principalId:'partial-'+suffix,localUserId:randomUUID()};
 await admin.query('UPDATE orgmaster_core.principal_lifecycle_events_v2 SET snapshot_text=$2 WHERE event_id=$1',[pendingEvent,eventSnapshot(['projed'])]);
 await seedCentralPeople(admin,[partial],true);await admin.query('INSERT INTO orgmaster_contract.central_authority_fixture_v1 VALUES($1,$2,16,0,true)',[partial.principalId,partial.employeeId]);
 await assert.rejects(reconcile([partial,{...pending,employeeId:'wrong'}]),/Immutable central identity/);
 assert.equal((await admin.query('SELECT authority_bound FROM projed_local.people WHERE principal_id=$1',[partial.principalId])).rows[0].authority_bound,false);
 assert.equal((await admin.query('SELECT 1 FROM projed_contract.v_principal_session_fences_v1 WHERE principal_id=$1',[partial.principalId])).rowCount,0);
 results.push('first-bind expected-placeholder CAS rejects drift and a later batch identity failure rolls back earlier binding and fence');
 const original=await login(people[0]),unrelated=await login(people[1]);
 assert.ok((await snapshot(original)).applicationAdministration);
 const oldIntent=await start(people[0]),otherIntent=await start(people[1]);
 const localOrigin='http://localhost:22441';const localLogin=await fetch(localOrigin+'/api/local-host/login',{method:'POST',headers:{origin:localOrigin,'content-type':'application/json'},body:JSON.stringify({person:'admin'})});assert.equal(localLogin.status,200);const standaloneCookie=localLogin.headers.get('set-cookie').split(';')[0];
 const operation=randomUUID();const revoked=await publish(operation,0,'revoked');assert.deepEqual(revoked,{invalidated_accounts:1,generation:'1',replayed:false});
 assert.equal(await status(original),401);assert.equal(await status(unrelated),200);
 await finish(oldIntent,401);assert.equal(await status(await finish(otherIntent)),200);
 assert.equal((await fetch(localOrigin+'/api/v1/session',{headers:{cookie:standaloneCookie}})).status,200);
 const downgraded=await login(people[0]);assert.equal((await snapshot(downgraded)).applicationAdministration,undefined);
 const globalState=(await admin.query('SELECT mapping_revision,auth_epoch FROM projed_local.people WHERE principal_id=$1',[principal])).rows[0];
 assert.deepEqual(globalState,{mapping_revision:'1',auth_epoch:'1'});
 results.push('App-only downgrade fences old native Session and in-flight old handoff; fresh same-global-epoch login loses admin');
 results.push('unrelated Principal old Session/old intent and standalone Session survive App-only change');
 const replay=(await publisherQuery('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,$3)',[principal,operation,0])).rows[0];assert.deepEqual(replay,{...revoked,replayed:true});assert.equal(await status(downgraded),200);
 await assert.rejects(publisherQuery('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,$3)',[principal,randomUUID(),0]),error=>error.code==='40001');
 await assert.rejects(publisherQuery('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,$3)',[principal,operation,1]),error=>error.code==='40001');
 results.push('exact cross-transaction replay does not bump guard; stale CAS and changed replay payload reject');
 const rolledBack=randomUUID();await publish(rolledBack,1,'active',true);assert.equal(await status(downgraded),200);
 assert.equal((await admin.query('SELECT 1 FROM projed_core.principal_session_fence_receipts_v1 WHERE operation_id=$1',[rolledBack])).rowCount,0);
 assert.equal((await snapshot(downgraded)).applicationAdministration,undefined);
 results.push('publication rollback restores App generation, guard, receipt and source grant together');
 const oldOrdinary=await start(people[0]);await publish(randomUUID(),1,'active');assert.equal(await status(downgraded),401);await finish(oldOrdinary,401);
 const upgraded=await login(people[0]);assert.ok((await snapshot(upgraded)).applicationAdministration);assert.equal(await status(unrelated),200);
 results.push('App-only upgrade rejects pre-upgrade intent; new same-global-epoch login receives full-access snapshot');
 await admin.query('BEGIN');try{await admin.query('SET LOCAL ROLE jenfu_orgmaster_migrator');const first=await admin.query('SELECT projed_contract.invalidate_principal_sessions_v1($1) AS affected',[principal]);const second=await admin.query('SELECT projed_contract.invalidate_principal_sessions_v1($1) AS affected',[principal]);assert.deepEqual(second.rows,first.rows);const fence=await admin.query('SELECT generation FROM projed_contract.v_principal_session_fences_v1 WHERE principal_id=$1',[principal]);assert.equal(fence.rows[0].generation,'3');await admin.query('ROLLBACK');}catch(error){await admin.query('ROLLBACK');throw error;}
 assert.equal(await status(upgraded),200);results.push('Org083 one-argument ABI repeats once within the same transaction and rolls back cleanly');
 const empty=(await publisherQuery('SELECT * FROM projed_contract.invalidate_principal_sessions_v1($1,$2,0)',['never-logged-'+suffix,randomUUID()])).rows[0];assert.equal(empty.invalidated_accounts,0);assert.equal(empty.generation,'1');
 results.push('never-logged Principal returns valid zero count and still records admission fence');
 const runtime=new pg.Client({host:'127.0.0.1',port:settings.databasePort,user:'projed_runtime_disposable',password:settings.rolePasswords.projed_runtime_disposable,database:settings.databaseName});await runtime.connect();try{
  await assert.rejects(runtime.query('UPDATE projed_local.people SET authority_bound=false'),error=>error.code==='42501');
  await assert.rejects(runtime.query('SELECT projed_contract.invalidate_principal_sessions_v1($1)',[principal]),error=>error.code==='42501');
  await assert.rejects(runtime.query('UPDATE projed_core.principal_session_fence_clock_v1 SET cursor=0'),error=>error.code==='42501');
  const liveHash=createHash('sha256').update(upgraded.split('=')[1]).digest('hex');
  const row=(await admin.query('SELECT * FROM projed_core.app_sessions WHERE token_hash=$1',[liveHash])).rows[0];
  const tokenHash=randomBytes(32).toString('hex'),context=randomUUID();
  await runtime.query('BEGIN');
  try {
   await runtime.query(`SELECT set_config('projed.session_token_hash',$1,true),set_config('projed.login_token_hash',$2,true),
    set_config('projed.actor_principal_id',$3,true),set_config('projed.actor_local_user_id',$4,true),set_config('projed.actor_context_id',$5,true),
    set_config('projed.actor_guard_revision',$6,true),set_config('projed.actor_entry','main',true),set_config('projed.actor_public_origin',$7,true),
    set_config('projed.login_principal_id',$8,true)`,[tokenHash,createHash('sha256').update(oldIntent.cookie.split('=')[1]).digest('hex'),row.identity.principalId,row.local_user_id,context,row.account_guard_revision,origin,people[1].principalId]);
   await assert.rejects(runtime.query(`INSERT INTO projed_core.app_sessions(token_hash,public_origin,entry,local_user_id,test_subject,context_id,
    account_guard_revision,identity,expires_at_ms,permission_snapshot) VALUES($1,$2,'main',$3,$4,$5,$6,$7,$8,$9)`,
    [tokenHash,origin,row.local_user_id,row.test_subject,context,row.account_guard_revision,row.identity,row.expires_at_ms,row.permission_snapshot]),error=>error.code==='28000');
  }finally{await runtime.query('ROLLBACK');}
 }finally{await runtime.end();}
 results.push('runtime cannot execute publisher hook or advance/rewind App fence clock');
 results.push('SQL INSERT independently rejects old intent even if server check is omitted and unrelated Principal GUC is supplied');
 const oldGlobal=await start(people[0]);const global=await publisherQuery("SELECT * FROM projed_contract.invalidate_test_sessions_v1('urn:jenfu:local-principal-sandbox',$1,$2,'1',1,'1',2)",[people[0].identitySubject,principal],'jenfu_platform_migrator');assert.equal(global.rowCount,1);
 assert.equal(await status(upgraded),401);await finish(oldGlobal,401);await finish(await start(people[0]),401);people[0].authEpoch=2;
 await admin.query('UPDATE platform_contract.fence_login_fixture SET epoch=2 WHERE principal=$1',[principal]);
 assert.equal(await status(await login(people[0])),200);assert.equal(await status(unrelated),200);
 results.push('original global epoch CAS still rejects old identity/handoff; exact new global epoch login works through Platform caller grant');
 writeFileSync('output/local-host/principal-fence.json',JSON.stringify({status:'PASS',scope:'SYNTHETIC_OWNER_REAL_POSTGRES_AND_NATIVE_HTTP',wire:'unchanged jenfu.local-host-handoff.v1 authorization:null',ownerAdmissionFunctionSha256,producerContractProvenance:provenance,results,principal,exchanges,otherApplicationRuntime:'NOT_TESTED_HERE; central integration owns actual other-App Session evidence'},null,2));
 console.log(JSON.stringify({status:'PASS',results}));
} finally {
 writeFileSync('output/local-host/principal-fence-runtime.log',log);
 if(child.exitCode===null){
  child.stdin.write('stop\n');
  await Promise.race([new Promise(done=>child.once('exit',done)),wait(10000)]);
 }
 await new Promise(done=>broker.close(done));
 writeFileSync('output/local-host/principal-fence-runtime.log',log);
 await admin.end();
}
if(child.exitCode===null)throw Error('Task runtime did not close normally');
