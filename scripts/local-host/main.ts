import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import pg from 'pg';
import { createServer as createViteServer } from 'vite';
import { sha256, loadRuntimeConfig } from '../../server/config.js';
import { RuntimeDatabase } from '../../server/db.js';
import { createKernelHttpServer } from '../../server/http.js';
import { seedLocalWorkspace, seedCentralPeople, type CentralPerson } from './accounts.js';
import { createLocalAuth } from './auth.js';
import { validateCentralBinding, type CentralBinding } from './central-handoff.js';
import { lockDataService } from './data-lock.js';
import { startExternalHost } from './external.js';
import {ensureCentralAuthoritySchema} from './central-authority.js';

const root = process.cwd();
const mode = process.argv.includes('--integrated') ? 'integrated' : 'standalone';
const port = Number(process.env.PROJED_LOCAL_PORT ?? (mode === 'standalone' ? 1041 : 1042));
if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 1040) throw Error('Invalid local port.');
const origin = `http://${mode === 'standalone' ? 'localhost' : '127.0.0.1'}:${port}`;
const central: CentralBinding | undefined = mode === 'integrated'
  ? JSON.parse(readFileSync(process.env.PROJED_LOCAL_PORTAL_BINDING ?? '', 'utf8')) : undefined;
if (central) validateCentralBinding(central);
if (process.env.K_SERVICE || process.env.K_REVISION || process.env.NODE_ENV === 'production') throw Error('Local host is restricted to development.');
if (process.env.PROJED_LOCAL_RUNTIME_ENV_FILE) {
  await startExternalHost(process.env.PROJED_LOCAL_RUNTIME_ENV_FILE,origin,port,central);
} else {
  const state = resolve(process.env.PROJED_LOCAL_DATA_ROOT ?? 'output/local-host/data');
  mkdirSync(state,{recursive:true});
  const releaseStartup = await lockDataService(state);
  let startupHeld = true;
  process.once('exit',() => { if (startupHeld) rmdirSync(join(state,'control.lock')); });
  const profilePath = 'config/dev-139/s3-read-disposable.profile.json';
  const profileBytes = readFileSync(profilePath);
  const profile = JSON.parse(profileBytes.toString());
  const settingsPath = join(state,'settings.json');
  const postgresBin = process.env.PROJED_LOCAL_POSTGRES_BIN ?? 'C:/Program Files/PostgreSQL/18/bin';
  const pgTool = (tool: string, args: string[]) => execFileSync(join(postgresBin,tool + '.exe'),args,
    {windowsHide:true,stdio:'ignore',timeout:30000});
  async function freePort() {
    const listener = createServer();
    await new Promise<void>(done => listener.listen(0,'127.0.0.1',done));
    const address = listener.address() as import('node:net').AddressInfo;
    await new Promise<void>(done => listener.close(() => done()));
    return address.port;
  }
  let settings;
  if (!existsSync(settingsPath)) {
    // Exclusive initialization is separate from startup and never resets a database.
    mkdirSync(join(state,'initializing'));
    const password = randomBytes(32).toString('hex');
    settings = { version:1,databaseName:'dev139_s3_' + randomUUID().replaceAll('-',''),
      databasePort:await freePort(),password,rolePasswords:{
        projed_migrator_disposable:randomBytes(32).toString('hex'),
        projed_importer_disposable:randomBytes(32).toString('hex'),
        projed_runtime_disposable:randomBytes(32).toString('hex'),
      } };
    writeFileSync(join(state,'password'),password,{mode:0o600});
    pgTool('initdb',['-D',join(state,'pgdata'),'-U','postgres','--auth-host=scram-sha-256',
      '--auth-local=trust','--pwfile',join(state,'password'),'--encoding=UTF8','--no-locale']);
    writeFileSync(settingsPath,JSON.stringify(settings),{mode:0o600});
  } else settings = JSON.parse(readFileSync(settingsPath,'utf8'));
  if (settings.version !== 1 || !/^dev139_s3_[a-f0-9]{32}$/.test(settings.databaseName)
    || !Number.isInteger(settings.databasePort) || settings.databasePort < 1024 || settings.databasePort > 65535
    || !/^[a-f0-9]{64}$/.test(settings.password)) throw Error('Invalid local data binding.');
  if (settings.rolePasswords && (Object.keys(settings.rolePasswords).sort().join() !==
    [profile.roles.migrator,profile.roles.importer,profile.roles.runtime].sort().join()
    || Object.values(settings.rolePasswords).some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
    || new Set([settings.password,...Object.values(settings.rolePasswords)]).size !== 4)) throw Error('Invalid local role credential separation.');
  const dataPath = join(state,'pgdata');
  try { pgTool('pg_ctl',['-D',dataPath,'status']); }
  catch { pgTool('pg_ctl',['-D',dataPath,'-l',join(state,'postgres.log'),'-o',`-h 127.0.0.1 -p ${settings.databasePort}`,'-w','start']); }
  const url = (user: string, database = settings.databaseName) =>
    `postgresql://${user}:${settings.rolePasswords?.[user] ?? settings.password}@127.0.0.1:${settings.databasePort}/${database}`;
  const admin = new pg.Client({connectionString:url('postgres','postgres')});
  await admin.connect();
  const dbExists = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[settings.databaseName]);
  if (!settings.rolePasswords) {
    const rolePasswords: Record<string,string> = {};
    for (const role of [profile.roles.migrator,profile.roles.importer,profile.roles.runtime]) {
      const password = randomBytes(32).toString('hex');
      await admin.query(`ALTER ROLE ${role} PASSWORD '${password}'`);
      rolePasswords[role] = password;
    }
    settings.rolePasswords = rolePasswords;
    writeFileSync(settingsPath,JSON.stringify(settings),{mode:0o600});
  }
  if (!dbExists.rowCount) {
    const sql = readFileSync('qa/dev-139/s1/bootstrap.sql','utf8')
      .replaceAll('__MIGRATOR_PASSWORD__',settings.rolePasswords[profile.roles.migrator])
      .replaceAll('__IMPORTER_PASSWORD__',settings.rolePasswords[profile.roles.importer])
      .replaceAll('__RUNTIME_PASSWORD__',settings.rolePasswords[profile.roles.runtime]);
    await admin.query(sql);
    // The name is generated here, persisted privately and shape-checked on every use.
    if (!/^dev139_s3_[a-f0-9]{32}$/.test(settings.databaseName)) throw Error('Invalid local database name.');
    await admin.query(`CREATE DATABASE ${settings.databaseName} OWNER projed_owner_disposable`);
    await admin.query(`REVOKE CREATE,TEMP ON DATABASE ${settings.databaseName} FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE ${settings.databaseName} TO projed_migrator_disposable,projed_importer_disposable,projed_runtime_disposable`);
  }
  await admin.query("SELECT pg_advisory_lock_shared(hashtextextended('projed:local-data-demand:v1',0))");
  const binding = {databaseName:settings.databaseName,databasePort:settings.databasePort,runtimeRole:profile.roles.runtime,
    profileSha256:sha256(profileBytes),staticFixtureSha256:sha256(readFileSync('qa/dev-139/s1/static/index.html')),
    migrationSha256:Object.fromEntries(profile.migrations.map((item:{path:string}) => [item.path,sha256(readFileSync(item.path))]))};
  writeFileSync(join(state,'binding.json'),JSON.stringify(binding));
  const env = {...process.env,PROJED_ENV:'disposable',PROJED_APP_ENTRY:'main',PROJED_SOURCE_PROFILE:profilePath,
    PROJED_RUNTIME_BINDING_FILE:join(state,'binding.json'),PROJED_DATABASE_URL:url(profile.roles.runtime),
    PROJED_MIGRATOR_DATABASE_URL:url(profile.roles.migrator),PORT:'0'};
  execFileSync(process.execPath,['scripts/migrate-dev-139-s1.mjs'],{env,stdio:'inherit',windowsHide:true});
  const setup = new pg.Client({connectionString:url('postgres')});
  await setup.connect();
  if (!(await setup.query("SELECT to_regnamespace('projed_local') AS local")).rows[0].local) {
    await setup.query('BEGIN');
    try {
      await setup.query(readFileSync('scripts/local-host/local-schema.sql','utf8'));
      await seedLocalWorkspace(setup);
      await setup.query('COMMIT');
    } catch(error) { await setup.query('ROLLBACK'); throw error; }
  }
  await setup.query('BEGIN');
  try {await ensureCentralAuthoritySchema(setup);await setup.query('COMMIT');}
  catch(error){await setup.query('ROLLBACK');throw error;}
  if (process.env.PROJED_LOCAL_ACCOUNT_BINDING) {
    await setup.query('BEGIN');
    try {
      const accounts: CentralPerson[] = JSON.parse(readFileSync(process.env.PROJED_LOCAL_ACCOUNT_BINDING,'utf8'));
      if (!Array.isArray(accounts)) throw Error('Central account binding must be an array.');
      await seedCentralPeople(setup,accounts);
      await setup.query('COMMIT');
    } catch(error) { await setup.query('ROLLBACK'); throw error; }
  }
  const adminColumn = await setup.query("SELECT 1 FROM pg_attribute WHERE attrelid='projed_local.people'::regclass AND attname='application_system_admin' AND NOT attisdropped");
  if (!adminColumn.rowCount) {
    await setup.query('BEGIN');
    try {
      await setup.query('ALTER TABLE projed_local.people ADD COLUMN application_system_admin boolean NOT NULL DEFAULT false');
      await setup.query("UPDATE projed_local.people SET application_system_admin=true WHERE source='standalone' AND subject='projed:standalone:admin'");
      await setup.query('COMMIT');
    } catch(error) { await setup.query('ROLLBACK'); throw error; }
  }
  if (!(await setup.query("SELECT to_regprocedure('projed_contract.invalidate_test_sessions_v1(text,text,text,text,bigint,text,bigint)') AS hook")).rows[0].hook) {
    await setup.query('BEGIN');
    try {
      await setup.query('GRANT USAGE ON SCHEMA projed_local TO projed_owner_disposable');
      await setup.query('GRANT SELECT,UPDATE(mapping_revision,auth_epoch) ON projed_local.people TO projed_owner_disposable');
      await setup.query('SET LOCAL ROLE projed_owner_disposable');
      await setup.query(readFileSync('scripts/local-host/revocation.sql','utf8'));
      await setup.query('COMMIT');
    } catch(error) { await setup.query('ROLLBACK'); throw error; }
  }
  if (!(await setup.query("SELECT to_regprocedure('projed_local.administration_changed_v1()') AS hook")).rows[0].hook) {
    await setup.query(readFileSync('scripts/local-host/administration.sql','utf8'));
  }
  await setup.query(readFileSync('scripts/local-host/revocation-global-caller-v2.sql','utf8'));
  await setup.end();
  await releaseStartup();
  startupHeld = false;
  const config = loadRuntimeConfig(env);
  const database = new RuntimeDatabase(config);
  const expected = profile.migrations.map((item:{version:string,path:string}) => ({version:item.version,checksum:binding.migrationSha256[item.path]}));
  await database.assertRuntimeBoundary(expected);
  const http = createKernelHttpServer(config,database,expected,createLocalAuth(config,database,origin,central));
  const address = await http.listen();
  process.env.VITE_DATA_BACKEND = 'http';
  const vite = await createViteServer({server:{host:'127.0.0.1',port,strictPort:true,open:false,
    proxy:{'/api':{target:`http://127.0.0.1:${address.port}`,changeOrigin:false},
      '/health':{target:`http://127.0.0.1:${address.port}`,changeOrigin:false}}}});
  await vite.listen();
  console.log(JSON.stringify({event:'local-host-ready',mode,origin,worktree:root,pid:process.pid,dataRoot:state,databasePort:settings.databasePort}));
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    await vite.close();
    await http.shutdown();
    const releaseStop = await lockDataService(state);
    try {
      await admin.query("SELECT pg_advisory_unlock_shared(hashtextextended('projed:local-data-demand:v1',0))");
      const remaining = await admin.query("SELECT pg_try_advisory_lock(hashtextextended('projed:local-data-demand:v1',0)) AS unused");
      const unused = remaining.rows[0].unused;
      await admin.end();
      if (unused) pgTool('pg_ctl',['-D',dataPath,'-m','fast','-w','stop']);
      console.log(JSON.stringify({event:'local-host-stopped',databaseStopped:unused}));
    } finally { await releaseStop(); }
    process.exit(0);
  }
  process.on('SIGINT',close);
  process.on('SIGTERM',close);
  process.stdin.on('data',data => { if (data.toString().trim() === 'stop') void close(); });
}
