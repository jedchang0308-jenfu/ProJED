import {AiError,object} from './aiContract.js';
import {nativePayloadSchema,operationGuidance} from './aiNativeSchemas.js';
import {MAX_SUBTREE} from './taskTracking.js';
export {operationGuidance};
type Schema=Record<string,unknown>;
const s={type:'string'},n={type:'number'},b={type:'boolean'},ids={type:'array',items:s},nullableString={type:['string','null']};
const page={cursor:{type:'string',maxLength:1024},pageSize:{type:'integer',minimum:1,maximum:200}};
const memberSource='從同一看板 board_members.list 取 userId。';
const taskTags={...ids,description:'從同一工作區 tags.list 取標籤 id，勿填標籤名稱。'};
const taskId={...s,description:'從同一看板 tasks.list 取任務 id。'};
const task:Record<string,Schema>={id:s,parentId:{...nullableString,description:'從 tasks.list 選父任務 id，根層填 null。'},title:s,description:nullableString,status:{enum:['todo','in_progress','onhold','completed','delayed','unsure']},
  assigneeId:{...nullableString,description:memberSource+'只有未提供 assigneeIds 時才採用。'},
  assigneeIds:{...ids,description:memberSource+'優先於 assigneeId。'},
  collaboratorIds:{...ids,description:memberSource+'與負責人重複的項目會移除。'},tagIds:taskTags,startDate:nullableString,endDate:nullableString,
  isDurationLocked:{type:['boolean','null']},nodeType:{enum:['group','task','milestone',null]},kanbanStageId:nullableString,
  order:n,isArchived:b,detailNotes:{type:'array',items:{type:'object',required:['id','title','content'],properties:{id:s,title:s,content:s,richContent:{type:'object',required:['schema','editorState'],properties:{schema:{enum:['task-note.lexical-v1']},editorState:{type:'object',required:['root'],properties:{root:{type:'object',required:['type'],properties:{type:{enum:['root']},children:{type:'array',items:{type:'object'}}},description:'Original Lexical tree from tasks.list: root/paragraph/heading/list/listitem/link/text/linebreak nodes, recursively nested children; preserve formatting fields.'}}}}}}}}};
function obj(properties:Record<string,Schema>,required:string[]=[]):Schema{return{type:'object',properties,required,additionalProperties:false};}
export function inputSchema(name:string,command:boolean):Schema{
  if(name.startsWith('meeting.synthesis.'))return obj({workspaceId:s,boardId:s,recordId:s,draftMetadata:{type:'object',description:'Original unsaved human draft metadata, including quick-notes/protected blocks. Existing record uses its current native metadata.'},source:{type:'object',required:['title','rawContent','taskLinks','tasks','activities','requiredContractVersion'],properties:{title:s,rawContent:s,participantsText:s,occurredAt:n,taskLinks:{type:'array',items:obj({nodeId:s,role:s},['nodeId','role'])},tasks:{type:'array',items:{type:'object',required:['id'],properties:{id:s,title:s,parentId:nullableString,path:{type:'array',items:obj({id:s,title:s},['id','title'])},depth:n,groupId:s,groupTitle:s,order:n,status:s,description:s,detailNotesText:s,startDate:s,endDate:s}}},activities:{type:'array',items:obj({eventType:s,nodeId:s,title:s,occurredAt:n,summary:s,payload:{type:'object'}},['nodeId'])},requiredContractVersion:{enum:['meeting-synthesis-v2']}},description:'Exact native MeetingSynthesisInput: title, rawContent, participantsText, occurredAt, taskLinks [{nodeId,role}], tasks [{id,title,parentId,path,depth,groupId,groupTitle,status,description,detailNotesText,startDate,endDate,order}], activities [{eventType,nodeId,title,occurredAt,summary,payload}], requiredContractVersion. Read original draft with records.read; tasks.list/activity.list supply facts. User-authored unsaved text may be supplied.'},snapshot:s,providerText:s,runId:s},['workspaceId','boardId','source',...(name.endsWith('validate')?['snapshot','providerText','runId']:[])]);
  if(name.startsWith('rag.'))return obj({...page,workspaceId:s,boardId:s,query:s,answer:s,snapshot:s,citations:{type:'array',items:obj({id:s,sourceHash:s},['id','sourceHash'])}},['workspaceId',...(name==='rag.answer.validate'?['query','answer','snapshot','citations']:[])]);
  if(name==='attachments.audio.upload')return obj({value:obj({segmentId:s,captureId:s,expectedSourceVersion:{type:'integer',minimum:1},segmentIndex:{type:'integer',minimum:0,maximum:4095},mime:s,content:{type:'string',maxLength:13981016}},['segmentId','captureId','expectedSourceVersion','segmentIndex','mime','content'])},['value']);
  if(name==='meeting.audio.verify')return obj({value:nativePayloadSchema(name,task)!},['value']);
  if(name==='tasks.quick.receipt')return obj({captureId:s},['captureId']);
  if(name==='tasks.open.mine')return obj(page);
  if(name.startsWith('attachments.'))return obj({resourceId:s,attachmentId:s,action:{enum:['preview','download']},offset:{type:'integer',minimum:0},maxBytes:{type:'integer',minimum:1,maximum:3145728}},['resourceId','attachmentId','action']);
  const props:Record<string,Schema>=command?{}:{...page};const required:string[]=[];
  const workspaceScoped=name!=='invites.accept'&&(/^(tasks\.(list|create|update|batch|delete|notes|order|schedule|tags)|tags\.|dependencies\.|workspace_members\.|board_members\.|permissions\.|invites\.|records\.|tracking\.|boards\.(create|update|delete|transfer)|backup\.(read|fingerprint))/.test(name)||['workspaces.update','workspaces.delete','activity.create','audit.create'].includes(name));
  const boardScoped=name!=='invites.accept'&&/^(tasks\.(list|create|update|batch|delete|notes|order|schedule|tags)|dependencies\.|board_members\.|permissions\.|invites\.|records\.|boards\.(update|delete|transfer)|backup\.(read|fingerprint))/.test(name);
  if(workspaceScoped){props.workspaceId={...s,description:'從 workspaces.list 取工作區 id。'};required.push('workspaceId');}
  if(boardScoped){props.boardId={...s,description:'從該工作區 boards.list 取看板 id。'};required.push('boardId');}
  if(name.startsWith('preferences.filters.')){props.boardId=s;required.push('boardId');}
  if(name==='boards.list')props.workspaceId=s;
  if(['activity.create','audit.create'].includes(name))props.boardId=s;
  if(name==='tracking.tasks.canonical.read'){props.taskIds={type:'array',maxItems:MAX_SUBTREE,items:{type:'string',minLength:1,maxLength:512}};required.push('taskIds');}
  if(name==='records.by_task.list'){props.taskId=s;props.includeArchived=b;required.push('taskId');}
  if(/\.(update|delete|archive|revoke|read)$/.test(name)&&!name.startsWith('tracking.')&&!name.startsWith('session.profile.')&&!name.startsWith('permissions.')&&!['tasks.batch.update','tasks.order.update','tasks.schedule.update','preferences.layout.update','preferences.filters.update','preferences.layout.read','preferences.filters.read','backup.read','meeting.review.read'].includes(name)
    ||name==='tasks.notes.update'||name==='tasks.tags.set'||name==='tasks.unplaced.upsert'||name==='documents.versions.list'||name==='documents.chunks.list'||name==='board_members.upsert'||name==='calendar.rotate'||name==='calendar.set_active'){
    if(!name.startsWith('workspaces.')&&!name.startsWith('boards.')&&!name.startsWith('preferences.')&&!name.startsWith('backup.')){props.id=s;required.push('id');}
  }
  const noValue=new Set(['tasks.delete','tasks.unplaced.delete','tags.delete','dependencies.delete','workspaces.delete','boards.delete','board_members.delete','invites.revoke','records.archive','calendar.delete','calendar.rotate','calendar.set_active','preferences.filters.delete']);
  if(command&&!noValue.has(name)||['tasks.schedule.status','activity.list','backup.plan','meeting.review.read','boards.transfer.preview'].includes(name)){
    if(!['tasks.tags.set','board_members.upsert'].includes(name)){
      const payload=nativePayloadSchema(name,task);
      if(!payload)throw new Error(`Missing native AI payload schema: ${name}`);
      props.value=payload;required.push('value');
    }
  }
  if(name==='tasks.unplaced.upsert')props.expectedTask={anyOf:[nativePayloadSchema(name,task)!,{type:'null'}],description:'CAS: copy the complete original tasks.unplaced.list row, or null only when creating a new task.'};
  if(name==='preferences.filters.delete')props.expectedVersion={enum:[6],description:'Optional native CAS; omit for the normal unconditional delete of your own preference.'};
  if(name==='tasks.update'||name==='tasks.tags.set')props.id=taskId;
  if(name==='tasks.tags.set'){props.tagIds=taskTags;required.push('tagIds');}
  if(name==='board_members.upsert'){props.role={enum:['owner','admin','project_manager','member','viewer']};required.push('role');}
  if(name==='calendar.set_active'){props.active=b;required.push('active');}
  return {...obj(props,required),description:operationGuidance(name)};
}
/** Small validator for the deliberately limited schemas emitted above. Native
 * command validation remains the authority for resource and business rules. */
export function validateInput(value:unknown,schema:Schema):void{
  if(Array.isArray(schema.anyOf)&&!schema.anyOf.some(candidate=>{try{validateInput(value,object(candidate));return true;}catch{return false;}}))throw new AiError('invalid_request');
  if(Array.isArray(schema.enum)&&!schema.enum.includes(value))throw new AiError('invalid_request');
  const types=Array.isArray(schema.type)?schema.type:typeof schema.type==='string'?[schema.type]:[];
  if(types.length&&!types.some(type=>type==='null'?value===null:type==='array'?Array.isArray(value):type==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):type==='integer'?Number.isSafeInteger(value):typeof value===type))throw new AiError('invalid_request');
  if(typeof value==='number'&&(typeof schema.minimum==='number'&&value<schema.minimum||typeof schema.maximum==='number'&&value>schema.maximum))throw new AiError('invalid_request');
  if(typeof value==='string'&&typeof schema.maxLength==='number'&&value.length>schema.maxLength)throw new AiError('invalid_request');
  if(typeof value==='string'&&typeof schema.minLength==='number'&&value.length<schema.minLength)throw new AiError('invalid_request');
  if(Array.isArray(value)&&(typeof schema.minItems==='number'&&value.length<schema.minItems||typeof schema.maxItems==='number'&&value.length>schema.maxItems))throw new AiError('invalid_request');
  if(Array.isArray(value)&&schema.items)for(const entry of value)validateInput(entry,object(schema.items));
  if(value&&typeof value==='object'&&!Array.isArray(value)&&schema.properties){
    const data=object(value),properties=object(schema.properties);
    if(Array.isArray(schema.required)&&schema.required.some(key=>typeof key!=='string'||!Object.hasOwn(data,key)))throw new AiError('invalid_request');
    for(const [key,entry]of Object.entries(data)){
      if(!Object.hasOwn(properties,key)){if(schema.additionalProperties===false)throw new AiError('invalid_request');else if(schema.additionalProperties&&typeof schema.additionalProperties==='object')validateInput(entry,object(schema.additionalProperties));}
      else validateInput(entry,object(properties[key]));
    }
  }
}

export function inferenceOutputSchema(name:string):Record<string,unknown>|undefined{
 if(name==='meeting.synthesis.prepare')return obj({snapshot:s,recordUpdatedAt:n,normalized:{type:'object',description:'{input: normalized original MeetingSynthesisInput, normalization:{receivedActivityCount,acceptedActivityCount,droppedActivityCount}}'},prompt:s,next:s},['snapshot','normalized','prompt','next']);
 if(name==='meeting.synthesis.validate')return obj({content:s,warnings:ids,linkedTaskIds:ids,provider:{enum:['tool-owned']},model:s,contractVersion:s,functionVersion:s,runId:s,generatedAt:s,normalization:{type:'object'},projectedDraft:{type:'object',description:'Normal records.upsert value with merged full human source, metadata trace, quick-note/protected blocks and synced links; save this instead of raw content.'},validated:b,quality:{type:'object',description:'Successful native quality report or safe failure details {violations,affectedTaskIds,runId,functionVersion}',properties:{passed:b,checks:ids,violations:ids}},snapshot:s,recordUpdatedAt:n,next:s},['validated','quality','snapshot']);
 if(name==='rag.sources.prepare')return {type:'array',items:obj({id:s,sourceId:s,kind:s,offset:n,totalCharacters:n,content:s,sourceHash:s,snapshot:s,selection:{enum:['tool-owned']},documentCount:n,liveBoardCount:n,parts:n,hasAnswerSources:b,reference:{type:'object',description:'Server-generated native document/version/source identity and exact readOperation/readInput; deepLink=null explicitly means no normal version-specific UI deep link.'},next:s},['id','sourceId','kind','sourceHash','snapshot','selection'])};
 if(name==='rag.answer.validate')return obj({answer:s,citations:{type:'array',items:{type:'object',description:'Exact prepared derived part id/sourceId/kind/offset/content/sourceHash; document JSON includes document id/versionId/version/contentHash and source-table identity.'}},selection:{enum:['tool-owned']},snapshot:s,sourcesValidated:b,next:s},['answer','citations','selection','snapshot','sourcesValidated']);
}
