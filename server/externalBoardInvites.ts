import { proJetSetting } from './proJetSetting.js';
import type { ActorQueryPort, ServerActorV1 } from './actorTransaction.js';
import { KernelError } from './errors.js';
import { createServiceIdentityTokenProvider } from './serviceIdentityToken.js';
import {signLocalAiRequest} from '../vendor/ai-app-v1/local-workload.mjs';

export const EXTERNAL_QUALIFICATION_VERSION = 'orgmaster.projed-external-qualification.v1';
const ORGMASTER_ORIGIN = 'https://orgmaster-prod-9536592944.asia-east1.run.app';

export interface ExternalInvitation {
  requestId: string;
  invitationId: string;
  inviterPrincipalId: string;
  boardId: string;
  role: string;
  expiresAt: string;
  contactEmail: string;
  company: string;
  note: string;
}

export type ExternalInvitationNotification =
  | ({ action: 'submit' } & ExternalInvitation)
  | { action: 'bind'; requestId: string; principalId: string; googleSubject: string }
  | { action: 'withdraw'; requestId: string };
export type ExternalInvitationPublisher = (notification: ExternalInvitationNotification) => Promise<void>;
export type ExternalInvitationReceipt={state:'received';evidenceId:string;evidenceKind:string;notificationSha256:string}|{state:'unknown'};
const NATIVE_PATH='/api/internal/projed-external-requests/v1';
const LOCAL_ORIGIN='http://localhost:12123';
function nativeTransport(tokenFor:(audience:string)=>Promise<string>,fetchImpl:typeof fetch,env:NodeJS.ProcessEnv){
  const local=env.PORTAL_AI_ENVIRONMENT==='local';
  const origin=proJetSetting(env, 'EXTERNAL_INVITATION_ORIGIN')??(local?'':ORGMASTER_ORIGIN);
  if(local?(origin!==LOCAL_ORIGIN||Boolean(env.K_SERVICE)||!env.JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY):origin!==ORGMASTER_ORIGIN)
    throw new KernelError('CONFIG_INVALID','External invitation transport configuration is invalid',503);
  return async(path:string,notification:ExternalInvitationNotification)=>{
    const body=JSON.stringify({contractVersion:EXTERNAL_QUALIFICATION_VERSION,...notification}),url=new URL(path,origin);
    const authorization=local?'JenfuLocal '+signLocalAiRequest({privateKey:env.JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY!,subject:'projed',audience:origin,method:'POST',url:url.href,body})
      :'Bearer '+await tokenFor(origin);
    return fetchImpl(url,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
      headers:{authorization,'content-type':'application/json'},body});
  };
}

export function createExternalInvitationPublisher(
  tokenFor = createServiceIdentityTokenProvider({ brokerOrigin: ORGMASTER_ORIGIN }),
  fetchImpl = fetch,
  env:NodeJS.ProcessEnv={},
): ExternalInvitationPublisher {
  const send=nativeTransport(tokenFor,fetchImpl,env);
  return async notification => {
    try {
      const response = await send(NATIVE_PATH,notification);
      await response.body?.cancel();
      if (response.ok) return;
    } catch { /* Preserve the durable invitation. Owner responses may contain identity data. */ }
    throw new KernelError('IDENTITY_STATE_UNAVAILABLE', 'External invitation service is unavailable', 503);
  };
}

/** Original typed notification is the readback selector; current qualification
 * is never treated as its original ACK, and absence never means not_sent. */
export function createExternalInvitationReceiptReader(
  tokenFor=createServiceIdentityTokenProvider({brokerOrigin:ORGMASTER_ORIGIN}),fetchImpl=fetch,env:NodeJS.ProcessEnv={},
){
  const send=nativeTransport(tokenFor,fetchImpl,env);
  return async(notification:ExternalInvitationNotification):Promise<ExternalInvitationReceipt>=>{
    try{
      const response=await send(NATIVE_PATH+'/readback',notification);
      if(!response.ok){await response.body?.cancel();return {state:'unknown'};}
      if(!response.body)return {state:'unknown'};
      const chunks:Uint8Array[]=[];let size=0;
      for await(const chunk of response.body){size+=chunk.byteLength;if(size>16384){await response.body.cancel().catch(()=>undefined);return {state:'unknown'};}chunks.push(chunk);}
      const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(!value||value.contractVersion!==EXTERNAL_QUALIFICATION_VERSION||value.requestId!==notification.requestId||value.action!==notification.action||value.state!=='received')return {state:'unknown'};
      const safe=(s:unknown,max:number)=>typeof s==='string'&&s.length>0&&s.length<=max&&!/[\p{Cc}]/u.test(s);
      const kind={submit:'immutable_original_request',bind:'once_bound_identity',withdraw:'irreversible_withdrawal'}[notification.action];
      if(!safe(value.evidenceId,512)||value.evidenceKind!==kind||typeof value.notificationSha256!=='string'||!/^[a-f0-9]{64}$/.test(value.notificationSha256))return {state:'unknown'};
      return {state:'received',evidenceId:value.evidenceId,evidenceKind:value.evidenceKind,notificationSha256:value.notificationSha256};
    }catch{return {state:'unknown'};}
  };
}

export function createExternalInvitationServices(env:NodeJS.ProcessEnv,fetchImpl=fetch){
  const tokenFor=createServiceIdentityTokenProvider({brokerOrigin:ORGMASTER_ORIGIN});
  const read=createExternalInvitationReceiptReader(tokenFor,fetchImpl,env);
  return {publishExternalInvitation:createExternalInvitationPublisher(tokenFor,fetchImpl,env),
    readExternalInvitationPublication:async(notification:ExternalInvitationNotification)=>{
      const result=await read(notification);
      return result.state==='received'?{state:'confirmed' as const,evidenceId:result.evidenceId,evidenceKind:result.evidenceKind,notificationSha256:result.notificationSha256}:'unknown' as const;
    }};
}

export async function requireExternalQualification(
  port: ActorQueryPort, actor: ServerActorV1, invite: ExternalInvitation,
): Promise<void> {
  const result = await port.query<{ status: string }>(`
    SELECT status FROM orgmaster_contract.read_projed_external_qualification_v1($1::text, $2::text)
     WHERE contract_version = $3 AND request_id = $1::uuid AND invitation_id = $1::text
       AND principal_id = $2 AND google_subject = $4 AND board_id = $5 AND role = $6
       AND expires_at = $7::timestamptz AND expires_at > clock_timestamp()
  `, [invite.invitationId, actor.principalId, EXTERNAL_QUALIFICATION_VERSION,
    actor.googleSubject, invite.boardId, invite.role, invite.expiresAt]);
  if (result.rows.length === 1 && result.rows[0]!.status === 'ACTIVE') return;
  if (result.rows.length === 1 && result.rows[0]!.status === 'PENDING') {
    throw new KernelError('EXTERNAL_APPROVAL_PENDING', 'External approval is pending', 409);
  }
  throw new KernelError('ACCESS_DENIED', 'External qualification is unavailable', 403);
}
