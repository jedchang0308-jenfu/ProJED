import type {ActorQueryPort,ServerActorV1} from './actorTransaction.js';
import type {ExternalInvitationPublisher} from './externalBoardInvites.js';
import {resolveBoard} from './domainRead.js';
import {digest,object,text} from './aiContract.js';

type Notification=Parameters<ExternalInvitationPublisher>[0];
export type InvitationPublicationReader=(notification:Notification)=>Promise<'confirmed'|'not_sent'|'unknown'|{state:'confirmed';evidenceId:string;evidenceKind:string;notificationSha256:string}>;
export interface AiInvitationServices{publisher?:ExternalInvitationPublisher;readPublication?:InvitationPublicationReader}
export async function journalInvitation(port:ActorQueryPort,actor:ServerActorV1,operationId:string,name:string,input:Record<string,unknown>,data:unknown){
 let notification:Notification|undefined;
 if(name==='invites.create'&&object(input.value).external===true){
  const invite=object(data),board=await resolveBoard(port,text(input.workspaceId),text(input.boardId));
  notification={action:'submit',requestId:text(invite.id),invitationId:text(invite.id),inviterPrincipalId:actor.principalId,
   boardId:board.id,role:text(invite.defaultRole),expiresAt:new Date(Number(invite.expiresAt)).toISOString(),contactEmail:text(invite.email),company:'',note:''};
 }else if(name==='invites.revoke'&&data===true)notification={action:'withdraw',requestId:text(input.id)};
 if(!notification)return false;
 await port.query(`INSERT INTO projed_core.ai_effect_receipts(principal_id,local_user_id,operation_id,effect,operation,intent_hash,input,state)
  VALUES($1,$2,$3,'invitation',$4,$5,$6,'pending')`,[actor.principalId,actor.localUserId,operationId,name,digest(notification),notification]);
 return true;
}
/** The native publisher is called once after durable commit. Lost acknowledgements
 * are reconciled only by an owner receipt reader; no guessed resend or second
 * invitation is produced. A failed reader preserves unknown state. */
export async function reconcileInvitation(
 operationId:string,result:unknown,services:AiInvitationServices,
 transaction:<T>(action:(port:ActorQueryPort)=>Promise<T>)=>Promise<T>,
 effect='invitation',
){
 const row=await transaction(async port=>(await port.query<{input:Notification;state:string;result:Record<string,unknown>|null}>(
  "SELECT input,state,result FROM projed_core.ai_effect_receipts WHERE operation_id=$1 AND effect=$2",[operationId,effect])).rows[0]);
 if(!row)return result;
 let state=row.state;
 let expectedState=row.state,persist=false;
 let evidence=row.result?.ownerEvidence;
 let readAttempted=false;
 if(state==='unknown'||state==='dispatching'||state==='confirmed'&&!evidence){
  readAttempted=true;
  const outcome=await services.readPublication?.(row.input).catch(()=>'unknown');
  if(outcome==='confirmed'||typeof outcome==='object'&&outcome.state==='confirmed')state='confirmed';else if(outcome==='not_sent'&&state==='unknown')state='pending';
  if(typeof outcome==='object')evidence={evidenceId:outcome.evidenceId,evidenceKind:outcome.evidenceKind,notificationSha256:outcome.notificationSha256};
  persist=state!==row.state||Boolean(evidence);
 }
 if(state==='pending'&&services.publisher){
  const claimed=await transaction(async port=>(await port.query("UPDATE projed_core.ai_effect_receipts SET state='dispatching' WHERE operation_id=$1 AND effect=$3 AND state=$2 RETURNING 1",[operationId,row.state,effect])).rowCount===1);
  if(claimed){expectedState='dispatching';persist=true;try{await services.publisher(row.input);state='confirmed';}catch{state='unknown';}}
  else persist=false; // Another request owns dispatch; never reset its claim.
 }
 if(state==='confirmed'&&!evidence&&!readAttempted){const receipt=await services.readPublication?.(row.input).catch(()=>'unknown');if(typeof receipt==='object'){evidence={evidenceId:receipt.evidenceId,evidenceKind:receipt.evidenceKind,notificationSha256:receipt.notificationSha256};persist=true;}}
 if(persist)await transaction(async port=>{await port.query("UPDATE projed_core.ai_effect_receipts SET state=$2,result=COALESCE(result,'{}'::jsonb)||$5::jsonb WHERE operation_id=$1 AND effect=$3 AND state=$4",[operationId,state,effect,expectedState,evidence?{ownerEvidence:evidence}:{}]);});
 const final=await transaction(async port=>(await port.query("SELECT state,result FROM projed_core.ai_effect_receipts WHERE operation_id=$1 AND effect=$2",[operationId,effect])).rows[0]);
 state=String(final?.state??'unknown');evidence=final?.result?.ownerEvidence;
 return {...object(result),externalPublication:{state,requestId:row.input.requestId,action:row.input.action,...(evidence?{ownerEvidence:evidence}:{})},
  completeness:state==='confirmed'?{state:'complete'}:{state:'partial',reason:'Native invitation committed; external qualification acknowledgement is pending; use the original operationId readback'}};
}
