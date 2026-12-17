import { proJetSetting } from './proJetSetting.js';
import type {RuntimeDatabase} from './db.js';
import type {AiHttpOptions} from './aiHttp.js';
import {AiSessions,type AiNativeResolver} from './aiSessions.js';
import {createAiTransport} from './aiTransport.js';
import {AiError} from './aiContract.js';
import {resolveGoogleMappingInTransaction} from './principalMappings.js';
import {createPlatformPrincipalStateReader,PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT,PlatformPrincipalNotAdmittedError} from './platformPrincipalState.js';
import type {PlatformHandoffBinding} from './platformHandoff.js';

export function createRuntimeAiOptions(database:RuntimeDatabase,origin:string,binding:PlatformHandoffBinding,env:NodeJS.ProcessEnv):AiHttpOptions|undefined {
  if(proJetSetting(env, 'AI_ENABLED')!=='1')return undefined;
  const transport=createAiTransport(env,origin);
  if(transport.environment==='local')throw new AiError('contract_mismatch',503);
  return {...transport,origin,sessions:new AiSessions(database,origin,createAiNativeResolver(binding))};
}
export function createAiNativeResolver(binding:PlatformHandoffBinding,environment:'production'|'development'='production'):AiNativeResolver {
  return async(client,proof)=>{
    const reader=createPlatformPrincipalStateReader({contractBinding:PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT,
      handoffBinding:binding,environment,query:{query:async(sql,values)=>client.query(sql,[...values])}});
    const state=await reader.readCurrent({principalId:proof.principal.principalId,identityIssuer:proof.principal.identityIssuer,identitySubject:proof.principal.identitySubject})
      .catch(error=>{if(error instanceof PlatformPrincipalNotAdmittedError)throw new AiError('identity_unmapped',403,false);throw error;});
    if(state.authEpoch!==proof.authEpoch || state.employeeId!==proof.principal.employeeId
      || state.revokedBefore && Date.parse(proof.authentication.authenticatedAt)<=Date.parse(state.revokedBefore))throw new AiError('unauthenticated',401);
    const mapped=await resolveGoogleMappingInTransaction(client,state);
    if(mapped.status!=='active')throw new AiError('identity_unmapped',403);
    return {localUserId:mapped.localUserId,accountGuardRevision:mapped.accountGuardRevision,googleSubject:state.googleSubject,principalKind:state.principalKind};
  };
}
