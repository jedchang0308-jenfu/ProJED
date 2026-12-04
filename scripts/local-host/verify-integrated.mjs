import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';

const origin = 'http://127.0.0.1:22442', brokerOrigin = 'http://localhost:22400';
const token = randomBytes(32).toString('base64url');
const identitySubject = 'dev021-projed-'+randomBytes(8).toString('hex');
const principalId = 'principal-'+identitySubject;
const localUserId = randomUUID();
const people = [
  {identitySubject,principalId,employeeId:'dev021-employee',localUserId,label:'中央測試管理員',mappingRevision:'1',authEpoch:1,role:'owner'},
  {identitySubject:identitySubject+'-viewer',principalId:principalId+'-viewer',localUserId:randomUUID(),
    employeeId:'dev021-employee',label:'中央唯讀人員',mappingRevision:'1',authEpoch:1,role:'viewer'},
  {identitySubject:identitySubject+'-outsider',principalId:principalId+'-outsider',localUserId:randomUUID(),
    employeeId:'dev021-employee',label:'中央非成員',mappingRevision:'1',authEpoch:1,role:null},
];
let selectedPerson = people[0];
const privateRoot = resolve('output/local-host/integrated-private');
mkdirSync(privateRoot,{recursive:true});
writeFileSync(privateRoot+'/portal.json',JSON.stringify({brokerOrigin,callerToken:token}));
writeFileSync(privateRoot+'/accounts.json',JSON.stringify(people));
let epoch = 1, exchanges = 0;
const settings = JSON.parse(readFileSync('output/local-host/data/settings.json'));
const owner = new pg.Client({host:'127.0.0.1',port:settings.databasePort,user:'postgres',password:settings.password,database:settings.databaseName});
await owner.connect();
try {
  assert.match(settings.databaseName,/^dev139_s3_[a-f0-9]{32}$/);
  const known = await owner.query("SELECT to_regclass('orgmaster_contract.v_projed_application_administrators_v1') AS projection,to_regclass('orgmaster_contract.projed_administration_fixture_v1') AS fixture");
  if (known.rows[0].projection && !known.rows[0].fixture) throw Error('This verifier cannot overwrite a real owner projection.');
  if (!known.rows[0].projection) await owner.query(readFileSync('scripts/local-host/admin-projection-fixture.sql','utf8'));
  else {
    await owner.query('ALTER TABLE orgmaster_contract.projed_administration_fixture_v1 ADD COLUMN IF NOT EXISTS valid_until timestamptz');
    const definition=readFileSync('scripts/local-host/admin-projection-fixture.sql','utf8');
    await owner.query(definition.slice(definition.indexOf('CREATE VIEW'),definition.indexOf('REVOKE ALL')).replace('CREATE VIEW','CREATE OR REPLACE VIEW'));
  }
  await owner.query("INSERT INTO orgmaster_contract.projed_administration_fixture_v1(principal_id,employee_id,grant_id) VALUES($1,'dev021-employee',$2)",[principalId,randomUUID()]);
} finally { await owner.end(); }
const codes = new Map();
const broker = createServer(async (request,response) => {
  const url = new URL(request.url,brokerOrigin);
  if (url.pathname === '/api/sso/authorize') {
    const code = randomBytes(32).toString('base64url');
    codes.set(code,{challenge:url.searchParams.get('code_challenge'),callback:url.searchParams.get('redirect_uri')});
    const callback = new URL(url.searchParams.get('redirect_uri'));
    callback.search = new URLSearchParams({code,state:url.searchParams.get('state'),iss:brokerOrigin+'/api/sso'}).toString();
    response.writeHead(303,{location:callback.href});response.end();return;
  }
  if (url.pathname !== '/api/sso/token' || request.headers['x-jenfu-service-identity'] !== 'Bearer '+token) {
    response.writeHead(403);response.end();return;
  }
  let body = '';
  for await (const part of request) body += part;
  const form = new URLSearchParams(body), stored = codes.get(form.get('code'));
  codes.delete(form.get('code'));
  if (!stored || stored.callback !== form.get('redirect_uri')
    || createHash('sha256').update(form.get('code_verifier')).digest('base64url') !== stored.challenge) {
    response.writeHead(401);response.end();return;
  }
  exchanges++;
  const now = Date.now();
  response.writeHead(200,{'content-type':'application/json'});
  response.end(JSON.stringify({contractVersion:'jenfu.local-host-handoff.v1',issuer:brokerOrigin+'/api/sso',
    audience:'projed',source:'central-test',identity:{identityIssuer:'urn:jenfu:local-principal-sandbox',
      identitySubject:selectedPerson.identitySubject,principalId:selectedPerson.principalId,employeeId:'dev021-employee'},
    mappingRevision:'1',authState:{authEpoch:epoch,revokedBefore:null},authenticatedAt:new Date(now-1000).toISOString(),
    issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString(),
    sourceSessionExpiresAt:new Date(now+3600000).toISOString(),authorization:null}));
});
await new Promise(done => broker.listen(22400,'127.0.0.1',done));
const child = spawn(process.execPath,['--import','tsx','scripts/local-host/main.ts','--integrated'],{
  env:{...process.env,PROJED_LOCAL_PORT:'22442',PROJED_LOCAL_PORTAL_BINDING:privateRoot+'/portal.json',
    PROJED_LOCAL_ACCOUNT_BINDING:privateRoot+'/accounts.json'},windowsHide:true,stdio:['pipe','pipe','pipe']});
let log = '';
child.stdout.on('data',part => {log += part;});
child.stderr.on('data',part => {log += part;});
async function login() {
  const start = await fetch(origin+'/api/v1/session/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({entry:'main',returnPath:'/?workspace=64d753a4-7471-45eb-9ec1-8ba0907755a1'})});
  assert.equal(start.status,200,await start.clone().text());
  const cookie = start.headers.get('set-cookie').split(';')[0];
  const authorize = await fetch((await start.json()).data.authorizationUrl,{redirect:'manual'});
  const callback = await fetch(authorize.headers.get('location'),{redirect:'manual',headers:{cookie}});
  return callback;
}
try {
  for (let i=0;i<120;i++) {
    if (child.exitCode !== null) throw Error(log);
    if (log.includes('local-host-ready')) break;
    await setTimeout(250);
  }
  assert.ok(log.includes('local-host-ready'),log);
  let callback = await login();
  assert.equal(callback.status,303,await callback.text());
  const cookie = callback.headers.get('set-cookie').split(';')[0];
  let session = await fetch(origin+'/api/v1/session',{headers:{cookie}});
  assert.equal(session.status,200,await session.clone().text());
  const {data} = await session.json();
  assert.equal(data.localUserId,localUserId);
  const before = exchanges;
  const board = '/api/v1/workspaces/64d753a4-7471-45eb-9ec1-8ba0907755a1/boards/64d753a4-7471-45eb-9ec1-8ba0907755a2/tasks';
  const tasks = await fetch(origin+board,{headers:{cookie,
    'x-projed-expected-account-id':data.localUserId,'x-projed-expected-context-id':data.authContextId}});
  assert.equal(tasks.status,200,await tasks.clone().text());
  const rows = (await tasks.json()).data;
  assert.ok(JSON.stringify(rows).includes('DEV-021 isolated persisted task'));
  const task = rows.find(row => row.title === 'DEV-021 isolated persisted task');
  const editedTitle = 'DEV-021 central edit '+randomUUID();
  const write = await fetch(origin+board+'/'+task.id,{method:'PATCH',headers:{cookie,origin,'content-type':'application/json',
    'x-projed-expected-account-id':data.localUserId,'x-projed-expected-context-id':data.authContextId},body:JSON.stringify({title:editedTitle})});
  assert.equal(write.status,200,await write.text());
  const localOrigin = 'http://localhost:22441';
  const localLogin = await fetch(localOrigin+'/api/local-host/login',{method:'POST',
    headers:{origin:localOrigin,'content-type':'application/json'},body:JSON.stringify({person:'admin'})});
  const localCookie = localLogin.headers.get('set-cookie').split(';')[0];
  const localSession = (await (await fetch(localOrigin+'/api/v1/session',{headers:{cookie:localCookie}})).json()).data;
  const localRead = await fetch(localOrigin+board,{headers:{cookie:localCookie,
    'x-projed-expected-account-id':localSession.localUserId,'x-projed-expected-context-id':localSession.authContextId}});
  assert.ok(JSON.stringify(await localRead.json()).includes(editedTitle));
  assert.equal((await fetch(origin+'/api/v1/session',{headers:{cookie:localCookie}})).status,401);
  assert.equal(exchanges,before);
  for (const person of people.slice(1)) {
    selectedPerson = person;
    const restricted = await login();
    assert.equal(restricted.status,303);
    const restrictedCookie = restricted.headers.get('set-cookie').split(';')[0];
    const restrictedSession = (await (await fetch(origin+'/api/v1/session',{headers:{cookie:restrictedCookie}})).json()).data;
    const headers = {cookie:restrictedCookie,origin,'content-type':'application/json',
      'x-projed-expected-account-id':restrictedSession.localUserId,'x-projed-expected-context-id':restrictedSession.authContextId};
    if (person.role === 'viewer') {
      assert.equal((await fetch(origin+board+'/'+task.id,{method:'PATCH',headers,body:JSON.stringify({title:'forbidden'})})).status,403);
    } else {
      assert.ok([403,404].includes((await fetch(origin+board,{headers})).status));
    }
  }
  selectedPerson = people[0];
  const admin = new pg.Client({host:'127.0.0.1',port:settings.databasePort,user:'postgres',password:settings.password,database:settings.databaseName});
  await admin.connect();
  try {
    const audit = await admin.query('SELECT DISTINCT source FROM projed_local.task_edits WHERE task_id=$1',[task.storageId ?? task.id]);
    assert.ok(audit.rows.some(row => row.source === 'standalone'));
    assert.ok(audit.rows.some(row => row.source === 'central-test'));
    await admin.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN CREATE ROLE jenfu_orgmaster_migrator NOLOGIN; END IF; END $$");
    const grants = 'DO $$ BEGIN'+readFileSync('scripts/local-host/revocation.sql','utf8').split('DO $$ BEGIN')[1];
    await admin.query(grants);
    await admin.query('GRANT USAGE ON SCHEMA orgmaster_contract TO jenfu_orgmaster_migrator');
    await admin.query('GRANT SELECT,UPDATE(status,administration_version) ON orgmaster_contract.projed_administration_fixture_v1 TO jenfu_orgmaster_migrator');
    await admin.query('BEGIN');
    await admin.query('SET LOCAL ROLE jenfu_orgmaster_migrator');
    const result = await admin.query("SELECT * FROM projed_contract.invalidate_test_sessions_v1('urn:jenfu:local-principal-sandbox',$1,$2,'1',1,'1',2)",[identitySubject,principalId]);
    assert.equal(result.rows.length,1);
    await admin.query("UPDATE orgmaster_contract.projed_administration_fixture_v1 SET status='revoked',administration_version=administration_version+1 WHERE principal_id=$1",[principalId]);
    await admin.query('COMMIT');
    session = await fetch(origin+'/api/v1/session',{headers:{cookie}});
    assert.equal(session.status,401);
    callback = await login();
    assert.equal(callback.status,401);
    epoch = 2;
    callback = await login();
    assert.equal(callback.status,303,await callback.text());
    const afterCookie = callback.headers.get('set-cookie').split(';')[0];
    const afterSession = (await (await fetch(origin+'/api/v1/session',{headers:{cookie:afterCookie}})).json()).data;
    const stored = await admin.query("SELECT permission_snapshot FROM projed_core.app_sessions WHERE context_id=$1",[afterSession.authContextId]);
    assert.equal(stored.rows[0].permission_snapshot.applicationAdministration,undefined);
    const deadline=Date.now()+3000;
    await admin.query("UPDATE orgmaster_contract.projed_administration_fixture_v1 SET status='active',administration_version=administration_version+1,valid_until=$2 WHERE principal_id=$1",[principalId,new Date(deadline)]);
    callback=await login();
    assert.equal(callback.status,303);
    const expiringCookie=callback.headers.get('set-cookie').split(';')[0];
    const expiringSession=(await (await fetch(origin+'/api/v1/session',{headers:{cookie:expiringCookie}})).json()).data;
    const expiry=(await admin.query('SELECT expires_at_ms,permission_snapshot FROM projed_core.app_sessions WHERE context_id=$1',[expiringSession.authContextId])).rows[0];
    assert.equal(Number(expiry.expires_at_ms),deadline);
    assert.equal(expiry.permission_snapshot.applicationAdministration.expiresAtMs,deadline);
    await setTimeout(Math.max(0,deadline-Date.now())+100);
    assert.equal((await fetch(origin+'/api/v1/session',{headers:{cookie:expiringCookie}})).status,401);
  } finally { await admin.end(); }
  writeFileSync('output/local-host/integrated.json',JSON.stringify({status:'PASS',provider:'LOCAL_SIMULATION',
    results:['PKCE and single token exchange','independent central UUID','cross-mode task read and update',
      'central viewer write denied and nonmember read denied','standalone cookie rejected at integrated origin',
      'durable task audit distinguishes standalone and central-test',
      'App administrator removed before publication and new session loses full-access snapshot',
      'natural administrative expiry caps native Session and rejects the old cookie',
      'normal reads issue zero upstream authorization requests','native SQL guard invalidation','old epoch login rejected','new epoch login restored']},null,2));
  console.log('PASS integrated local simulation and native SQL revocation');
} finally {
  child.stdin.write('stop\n');
  await Promise.race([new Promise(done => child.once('exit',done)),setTimeout(10000)]);
  if (child.exitCode === null) child.kill();
  await new Promise(done => broker.close(done));
  writeFileSync('output/local-host/integrated-runtime.log',log);
}
