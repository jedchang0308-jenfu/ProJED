/** Owner-only preparation for the explicitly assigned DEV-021 disposable copy. */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {serializeLocalRuntimePaths} from './launch-options.mjs';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
import {sha256} from '../../server/config.js';
import {seedLocalWorkspace,seedCentralPeople,type CentralPerson} from './accounts.js';
import {authorityOwnerConnection,authorityDailyOwnerConnection,ensureCentralAuthoritySchema,ensureLocalSessionPolicySchema,reconcileCentralPeople} from './central-authority.js';

const args=process.argv.slice(2);
const daily=args.includes('--daily');
if(args.some(arg=>arg.startsWith('--')&&!['--daily','--authority-only','--reconcile'].includes(arg)))throw Error('Unknown local preparation option.');
const files=args.filter(arg=>!arg.startsWith('--'));
if(files.length<1||files.length>2)throw Error('Provide an owner connection file and optional exact account pins.');
const supplied=JSON.parse(readFileSync(files[0]!,'utf8'));
const managedFile=daily?supplied.managedBindingFile:undefined;
const cli=resolve('output/local-host/tools/node_modules/@jenfu/local-data-service/cli.mjs');
let native:{sandboxId:string;host:string;port:number;dataDirectory:string}|undefined;
if(daily){
 if(typeof managedFile!=='string'||!isAbsolute(managedFile))throw Error('Provide the exact installed managed daily binding file.');
 const binding=JSON.parse(readFileSync(managedFile,'utf8'));
 if(binding.version!==1||binding.mode!=='managed'||binding.sandboxId!=='shared-daily'||!isAbsolute(binding.clusterRoot??''))throw Error('A native managed shared-daily binding is required.');
 const installed=JSON.parse(readFileSync(resolve(cli,'../package.json'),'utf8'));
 if(installed.name!=='@jenfu/local-data-service'||installed.version!=='1.0.1')throw Error('Install the pinned local data-service 1.0.1 first.');
 const api=await import(pathToFileURL(resolve(cli,'../cluster.mjs')).href);
 native=await api.describeLocalPostgresCluster(binding.clusterRoot);
}
const connection=daily?authorityDailyOwnerConnection(supplied,native!):authorityOwnerConnection(supplied);
const port=connection.port;
const root=resolve(daily?'output/local-host/daily-private':'output/local-host/shared-private');
mkdirSync(root,{recursive:true});
const save=(name:string,value:unknown)=>writeFileSync(join(root,name),JSON.stringify(value,null,2),{mode:0o600});
const saveAuthorityReceipt=(value:unknown)=>{
  const receiptFile=join(root,'central-authority-reconcile-'+randomUUID()+'.json');
  const receipt=JSON.stringify(value,null,2);
  writeFileSync(receiptFile,receipt,{mode:0o600,flag:'wx'});
  save('central-authority-reconcile.json',{receiptFile,sha256:sha256(Buffer.from(receipt))});
};
const profilePath='config/dev-139/s3-local-shared.profile.json';
const bytes=readFileSync(profilePath),profile=JSON.parse(bytes.toString());
const client=new pg.Client(connection);
await client.connect();
try {
  const marker=(await client.query("SELECT current_database() AS db,session_user,inet_server_port() AS port,host(inet_server_addr()) AS host,current_setting('data_directory') AS directory,shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS sandbox,to_regprocedure('orgmaster_contract.read_projed_application_administrators_v1(text,text)') AS upstream,to_regnamespace('projed_core') AS app")).rows[0];
  const targetMatches=marker.db===connection.database&&marker.port===port&&marker.host==='127.0.0.1'&&marker.session_user==='postgres';
  if(!targetMatches||(daily?marker.directory.replaceAll('\\','/')!==native!.dataDirectory.replaceAll('\\','/'):
    marker.directory.replaceAll('\\','/')!==String(supplied.disposableDataDirectory??'').replaceAll('\\','/')
      ||!marker.sandbox?.startsWith('jenfu.local-principal-bootstrap.v1:')||!marker.upstream))throw Error('Wrong assigned local target.');
  await client.query("SELECT pg_advisory_lock(hashtextextended('projed:dev021-prepare:v1',0))");
  if(process.argv.includes('--authority-only')){
    if(!marker.app||!files[1])throw Error('Existing native schema and exact account pins required.');
    let bindings:unknown;
    await client.query('BEGIN');
    try{
      await ensureCentralAuthoritySchema(client);
      const people=JSON.parse(readFileSync(files[1]!,'utf8')) as CentralPerson[];
      await seedCentralPeople(client,people,true);
      if(process.argv.includes('--reconcile'))bindings=await reconcileCentralPeople(client,people);
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}
    const result={at:new Date().toISOString(),mode:'authority-only',status:bindings?'bound':'prepared',
      target:{host:marker.host,port:marker.port,database:marker.db,directory:marker.directory},bindings};
    saveAuthorityReceipt(result);console.log(JSON.stringify(result));
  }else{
  const credentialsFile=join(root,'role-passwords.json');
  if(marker.app&&!existsSync(credentialsFile))throw Error('Existing app schema is not owned by this preparation.');
  const passwords:Record<string,string>=existsSync(credentialsFile)?JSON.parse(readFileSync(credentialsFile,'utf8')):
    Object.fromEntries([profile.roles.migrator,profile.roles.importer,profile.roles.runtime].map(role=>[role,randomBytes(32).toString('hex')]));
  if(!marker.app){
    await client.query('BEGIN');
    try {
      for(const role of Object.values(profile.roles) as string[]){
        const existing=(await client.query('SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=$1',[role])).rows[0];
        if(existing&&Object.values(existing).some(Boolean))throw Error('Unsafe existing app role.');
        if(!existing)await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`);
        if(role!==profile.roles.owner&&role!==profile.roles.runtime)await client.query(`ALTER ROLE ${role} LOGIN NOINHERIT PASSWORD '${passwords[role]}'`);
      }
      await client.query(`GRANT ${profile.roles.owner} TO ${profile.roles.migrator}`);
      await client.query(`GRANT CONNECT ON DATABASE jenfu_local_shared_daily TO ${profile.roles.migrator},${profile.roles.importer},${profile.roles.runtime}`);
      await client.query('COMMIT');
      save('role-passwords.json',passwords);
    }catch(error){await client.query('ROLLBACK');throw error;}
  }
  if(!passwords.projed_local_runtime_login){
    passwords.projed_local_runtime_login=randomBytes(32).toString('hex');
    save('role-passwords.json',passwords);
  }
  await client.query('BEGIN');
  try {
    const login=(await client.query("SELECT rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='projed_local_runtime_login'")).rows[0];
    if(login&&Object.values(login).some(Boolean))throw Error('Unsafe existing local connection login.');
    if(!login)await client.query('CREATE ROLE projed_local_runtime_login NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE');
    await client.query(`ALTER ROLE projed_local_runtime_login LOGIN NOINHERIT PASSWORD '${passwords.projed_local_runtime_login}'`);
    await client.query('ALTER ROLE projed_runtime_disposable NOLOGIN PASSWORD NULL');
    await client.query('GRANT projed_runtime_disposable TO projed_local_runtime_login');
    await client.query('GRANT CONNECT ON DATABASE jenfu_local_shared_daily TO projed_local_runtime_login');
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}
  const databaseUrl=(role:string)=>`postgresql://${role}:${passwords[role]}@127.0.0.1:${port}/jenfu_local_shared_daily`;
  // Precreate only the two app namespaces; the migrator needs no database-wide CREATE.
  for(const schema of ['projed_core','projed_contract']){
    const existing=(await client.query('SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname=$1',[schema])).rows[0];
    if(existing&&existing.owner!==profile.roles.owner)throw Error('App namespace ownership mismatch.');
    if(!existing)await client.query(`CREATE SCHEMA ${schema} AUTHORIZATION ${profile.roles.owner}`);
  }
  const binding={databaseName:connection.database,databasePort:port,runtimeRole:profile.roles.runtime,
    localRuntimeLogin:'projed_local_runtime_login',
    profileSha256:sha256(bytes),staticFixtureSha256:sha256(readFileSync('qa/dev-139/s1/static/index.html')),
    migrationSha256:Object.fromEntries(profile.migrations.map((item:{path:string})=>[item.path,sha256(readFileSync(item.path))]))};
  save('runtime-binding.json',binding);
  const env={PROJED_SOURCE_PROFILE:profilePath,PROJED_RUNTIME_BINDING_FILE:join(root,'runtime-binding.json'),
    PROJED_DATABASE_URL:databaseUrl('projed_local_runtime_login')};
  const hadCreate=(await client.query("SELECT has_database_privilege($1,current_database(),'CREATE') AS allowed",[profile.roles.owner])).rows[0].allowed;
  if(!hadCreate)await client.query(`GRANT CREATE ON DATABASE jenfu_local_shared_daily TO ${profile.roles.owner}`);
  try {
    execFileSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{env:{...process.env,...env,PROJED_ENV:'disposable',
      PROJED_MIGRATOR_DATABASE_URL:databaseUrl(profile.roles.migrator)},windowsHide:true,stdio:'inherit'});
  }finally {
    if(!hadCreate)await client.query(`REVOKE CREATE ON DATABASE jenfu_local_shared_daily FROM ${profile.roles.owner}`);
  }
  let authorityReceipt:unknown;
  await client.query('BEGIN');
  try {
    if(!(await client.query("SELECT to_regnamespace('projed_local') AS local")).rows[0].local){
      await client.query(readFileSync('scripts/local-host/local-schema.sql','utf8'));
      await seedLocalWorkspace(client);
      await client.query(readFileSync('scripts/local-host/administration.sql','utf8'));
    }
    await client.query('GRANT USAGE ON SCHEMA projed_local TO projed_owner_disposable');
    await client.query('GRANT SELECT,UPDATE(mapping_revision,auth_epoch) ON projed_local.people TO projed_owner_disposable');
    if(!(await client.query("SELECT to_regprocedure('projed_contract.invalidate_test_sessions_v1(text,text,text,text,bigint,text,bigint)') AS hook")).rows[0].hook){
      await client.query('SET LOCAL ROLE projed_owner_disposable');
      await client.query(readFileSync('scripts/local-host/revocation.sql','utf8'));
      await client.query('RESET ROLE');
    }else {
      await client.query('ALTER VIEW projed_contract.v_local_test_accounts_v1 OWNER TO projed_owner_disposable');
      await client.query('ALTER FUNCTION projed_contract.invalidate_test_sessions_v1(text,text,text,text,bigint,text,bigint) OWNER TO projed_owner_disposable');
    }
    await ensureCentralAuthoritySchema(client);
    await ensureLocalSessionPolicySchema(client);
    if(files[1]){
      const people=JSON.parse(readFileSync(files[1]!,'utf8')) as CentralPerson[];
      await seedCentralPeople(client,people,true);
      if(process.argv.includes('--reconcile')){
        const bindings=await reconcileCentralPeople(client,people);
        authorityReceipt={at:new Date().toISOString(),source:'existing canonical and Platform v3 readers',bindings};
      }
    }
    await client.query(readFileSync('scripts/local-host/revocation-global-caller-v2.sql','utf8'));
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}
  if(authorityReceipt)saveAuthorityReceipt(authorityReceipt);
  // Read as the real runtime, retaining the producer's ACL and filtering.
  const runtime=new pg.Client({connectionString:databaseUrl('projed_local_runtime_login')});
  await runtime.connect();
  let shape:string[];
  try {
    await runtime.query('SET ROLE projed_runtime_disposable');
    shape=marker.upstream?(await runtime.query('SELECT * FROM orgmaster_contract.read_projed_application_administrators_v1(NULL::text,NULL::text) LIMIT 0')).fields.map(field=>field.name):[];
  }
  finally {await runtime.end();}
  save('runtime-env.json',env);
  save('data-binding.json',daily?JSON.parse(readFileSync(managedFile,'utf8')):{version:1,mode:'external',stateRoot:join(root,'data-service'),host:'127.0.0.1',port});
  if(daily)writeFileSync('.projed-local.env',serializeLocalRuntimePaths({PROJED_LOCAL_RUNTIME_ENV_FILE:join(root,'runtime-env.json'),PROJED_LOCAL_DATA_SERVICE_BINDING:managedFile,PROJED_LOCAL_DATA_SERVICE_CLI:cli}),{mode:0o600});
  save('preparation.json',{status:marker.upstream?'PASS':'APP_SCHEMA_PREPARED_OWNER_PROJECTION_REQUIRED',database:connection.database,port,migrations:profile.migrations.length,
    ownerProjectionColumns:shape,runtimeRole:profile.roles.runtime,centralAppointmentsModified:false});
  console.log(JSON.stringify({status:marker.upstream?'PASS':'APP_SCHEMA_PREPARED_OWNER_PROJECTION_REQUIRED',privateDirectory:root,migrations:profile.migrations.length,ownerProjectionColumns:shape}));
  }
}finally {await client.end();}
