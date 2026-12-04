/** Owner-only preparation for the explicitly assigned DEV-021 disposable copy. */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import pg from 'pg';
import {sha256} from '../../server/config.js';
import {seedLocalWorkspace,seedCentralPeople,type CentralPerson} from './accounts.js';
import {authorityOwnerConnection,ensureCentralAuthoritySchema,reconcileCentralPeople} from './central-authority.js';

const supplied=JSON.parse(readFileSync(process.argv[2]!,'utf8'));
const connection=authorityOwnerConnection(supplied);
const root=resolve('output/local-host/shared-private');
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
  const marker=(await client.query("SELECT current_database() AS db,session_user,inet_server_port() AS port,host(inet_server_addr()) AS host,current_setting('data_directory') AS directory,shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS sandbox,to_regclass('orgmaster_contract.v_projed_application_administrators_v1') AS upstream,to_regnamespace('projed_core') AS app")).rows[0];
  if(marker.db!=='jenfu_local_shared_daily'||marker.port!==53461||marker.host!=='127.0.0.1'||marker.session_user!=='postgres'
    ||marker.directory.replaceAll('\\','/')!==String(supplied.disposableDataDirectory??'').replaceAll('\\','/')
    ||!marker.sandbox?.startsWith('jenfu.local-principal-bootstrap.v1:')||!marker.upstream)throw Error('Wrong assigned disposable target.');
  await client.query("SELECT pg_advisory_lock(hashtextextended('projed:dev021-prepare:v1',0))");
  if(process.argv.includes('--authority-only')){
    if(!marker.app||!process.argv[3])throw Error('Existing native schema and exact account pins required.');
    let bindings:unknown;
    await client.query('BEGIN');
    try{
      await ensureCentralAuthoritySchema(client);
      const people=JSON.parse(readFileSync(process.argv[3],'utf8')) as CentralPerson[];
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
  const databaseUrl=(role:string)=>`postgresql://${role}:${passwords[role]}@127.0.0.1:53461/jenfu_local_shared_daily`;
  // Precreate only the two app namespaces; the migrator needs no database-wide CREATE.
  for(const schema of ['projed_core','projed_contract']){
    const existing=(await client.query('SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname=$1',[schema])).rows[0];
    if(existing&&existing.owner!==profile.roles.owner)throw Error('App namespace ownership mismatch.');
    if(!existing)await client.query(`CREATE SCHEMA ${schema} AUTHORIZATION ${profile.roles.owner}`);
  }
  const binding={databaseName:connection.database,databasePort:53461,runtimeRole:profile.roles.runtime,
    localRuntimeLogin:'projed_local_runtime_login',
    profileSha256:sha256(bytes),staticFixtureSha256:sha256(readFileSync('qa/dev-139/s1/static/index.html')),
    migrationSha256:Object.fromEntries(profile.migrations.map((item:{path:string})=>[item.path,sha256(readFileSync(item.path))]))};
  save('runtime-binding.json',binding);
  const env={PROJED_SOURCE_PROFILE:profilePath,PROJED_RUNTIME_BINDING_FILE:join(root,'runtime-binding.json'),
    PROJED_DATABASE_URL:databaseUrl('projed_local_runtime_login')};
  const hadCreate=(await client.query("SELECT has_database_privilege($1,current_database(),'CREATE') AS allowed",[profile.roles.owner])).rows[0].allowed;
  if(!hadCreate)await client.query(`GRANT CREATE ON DATABASE jenfu_local_shared_daily TO ${profile.roles.owner}`);
  try {
    execFileSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{env:{...process.env,...env,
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
    if(process.argv[3]){
      const people=JSON.parse(readFileSync(process.argv[3],'utf8')) as CentralPerson[];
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
    shape=(await runtime.query('SELECT * FROM orgmaster_contract.v_projed_application_administrators_v1 LIMIT 0')).fields.map(field=>field.name);
  }
  finally {await runtime.end();}
  save('runtime-env.json',env);
  save('data-binding.json',{version:1,mode:'external',stateRoot:join(root,'data-service'),host:'127.0.0.1',port:53461});
  save('preparation.json',{status:'PASS',database:connection.database,port:53461,migrations:profile.migrations.length,
    ownerProjectionColumns:shape,runtimeRole:profile.roles.runtime,centralAppointmentsModified:false});
  console.log(JSON.stringify({status:'PASS',privateDirectory:root,migrations:profile.migrations.length,ownerProjectionColumns:shape}));
  }
}finally {await client.end();}
