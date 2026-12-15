import type {Client} from 'pg';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import type {CentralPerson} from './accounts.js';
import {KernelError} from '../../server/errors.js';

/** The task admin record must already identify this copy; never rewrite a daily target. */
export function authorityOwnerConnection(source:Record<string,unknown>) {
  let value:Record<string,unknown>;
  try {
    if(typeof source.migratorUrl==='string'){
      const url=new URL(source.migratorUrl);
      if(!['postgres:','postgresql:'].includes(url.protocol)||url.search||url.hash)throw Error();
      value={host:url.hostname,port:Number(url.port),database:decodeURIComponent(url.pathname.slice(1)),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password)};
    }else value=(source.connection??source) as Record<string,unknown>;
    if(value.host!=='127.0.0.1'||Number(value.port)!==53461||value.database!=='jenfu_local_shared_daily'
      ||value.user!=='postgres'||typeof value.password!=='string'||!value.password||value.connectionString)throw Error();
  }catch{throw Error('Exact DEV-021 task admin connection required; daily targets are never rewritten.');}
  return {host:'127.0.0.1',port:53461,database:'jenfu_local_shared_daily',user:'postgres',password:value.password as string,ssl:false as const,connectionTimeoutMillis:5000};
}

/** Only a native, owned managed-cluster readback can qualify the daily target. */
export function authorityDailyOwnerConnection(source:Record<string,unknown>,native:{sandboxId:string;host:string;port:number;dataDirectory:string}) {
  const value=(source.connection??source) as Record<string,unknown>;
  if(native.sandboxId!=='shared-daily'||native.host!=='127.0.0.1'||!Number.isInteger(native.port)||native.port<1024||native.port>65535
    ||!native.dataDirectory||value.host!==native.host||value.port!==native.port||value.database!=='jenfu_local_shared_daily'
    ||value.user!=='postgres'||typeof value.password!=='string'||!value.password||value.connectionString)throw Error('Exact native managed daily connection required.');
  return {host:'127.0.0.1',port:native.port,database:'jenfu_local_shared_daily',user:'postgres',password:value.password as string,ssl:false as const,connectionTimeoutMillis:5000};
}

export async function ensureCentralAuthoritySchema(client:Client) {
  const target=(await client.query('SELECT current_database() AS db,host(inet_server_addr()) AS host')).rows[0];
  if(!/^(dev139_s3_[a-f0-9]{32}|jenfu_local_[a-z0-9_]+)$/.test(target.db)||target.host!=='127.0.0.1')throw Error('Local authority target required.');
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
  await client.query(`CREATE TABLE IF NOT EXISTS projed_local.schema_versions(
    version text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
  await client.query('REVOKE ALL ON projed_local.schema_versions FROM PUBLIC');
  const bytes=readFileSync(new URL('./central-authority-v2.sql',import.meta.url));
  const checksum=createHash('sha256').update(bytes).digest('hex');
  const prior=(await client.query("SELECT sha256 FROM projed_local.schema_versions WHERE version='central-authority-v2'")).rows[0];
  if(prior){if(prior.sha256!==checksum)throw Error('Local authority migration checksum drift.');return;}
  await client.query(bytes.toString());
  await client.query("INSERT INTO projed_local.schema_versions(version,sha256) VALUES('central-authority-v2',$1)",[checksum]);
}

/** Forward-only compatibility update for auxiliary local-host Session rows. */
export async function ensureLocalSessionPolicySchema(client:Client) {
  const target=(await client.query('SELECT current_database() AS db,host(inet_server_addr()) AS host')).rows[0];
  if(!/^(dev139_s3_[a-f0-9]{32}|jenfu_local_[a-z0-9_]+)$/.test(target.db)||target.host!=='127.0.0.1')throw Error('Local authority target required.');
  for(const [version,file] of [['local-session-policy-v1','session-policy-v1.sql'],['local-session-policy-ai-v2','session-policy-ai-v2.sql']]){
    const prior=(await client.query('SELECT sha256 FROM projed_local.schema_versions WHERE version=$1',[version])).rows[0];
    const bytes=readFileSync(new URL('./'+file,import.meta.url));
    const checksum=createHash('sha256').update(bytes).digest('hex');
    if(prior){if(prior.sha256!==checksum)throw Error('Local session policy migration checksum drift.');continue;}
    await client.query(bytes.toString());
    await client.query('INSERT INTO projed_local.schema_versions(version,sha256) VALUES($1,$2)',[version,checksum]);
  }
}

/** Publication is a floor, not an identity generation. Global epoch remains exact. */
export function assertCentralAuthority(row:Record<string,unknown>,proof:{identity:{identitySubject:string;principalId:string;employeeId:string|null};mappingRevision:string;authState:{authEpoch:number}}) {
  if(row.authority_bound!==true||row.identity_subject!==proof.identity.identitySubject
    ||row.principal_id!==proof.identity.principalId||row.employee_id!==proof.identity.employeeId
    ||typeof row.employee_id!=='string'||!row.employee_id
    ||typeof row.mapping_revision!=='string'||!/^[1-9][0-9]{0,18}$/.test(row.mapping_revision)
    ||!/^[1-9][0-9]{0,18}$/.test(proof.mappingRevision)
    ||BigInt(proof.mappingRevision)<BigInt(row.mapping_revision)
    ||Number(row.auth_epoch)!==proof.authState.authEpoch)throw new KernelError('IDENTITY_INVALID','Central authority binding does not match',401);
}

/** Called in the existing owner transaction, never by runtime or an HTTP caller. */
export async function reconcileCentralPeople(client:Client,people:CentralPerson[]) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
  const results=[];
  for(const person of people){
    const row=(await client.query("SELECT * FROM projed_local.people WHERE source='central-test' AND identity_subject=$1 FOR UPDATE",[person.identitySubject])).rows[0];
    if(!row||row.local_user_id!==person.localUserId||row.principal_id!==person.principalId||row.employee_id!==person.employeeId)throw Error('Immutable central identity mismatch.');
    const canonical=(await client.query(`SELECT contract_version,principal_id,employee_id,mapping_version::text,employee_status
      FROM orgmaster_contract.v_active_principal_mappings_v1 WHERE principal_issuer=$1 AND principal_subject=$2`,
      ['urn:jenfu:local-principal-sandbox',person.identitySubject])).rows;
    if(canonical.length!==1||canonical[0].contract_version!=='organization.active-principal.v1'||canonical[0].principal_id!==person.principalId||canonical[0].employee_id!==person.employeeId
      ||canonical[0].employee_status!=='active')throw Error('Canonical identity unavailable, ambiguous or pending.');
    const admission=(await client.query('SELECT * FROM orgmaster_contract.read_projed_authority_admission_v1($1)',[person.principalId])).rows;
    if(admission.length!==1||admission[0].contract_version!=='orgmaster.projed-authority-admission.v1'
      ||admission[0].principal_id!==person.principalId||admission[0].application_id!=='projed'
      ||admission[0].global_pending!==false||admission[0].application_pending!==false||admission[0].ready!==true)throw Error('ProJED authority publication is pending.');
    const states=(await client.query('SELECT principal_id,auth_epoch::text FROM platform_contract.read_principal_auth_state_v3($1)',[person.principalId])).rows;
    if(states.length!==1||states[0].principal_id!==person.principalId)throw Error('Use normal Portal login to initialize the actual Principal epoch.');
    const publication=canonical[0].mapping_version,epoch=Number(states[0].auth_epoch);
    if(!/^[1-9][0-9]{0,18}$/.test(publication)||!Number.isSafeInteger(epoch)||epoch<0)throw Error('Invalid canonical authority.');
    if(row.authority_bound){
      if(BigInt(publication)<BigInt(row.mapping_revision)||epoch!==Number(row.auth_epoch))throw Error('Authority rollback or global change requires the original global revocation path.');
      results.push({principalId:person.principalId,employeeId:person.employeeId,localUserId:person.localUserId,
        mappingPublicationFloor:row.mapping_revision,observedPublication:publication,authEpoch:epoch,firstBinding:false});
      continue;
    }else{
      if(row.mapping_revision!==person.mappingRevision||Number(row.auth_epoch)!==person.authEpoch)throw Error('Placeholder CAS conflict.');
      const history=await client.query("SELECT 1 FROM projed_core.app_sessions WHERE local_user_id=$1 AND identity->>'contractVersion' IN ('jenfu.local-host-handoff.v1','jenfu.local-host-handoff.v2') LIMIT 1",[person.localUserId]);
      if(history.rowCount)throw Error('An established identity cannot be rebound as a placeholder.');
      await client.query('SELECT projed_contract.invalidate_principal_sessions_v1($1)',[person.principalId]);
    }
    const update=await client.query(`UPDATE projed_local.people SET mapping_revision=$1,auth_epoch=$2,authority_bound=true
      WHERE subject=$3 AND local_user_id=$4 AND principal_id=$5 AND employee_id=$6
        AND mapping_revision=$7 AND auth_epoch=$8 AND authority_bound=$9`,
      [publication,epoch,row.subject,person.localUserId,person.principalId,person.employeeId,row.mapping_revision,row.auth_epoch,row.authority_bound]);
    if(update.rowCount!==1)throw Error('Central binding CAS conflict.');
    results.push({principalId:person.principalId,employeeId:person.employeeId,localUserId:person.localUserId,
      mappingPublicationFloor:publication,authEpoch:epoch,firstBinding:!row.authority_bound});
  }
  return results;
}
