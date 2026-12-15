import type {RuntimeDatabase} from '../../server/db.js';
import type {AiHttpOptions} from '../../server/aiHttp.js';
import {AiSessions,type AiNativeResolver} from '../../server/aiSessions.js';
import {AiError} from '../../server/aiContract.js';
import {createAiTransport} from '../../server/aiTransport.js';
import {assertCentralAuthority} from './central-authority.js';
import {createAiNativeResolver} from '../../server/aiRuntime.js';
import {CURRENT_PRODUCTION_IDENTITY_PINS} from '../../server/identityConsumer.js';

/** Uses the exact existing local Principal mapping, never email or display name.
 * This composition is restricted to the isolated local host entrypoint. */
export function createLocalAiOptions(database:RuntimeDatabase,origin:string,env:NodeJS.ProcessEnv=process.env):AiHttpOptions|undefined {
  if(env.PROJED_AI_ENABLED!=='1')return undefined;
  if(env.PORTAL_AI_ENVIRONMENT!=='local'||process.env.K_SERVICE)throw new AiError('contract_mismatch',503);
  const transport=createAiTransport(env,origin);
  const resolve:AiNativeResolver=async(client,proof)=>{
    // Use the existing typed Principal-state reader and immutable Google/UUID
    // mapping for real users. No v4 handoff is synthesized or exchanged here.
    if(proof.principal.identityIssuer.startsWith('https://')){
      const pin=CURRENT_PRODUCTION_IDENTITY_PINS.find(value=>value.contractVersion==='jenfu.sso-handoff.v4');
      if(!pin)throw new AiError('source_unavailable',503);
      return createAiNativeResolver({...pin,contractVersion:'jenfu.sso-handoff.v4',audience:'projed'},'development')(client,proof);
    }
    const rows=await client.query(`SELECT * FROM projed_local.people WHERE source='central-test'
      AND principal_id=$1 AND identity_subject=$2`,[proof.principal.principalId,proof.principal.identitySubject]);
    const row=rows.rows[0];if(rows.rowCount!==1||!row)throw new AiError('identity_unmapped',403);
    if(row.identity_issuer){
      if(row.identity_issuer!==proof.principal.identityIssuer)throw new AiError('identity_unmapped',403);
      assertCentralAuthority(row,{identity:proof.principal,mappingRevision:row.mapping_revision,authState:{authEpoch:proof.authEpoch}});
    }else{
      if(proof.principal.identityIssuer!=='urn:jenfu:local-principal-sandbox')throw new AiError('identity_unmapped',403);
      assertCentralAuthority(row,{identity:proof.principal,mappingRevision:row.mapping_revision,authState:{authEpoch:proof.authEpoch}});
    }
    await client.query("SELECT set_config('projed.actor_local_user_id',$1,true)",[row.local_user_id]);
    const guard=(await client.query('SELECT revision::text FROM projed_core.account_authorization_guards WHERE local_user_id=$1 AND active',[row.local_user_id])).rows[0];
    if(!guard)throw new AiError('forbidden',403);
    return {localUserId:row.local_user_id,accountGuardRevision:guard.revision,principalKind:'employee',googleSubject:'',testSubject:row.subject};
  };
  return {...transport,origin,sessions:new AiSessions(database,origin,resolve)};
}
