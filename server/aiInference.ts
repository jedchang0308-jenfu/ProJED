import type {ActorQueryPort,ServerActorV1} from './actorTransaction.js';
import {AiError,digest,object,text} from './aiContract.js';
import {DomainReadRepository,resolveBoard,resolveWorkspace} from './domainRead.js';
import {RecordActivityRepository} from './recordActivity.js';
import {resolveRagScope,readLiveRagSnapshot} from './ragRead.js';
import {parseMeetingSynthesisRequest,buildMeetingSynthesisPrompt,completeMeetingSynthesis,MeetingSynthesisQualityError} from './meetingSynthesis.js';

import {projectMeetingSynthesisDraft} from '../src/utils/meetingSynthesisProjection.js';
import type {DraftTaskLink} from '../src/utils/recordContentMentions.js';
import {markMeetingProjectChangeImportAiIntegrated} from '../src/utils/meetingProjectChangeImport.js';

const read=new DomainReadRepository(),records=new RecordActivityRepository();
const stamp=(actor:ServerActorV1,scope:unknown,source:unknown)=>digest({principalId:actor.principalId,localUserId:actor.localUserId,scope,source});
function unchanged(actual:string,expected:unknown){if(actual!==text(expected))throw new AiError('source_changed',409);}
/** Only actor-visible rows enter the corpus. RLS applies before collection. No provider/worker/storage dependency. */
export async function ragCorpus(p:ActorQueryPort,a:ServerActorV1,i:Record<string,unknown>){
 const scope=await resolveRagScope(p,text(i.workspaceId),i.boardId===undefined?null:text(i.boardId));
 const docs=(await p.query(`SELECT d.id::text,d.title,d.source_table AS "sourceTable",d.source_id::text AS "sourceId",d.source_type AS "sourceType",v.id::text AS "versionId",v.version,v.content_hash AS "contentHash",v.content
 FROM projed_core.documents d JOIN LATERAL (SELECT id,version,content_hash,content FROM projed_core.document_versions WHERE tenant_id=d.tenant_id AND document_id=d.id ORDER BY version DESC,id DESC LIMIT 1) v ON true
 WHERE d.tenant_id=$1::uuid AND ($2::uuid IS NULL OR d.project_id=$2::uuid) AND d.rag_enabled AND v.content_hash=d.content_hash ORDER BY d.id`,[scope.tenantId,scope.projectId])).rows;
 const workspace=await resolveWorkspace(p,text(i.workspaceId));
 const boards=(await p.query('SELECT id::text,legacy_board_id AS "boardId",title,sort_order AS "order" FROM projed_core.projects WHERE tenant_id=$1::uuid AND ($2::uuid IS NULL OR id=$2::uuid) ORDER BY id',[scope.tenantId,scope.projectId])).rows;
 const live:unknown[]=[];
 for(const b of boards)live.push({board:b,tasks:await read.listTasks(p,workspace.legacyWorkspaceId,String(b.boardId)),dependencies:await read.listDependencies(p,workspace.legacyWorkspaceId,String(b.boardId)),members:(await p.query('SELECT user_id::text AS "userId",role,member_display_name AS "displayName" FROM projed_core.project_members WHERE tenant_id=$1::uuid AND project_id=$2::uuid ORDER BY user_id',[scope.tenantId,b.id])).rows});
 const nativeSnapshot=await readLiveRagSnapshot(p,scope);
 const rows:Array<Record<string,unknown>>=[];
 const add=(id:string,kind:string,source:unknown,parent?:{id:string;boardId:string})=>{const value=object(source);const reference=kind==='document-version'?{kind:'document-version',documentId:value.id,versionId:value.versionId,version:value.version,contentHash:value.contentHash,sourceTable:value.sourceTable,sourceId:value.sourceId,title:value.title,readOperation:'documents.versions.list',readInput:{id:value.id},attachmentOperation:'attachments.document.read',attachmentInput:{resourceId:value.id,attachmentId:value.versionId,action:'preview'},deepLink:null,deepLinkReason:'No normal version-specific UI deep link; use the supplied native read operation/IDs.'}:{kind,workspaceId:workspace.legacyWorkspaceId,workspaceStorageId:scope.tenantId,boardId:parent?.boardId,boardStorageId:parent?.id??scope.projectId,readInput:{workspaceId:workspace.legacyWorkspaceId,...(parent?{boardId:parent.boardId}:scope.projectId?{boardId:scope.projectId}:{})},readOperation:kind==='live-task'?'tasks.list':kind==='live-dependency'?'dependencies.list':kind==='live-member'?'board_members.list':'rag.sources.prepare',readSourceId:id,deepLink:null,deepLinkReason:'Aggregate/source reference; no fabricated part URL. Original identifiers are preserved in content.'};const content=JSON.stringify(source),sourceHash=digest(source);for(let offset=0;offset<content.length;offset+=6000)rows.push({id:id+':'+offset,sourceId:id,kind,offset,totalCharacters:content.length,content:content.slice(offset,offset+6000),sourceHash,reference});};
 for(const d of docs)add('document:'+d.id,'document-version',d);
 add('native-live','native-bounded-live-snapshot',JSON.parse(nativeSnapshot));
 for(const item of live){
  const board=object(item),parent=object(board.board) as {id:string;boardId:string};
  add('board:'+parent.id,'live-board',board.board,parent);
  for(const member of board.members as unknown[])add('member:'+parent.id+':'+String(object(member).userId),'live-member',member,parent);
  for(const task of board.tasks as unknown[])add('task:'+parent.id+':'+String(object(task).id),'live-task',task,parent);
  for(const dep of board.dependencies as unknown[])add('dependency:'+parent.id+':'+String(object(dep).id),'live-dependency',dep,parent);
 }

 const snapshot=stamp(a,scope,{docs,live,nativeSnapshot});rows.unshift({id:'corpus',sourceId:'corpus',kind:'manifest',sourceHash:snapshot,documentCount:docs.length,liveBoardCount:live.length,parts:rows.length,hasAnswerSources:docs.length>0||live.length>0});return {scope,snapshot,rows};
}
export async function prepareRag(p:ActorQueryPort,a:ServerActorV1,i:Record<string,unknown>){const c=await ragCorpus(p,a,i);return c.rows.map(row=>({...row,snapshot:c.snapshot,selection:'tool-owned',next:'Read all pages/parts; submit rag.answer.validate with snapshot, answer and exact cited part id/sourceHash. No vector similarity is asserted.'}));}
export async function validateRag(p:ActorQueryPort,a:ServerActorV1,i:Record<string,unknown>){
 const c=await ragCorpus(p,a,i);text(i.snapshot);if(typeof i.answer!=='string'||!i.answer.trim()||typeof i.query!=='string'||!i.query.trim()||i.query.length>4000)throw new AiError('invalid_request');
 if(!Array.isArray(i.citations))throw new AiError('invalid_request');
 const citations=i.citations.map(candidate=>{const ref=object(candidate),row=c.rows.find(x=>x.kind!=='manifest'&&x.id===ref.id&&x.sourceHash===ref.sourceHash);if(!row)throw new AiError('source_changed',409);return row;});
 if(c.rows[0]?.hasAnswerSources===true&&citations.length===0)throw new AiError('invalid_request');
 return {answer:i.answer,citations,selection:'tool-owned',snapshot:c.snapshot,sourcesValidated:true,next:'Citations are validated against current authorized sources; answer facts have not been independently verified; save using records.upsert only if requested. This query does not persist an answer or invoke a company model.'};
}
async function meetingContext(p:ActorQueryPort,a:ServerActorV1,i:Record<string,unknown>){
 const ws=text(i.workspaceId),board=text(i.boardId);const scope=await resolveBoard(p,ws,board);await resolveRagScope(p,ws,board);
 const record=i.recordId===undefined?null:await records.getRecord(p,ws,board,text(i.recordId));if(record&&(record.type!=='meeting'||record.status!=='draft'))throw new AiError('invalid_request');
 const source=parseMeetingSynthesisRequest(object(i.source));
 return {source,record,scope,snapshot:stamp(a,scope,{record,source:object(i.source),draftMetadata:record?undefined:i.draftMetadata})};
}
export async function prepareMeeting(p:ActorQueryPort,a:ServerActorV1,i:Record<string,unknown>){const c=await meetingContext(p,a,i);return {snapshot:c.snapshot,recordUpdatedAt:c.record?.updatedAt,normalized:c.source,prompt:buildMeetingSynthesisPrompt(c.source.input),next:'Use your own model; submit the SAME source/recordId/snapshot with providerText JSON to meeting.synthesis.validate. Only draft content, no task mutation. After validation save ONLY projectedDraft with original records.upsert/review; raw content omits the human-draft preservation projection.'};}
export async function validateMeeting(p:ActorQueryPort,a:ServerActorV1,i:Record<string,unknown>){const c=await meetingContext(p,a,i);unchanged(c.snapshot,i.snapshot);if(typeof i.providerText!=='string')throw new AiError('invalid_request');let result;try{result=completeMeetingSynthesis(c.source,i.providerText,{runId:text(i.runId),model:'tool-owned'});}catch(error){if(error instanceof MeetingSynthesisQualityError)return {validated:false,quality:error.details,snapshot:c.snapshot,next:'Repair your model output using the original violations; do not save failed content.'};throw error;}const ownedResult={...result,provider:'tool-owned'};
 const raw=object(i.source),record=c.record;
 const draft={...(record?{id:record.id}:{}),type:'meeting' as const,title:record?.title??String(raw.title),content:String(raw.rawContent),status:'draft' as const,visibility:record?.visibility??'private',occurredAt:record?.occurredAt??raw.occurredAt,participantsText:record?.participantsText??raw.participantsText,metadata:record?.metadata??(i.draftMetadata===undefined?{}:object(i.draftMetadata)),taskLinks:(record?.taskLinks??raw.taskLinks) as DraftTaskLink[],legacyTaskLinkNodeIds:record?.taskLinks.map(link=>link.nodeId)??[]};
 let projection;try{projection=projectMeetingSynthesisDraft(draft,String(raw.rawContent),ownedResult);}catch(error){return {validated:false,quality:{violations:['HUMAN_DRAFT_PROJECTION_FAILED'],message:error instanceof Error?error.message:'Projection failed'},snapshot:c.snapshot};}
 const {legacyTaskLinkNodeIds,...projectedDraft}=projection.draft;
 return {validated:true,...ownedResult,projectedDraft:{...projectedDraft,metadata:markMeetingProjectChangeImportAiIntegrated(projectedDraft.metadata,c.scope.legacyBoardId)},retainedLegacyTaskLinkNodeIds:legacyTaskLinkNodeIds,snapshot:c.snapshot,recordUpdatedAt:record?.updatedAt,next:'Save ONLY projectedDraft using original records.upsert/review after human review, never raw content. Original native save permissions/CAS apply; validation and save are not atomic.'};}
