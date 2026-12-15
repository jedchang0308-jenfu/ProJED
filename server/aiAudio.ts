import type {RuntimeConfig} from './config.js';
import {createHash} from 'node:crypto';
import type {RuntimeDatabase} from './db.js';
import {runActorTransaction,type ActorQueryPort,type ServerActorV1} from './actorTransaction.js';
import {MeetingAudioService} from './meetingAudio.js';
import {requireAudioMime,requirePositiveVersion} from './meetingCaptureInput.js';
import {asKernelError} from './errors.js';
import {AI_CONTRACT,AiError,digest,object,uuid} from './aiContract.js';

export const audioCommands=['attachments.audio.upload','meeting.audio.verify'];
type Input=Record<string,unknown>;
type Journal={operation:string;intent_hash:string;input:Input;state:string;result:Input|null};
/** Storage bytes stay in the protected native service. The intent journal stores
 * only their digest/size and native capture/segment identifiers, never the blob. */
export class AiAudioCommands{
 constructor(readonly config:RuntimeConfig,readonly database:RuntimeDatabase,readonly audio:MeetingAudioService){}
 async authorize(port:ActorQueryPort,input:Input){
  const v=object(input.value);
  const capture=(await port.query<{record_id:string;source_version:number}>(
   'SELECT record_id::text,source_version FROM projed_core.meeting_capture_sessions WHERE id=$1::uuid',[uuid(v.captureId)])).rows[0];
  if(!capture)throw new AiError('not_found',404);
  if(capture.source_version!==requirePositiveVersion(v.expectedSourceVersion))throw new AiError('operation_conflict',409);
  await port.authorizeMeetingCaptureMutation(capture.record_id,String(v.captureId));
  if(v.segmentId!==undefined){
   const row=await port.query('SELECT 1 FROM projed_core.meeting_capture_segments WHERE id=$1::uuid AND capture_id=$2::uuid AND source_version=$3 AND segment_index=$4',
    [uuid(v.segmentId),v.captureId,v.expectedSourceVersion,v.segmentIndex]);
   if(row.rowCount!==1)throw new AiError('not_found',404);
  }
 }
 async execute(name:string,input:Input,operationId:string,requestId:string,currentActor:()=>Promise<ServerActorV1>){
  const actor=await currentActor(),value=object(input.value),hash=digest({operation:name,input});
  let bytes:Buffer|undefined;
  if(name==='attachments.audio.upload'){
   if(typeof value.content!=='string')throw new AiError('invalid_request');
   const encoded=value.content;bytes=Buffer.from(encoded,'base64');
   if(!bytes.length||bytes.length>10*1024*1024||bytes.toString('base64')!==encoded)throw new AiError('invalid_request');
   requireAudioMime(value.mime);
  }
  const metadata={...value};delete metadata.content;
  if(bytes)Object.assign(metadata,{contentSha256:createHash('sha256').update(bytes).digest('hex'),contentBytes:bytes.length});
  const row=await runActorTransaction(this.database,this.config,actor,async port=>{
   await this.authorize(port,input);
   if((await port.query('SELECT 1 FROM projed_core.ai_operations WHERE principal_id=$1 AND operation_id=$2',[actor.principalId,operationId])).rowCount)throw new AiError('operation_conflict',409);
   if((await port.query("SELECT 1 FROM projed_core.ai_effect_receipts WHERE operation_id=$1 AND effect<>'audio'",[operationId])).rowCount)throw new AiError('operation_conflict',409);
   const found=(await port.query<Journal>("SELECT * FROM projed_core.ai_effect_receipts WHERE principal_id=$1 AND operation_id=$2 AND effect='audio'",[actor.principalId,operationId])).rows[0];
   if(found){if(found.intent_hash!==hash)throw new AiError('operation_conflict',409);return found;}
   const result={requestId};
   await port.query(`INSERT INTO projed_core.ai_effect_receipts(principal_id,local_user_id,operation_id,effect,operation,intent_hash,input,state,result)
    VALUES($1,$2,$3,'audio',$4,$5,$6,'pending',$7)`,[actor.principalId,actor.localUserId,operationId,name,hash,{value:metadata},result]);
   return {operation:name,intent_hash:hash,input:{value:metadata},state:'pending',result};
  });
  if(row.state==='confirmed')return row.result;
  try{
   // The native service claims durable per-segment write tokens before sending.
   // A replay with an unknown write only reads the original object; it never
   // performs another upload. Same operationId additionally binds the payload.
   const signal=AbortSignal.timeout(29000);
   const data=name==='attachments.audio.upload'
    ?await this.audio.upload(currentActor,uuid(value.segmentId),Number(value.expectedSourceVersion),bytes!,requireAudioMime(value.mime),signal)
    :await this.audio.verify(currentActor,{...value,operation:'verify-segment'},signal);
   return await this.confirm(await currentActor(),operationId,row,data);
  }catch(error){if(asKernelError(error).httpStatus>=500)throw new AiError('operation_unknown',503,true);throw error;}
 }
 async confirm(actor:ServerActorV1,operationId:string,row:Journal,data:unknown){
  const result={contractVersion:AI_CONTRACT,appKey:'projed',requestId:row.result?.requestId,operationId,data,
   provenance:{queriedAt:new Date().toISOString(),sourceVersion:digest(data),sources:[]},completeness:{state:'complete'}};
  return runActorTransaction(this.database,this.config,actor,async port=>{
   await this.authorize(port,row.input);
   const existing=(await port.query<Journal>("SELECT * FROM projed_core.ai_effect_receipts WHERE principal_id=$1 AND operation_id=$2 AND effect='audio'",[actor.principalId,operationId])).rows[0];
   if(existing?.state==='confirmed')return existing.result;
   await port.query("UPDATE projed_core.ai_effect_receipts SET state='confirmed',result=$3 WHERE principal_id=$1 AND operation_id=$2 AND effect='audio'",[actor.principalId,operationId,result]);
   return result;
  });
 }
 async readback(operationId:string,currentActor:()=>Promise<ServerActorV1>){
  const actor=await currentActor();
  const row=await runActorTransaction(this.database,this.config,actor,async port=>{
   const found=(await port.query<Journal>("SELECT * FROM projed_core.ai_effect_receipts WHERE principal_id=$1 AND operation_id=$2 AND effect='audio'",[actor.principalId,operationId])).rows[0];
   if(found)await this.authorize(port,found.input);return found;
  });
  if(!row)return undefined;if(row.state==='confirmed')return {state:'committed',result:row.result};
  const v=object(row.input.value);
  const claimed=await runActorTransaction(this.database,this.config,actor,async port=>(await port.query<{upload_state:string}>(
   'SELECT upload_state FROM projed_core.meeting_capture_segments WHERE capture_id=$1::uuid AND source_version=$2 AND segment_index=$3',
   [v.captureId,v.expectedSourceVersion,v.segmentIndex])).rows[0],{readOnly:true});
  if(!claimed||claimed.upload_state==='pending')return {state:'pending'};
  // Native readback verifies digest, generation, current access and source version.
  // It can finish a previous storage write, but never sends new bytes.
  const data=await this.audio.verify(currentActor,{operation:'verify-segment',captureId:v.captureId,expectedSourceVersion:v.expectedSourceVersion,segmentIndex:v.segmentIndex},AbortSignal.timeout(8000));
  return {state:'committed',result:await this.confirm(await currentActor(),operationId,row,data)};
 }
}
