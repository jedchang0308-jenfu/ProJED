/** AI may record incomplete capture facts, but has no tool-owned ASR/job lane.
 * Native browser provider execution and qualifications remain unchanged. */
import type {ActorQueryPort} from './actorTransaction.js';
import {AiError} from './aiContract.js';
import {KernelError} from './errors.js';
import {MeetingUploadRepository} from './meetingUpload.js';
import {normalizeMeetingUploadCompletion} from './meetingUploadInput.js';

export async function executeAiMeetingUpload(port:ActorQueryPort,body:unknown,uploads?:MeetingUploadRepository|null){
 if(uploads===null)throw new KernelError('ASR_PROVIDER_UNQUALIFIED','Meeting ASR provider is not qualified',503);
 const input=normalizeMeetingUploadCompletion(body);
 if(input.sourceCompleteness==='complete'){
  // Retain native visibility and write authority before reporting the globally
  // pending provider execution lane. Never enter complete_meeting_upload_v1.
  const row=await port.query<{record_id:string}>('SELECT record_id::text FROM projed_core.meeting_capture_sessions WHERE id=$1::uuid',[input.captureId]);
  if(row.rows.length!==1)throw new KernelError('RESOURCE_NOT_FOUND','Meeting capture is unavailable',404);
  await port.authorizeMeetingCaptureMutation(row.rows[0]!.record_id,input.captureId);
  throw new AiError('not_onboarded',409,false);
 }
 const repository=uploads===undefined?new MeetingUploadRepository():uploads;
 return repository.execute(port,body);
}
