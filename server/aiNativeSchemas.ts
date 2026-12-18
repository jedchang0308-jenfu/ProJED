import {COLLABORATION_ROLES,PERMISSION_CAPABILITIES} from './domainRead.js';
import {INCLUDED_DOMAINS,INCLUDED_DOMAINS_V2,EXCLUDED_DOMAINS} from './backup.js';
import {ACTIVITY_TYPES,AUDIT_ACTIONS} from './recordActivity.js';

type Schema=Record<string,unknown>;
const s:Schema={type:'string'},n:Schema={type:'number'},b:Schema={type:'boolean'},nil:Schema={type:'null'};
const ns:Schema={type:['string','null']},json:Schema={type:'object',additionalProperties:true};
const choice=(...values:unknown[]):Schema=>({enum:values});
const arr=(items:Schema,minItems?:number,maxItems?:number):Schema=>({type:'array',items,...(minItems===undefined?{}:{minItems}),...(maxItems===undefined?{}:{maxItems})});
const ids=arr(s),any=(...anyOf:Schema[]):Schema=>({anyOf});
const obj=(properties:Record<string,Schema>,required:string[]=[],additionalProperties:boolean|Schema=false):Schema=>({type:'object',properties,required,additionalProperties});
const described=(schema:Schema,description:string):Schema=>({...schema,description});
// These native meeting parsers also accept numeric strings and MIME parameters.
// Do not narrow them to JSON numbers or a literal MIME enum at this boundary.
const numeric=described({type:['number','string']},'Native finite numeric value or numeric string; integer/range checks remain in the native parser.');
const version=described(numeric,'Current positive sourceVersion from meeting.capture status; conflicts require a fresh read.');
const mime=described({type:['string','null']},'audio/webm, audio/ogg, audio/mp4, audio/mpeg or audio/wav; native MIME parameters/case normalization are accepted. Omitted/null defaults to audio/webm where native permits.');
const status=choice('todo','in_progress','onhold','completed','delayed','unsure');
const linkRole=choice('main','related','decision','blocker','follow_up');
const links=arr(obj({nodeId:s,role:linkRole},['nodeId','role'],true));
const snapshot=obj({startDate:ns,endDate:ns,status,isDurationLocked:{type:['boolean','null']},isArchived:b},['startDate','endDate','status','isDurationLocked','isArchived']);
const dependency={fromId:s,fromSide:choice('start','end'),toId:s,toSide:choice('start','end'),offset:n};
const ownership=any(obj({kind:choice('account_unplaced')},['kind']),obj({kind:choice('board'),workspaceId:s,boardId:s},['kind','workspaceId','boardId']));
const filter=obj({statuses:arr(status),due:obj({includeOverdue:b,upcomingWithinDays:any({type:'integer',minimum:0,maximum:365},nil)},['includeOverdue','upcomingWithinDays'],true),people:obj({ids,includeUnassigned:b},['ids','includeUnassigned'],true),tagIds:ids,keyword:{type:'string',maxLength:512}},['statuses','due','people','tagIds','keyword']);
const calendarFilters=obj({version:choice(4),v4_scope_type:choice('per_board_filter_snapshot'),workspace_ids:arr(s,1,100),project_ids:arr(s,1,100),board_filters:obj({},[],obj({included:b,date_types:arr(choice('start_date','due_date')),filters:filter},['included','date_types','filters']))},['version','v4_scope_type','workspace_ids','project_ids','board_filters']);
const epoch=described(obj({epoch:numeric,captureOffsetMs:numeric,capture_offset_ms:numeric,monotonicStart:numeric,monotonic_start:numeric,durationMs:any(numeric,nil),duration_ms:any(numeric,nil),gapBeforeMs:any(numeric,nil),gap_before_ms:any(numeric,nil)},['epoch'],true),'Provide captureOffsetMs and monotonicStart (or their snake_case aliases). Append epochs without rewriting committed history; duration/gap default to zero.');
const gaps=arr(described(obj({startOffsetMs:numeric,start_offset_ms:numeric,endOffsetMs:numeric,end_offset_ms:numeric,reason:s,terminationReason:s},[],true),'startOffsetMs/endOffsetMs required via camelCase or snake_case; end > start; reason defaults to gap.'),0,4096);
const pointer=described(obj({captureId:s,capture_id:s,clockEpoch:numeric,clock_epoch:numeric,sequence:numeric,canonicalTaskId:s,canonical_task_id:s,surfaceKind:s,surface_kind:s,startedOffsetMs:numeric,started_offset_ms:numeric,endedOffsetMs:numeric,ended_offset_ms:numeric,visible:described({},'Native semantics: only false hides the pointer; omitted/other historical JSON values mean visible.'),terminationReason:ns,termination_reason:s},['sequence'],true),'Required clockEpoch, canonicalTaskId (native task UUID), startedOffsetMs, endedOffsetMs via camelCase or snake_case. captureId defaults to enclosing capture; visible defaults true.');
const captureFields={captureId:s,expectedSourceVersion:version};
const captureVariant=(operation:string,properties:Record<string,Schema>,required:string[]):Schema=>obj({operation:choice(operation),...properties},['operation',...required]);
const audioEntry=described(obj({segmentIndex:numeric,segment_index:numeric,epoch:numeric,bytes:numeric,startOffsetMs:numeric,start_offset_ms:numeric,endOffsetMs:numeric,end_offset_ms:numeric,overlapMs:any(numeric,nil),overlap_ms:any(numeric,nil),gapBeforeMs:any(numeric,nil),gap_before_ms:any(numeric,nil),mime,sha256:s,objectPath:s,object_path:s},['epoch','bytes','sha256'],true),'Copy verified native segment facts: segmentIndex, startOffsetMs, endOffsetMs, objectPath (or snake_case aliases), SHA-256, epoch and bytes. MIME defaults webm; overlap/gap default zero. No fabricated storage paths or digests.');
const target=obj({workspaceId:s,workspaceTitle:s,boardId:ns,boardTitle:s},['workspaceId','workspaceTitle','boardTitle'],true);
const portableTask=obj({sourceId:s,parentSourceId:ns,title:s,detailNotes:arr(json),description:ns,status,assigneeIds:ids,assigneeId:ns,collaboratorIds:ids,tagSourceIds:ids,startDate:ns,endDate:ns,isDurationLocked:b,nodeType:choice('task','group','milestone'),kanbanStageSourceId:ns,order:n,createdAt:any(n,nil),updatedAt:any(n,nil),isArchived:b},['sourceId','parentSourceId','title','status','collaboratorIds','tagSourceIds','isDurationLocked','nodeType','order','isArchived'],true);
const packageSchema=described(obj({format:choice('projet-backup','projed-backup'),schemaVersion:choice(2,3),packageId:s,createdAt:s,source:obj({appVersion:s,backend:choice('supabase','local-test','http'),workspaceId:s,workspaceTitle:ns,boardId:s,boardTitle:s},['appVersion','backend','workspaceId','boardId','boardTitle'],true),scope:obj({type:choice('board')},['type'],true),manifest:obj({entities:obj({tasks:n,dependencies:n,tags:n,trackingReferences:n},['tasks','dependencies','tags'],true),includes:described(ids,'Exact ordered v3 values: '+JSON.stringify(INCLUDED_DOMAINS)+'; v2: '+JSON.stringify(INCLUDED_DOMAINS_V2)),excludes:described(ids,'Exact ordered values: '+JSON.stringify(EXCLUDED_DOMAINS)),canonicalization:choice('json-sort-v1'),checksum:obj({algorithm:choice('SHA-256'),value:s},['algorithm','value'],true)},['entities','includes','excludes','canonicalization','checksum'],true),payload:obj({board:obj({title:s},['title'],true),tasks:arr(portableTask),dependencies:arr(obj({sourceId:s,fromSourceId:s,fromSide:dependency.fromSide,toSourceId:s,toSide:dependency.toSide,offset:n},['sourceId','fromSourceId','fromSide','toSourceId','toSide','offset'],true)),tags:arr(obj({sourceId:s,name:s,color:s,order:n},['sourceId','name','color','order'],true)),trackingReferences:arr(obj({sourceId:s,taskSourceId:s,parentSourceId:ns,order:n,kanbanStageSourceId:ns,revision:n},['sourceId','taskSourceId','parentSourceId','order','revision'],true))},['board','tasks','dependencies','tags'],true)},['format','schemaVersion','packageId','createdAt','source','scope','manifest','payload'],true),'Original exported projet-backup or legacy projed-backup v2/v3 JSON, not the raw backup.read source. Preserve exact includes/excludes, portable IDs, entity counts and canonical payload SHA-256 from the original export; native parser verifies all references and checksum.');
const plan=described(obj({planId:s,executionId:s,packageId:s,createdAt:s,expiresAt:s,mode:choice('copy_to_new_board','replace_current_board'),target,allowed:b,expectedTargetFingerprint:ns,counts:json,warnings:ids,blockers:arr(json),confirmationPhrase:ns},['planId','executionId','packageId','createdAt','expiresAt','mode','target','allowed','expectedTargetFingerprint','counts','warnings'],true),'Pass the complete unmodified backup.plan result with the SAME package before its expiry. Never invent plan IDs, fingerprints or allowed=true.');

/** Native DTO descriptions. Open nested JSON is intentional where the native
 * normalizer retains/ignores historical document fields or accepts aliases. */
export function nativePayloadSchema(name:string,task:Record<string,Schema>):Schema|undefined{
  const taskCreate=obj(task,['id','parentId','title','status','order']);
  const taskUpdate=obj(Object.fromEntries(Object.entries(task).filter(([key])=>key!=='id')));
  const noteSnapshot=obj({detailNotes:task.detailNotes!,description:ns,updatedAt:{type:'integer',minimum:0}},['detailNotes','description']);
  const tracking:Record<string,Schema>={operationId:s,sourcePlacementId:s,expectedRevision:{type:['integer','null'],minimum:1},expectedSubtreeIds:arr(s,1,200),targetBoardId:s,targetParentPlacementId:ns,anchorPlacementId:ns,position:choice('before','after','append'),clientPlatform:choice('web','local-test')};
  if(name.startsWith('tracking.')&&!name.endsWith('.list'))return obj(tracking,['operationId','sourcePlacementId',...(['tracking.move','tracking.stage','tracking.delete'].includes(name)?['expectedSubtreeIds']:[]),...(['tracking.move','tracking.place'].includes(name)?['targetBoardId','targetParentPlacementId']:[])]);
  switch(name){
    case 'tasks.create':return taskCreate;
    case 'tasks.update':return taskUpdate;
    case 'tasks.batch.update':return obj({updates:arr(obj({id:described(s,'從同一看板 tasks.list 取任務 id。'),data:taskUpdate},['id','data'],true),1,200)},['updates'],true);
    case 'tasks.notes.update':return obj({expected:noteSnapshot,next:noteSnapshot},['expected','next']);
    case 'tasks.order.update':return any(
      obj({kind:choice('create'),node:taskCreate,destination:orderDestination(),protectedTaskIds:arr(s,0,10000),reopenParent:b},['kind','node','destination','protectedTaskIds']),
      obj({kind:choice('move'),taskId:s,sourceParentId:ns,destination:orderDestination(),protectedTaskIds:arr(s,0,10000)},['kind','taskId','sourceParentId','destination','protectedTaskIds']));
    case 'tasks.schedule.status':case 'tasks.schedule.update':return obj({operationId:s,updates:arr(obj({id:s,expected:snapshot,data:obj({startDate:ns,endDate:ns,status})},['id','expected','data']),1,100),guards:arr(obj({workspaceId:s,boardId:s,id:s,expected:snapshot},['workspaceId','boardId','id','expected']),1,1)},['operationId','updates']);
    case 'tasks.quick.create':return obj({captureId:described(s,'task_workbench_unplaced_<UUID>, stable across retries.'),title:described(s,'After trimming: 1..500 Unicode code points.'),workspaceHint:ns},['captureId','title','workspaceHint'],true);
    case 'tasks.unplaced.upsert':return described(obj({...task,workspaceId:s,boardId:choice('__task_workbench_unplaced__'),createdAt:n,updatedAt:n},['id','workspaceId','boardId','parentId','title','status','order'],true),'Complete tasks.unplaced.list row; creation uses own workspace hint, boardId __task_workbench_unplaced__, parentId null, stable task id. Existing row requires outer expectedTask CAS.');
    case 'tasks.place':return obj({commandVersion:choice(2),operationId:s,rootTaskId:s,expectedSubtreeIds:arr(s,1,200),source:ownership,destination:obj({ownership,parentId:ns,anchorTaskId:ns,position:choice('before','after','append')},['ownership','parentId','anchorTaskId','position']),clientPlatform:choice('desktop','mobile')},['commandVersion','operationId','rootTaskId','expectedSubtreeIds','source','destination','clientPlatform']);
    case 'tags.create':return obj({id:s,name:s,color:tagColor(),order:n},['id','name','color','order']);
    case 'tags.update':return obj({name:s,color:tagColor(),order:n});
    case 'dependencies.set':return obj({id:s,...dependency},['fromId','fromSide','toId','toSide']);
    case 'dependencies.update':return obj(dependency);
    case 'workspaces.create':case 'boards.create':return obj({title:s});
    case 'workspaces.update':case 'boards.update':return obj({title:s,order:{type:['number','null']}});
    case 'boards.transfer.preview':return obj({targetWorkspaceId:s},['targetWorkspaceId'],true);
    case 'boards.transfer':return obj({targetWorkspaceId:s,expectedBoardTitle:s},['targetWorkspaceId','expectedBoardTitle']);
    case 'permissions.update':return described(obj(Object.fromEntries(COLLABORATION_ROLES.map(role=>[role,arr(choice(...PERMISSION_CAPABILITIES))])),[...COLLABORATION_ROLES]),'Complete permissions.read role matrix, all five roles required. Owner must retain all native capabilities.');
    case 'invites.create':return obj({external:b,email:s,tokenHash:described(s,'SHA-256 hex of a locally generated invite token; raw token is never persisted.'),expiresAt:described(n,'Unix milliseconds in the future, maximum 30 days.'),defaultRole:choice('admin','project_manager','member','viewer')},['email','tokenHash','expiresAt']);
    case 'invites.accept':return obj({token:{type:'string',maxLength:512}},['token'],true);
    case 'session.profile.update':return obj({displayName:s},['displayName'],true);
    case 'records.upsert':return obj({id:s,type:choice('meeting','work_log'),title:s,content:s,status:choice('draft','published','archived'),visibility:choice('private','project','tenant'),participantsText:{type:['string','null']},occurredAt:{type:['number','null']},startedAt:{type:['number','null']},endedAt:{type:['number','null']},recordedBy:ns,metadata:json,taskLinks:links},['type','title','content','status','visibility','taskLinks'],true);
    case 'activity.list':return obj({workspaceId:s,boardId:ns,scope:choice('workspace','board'),startedAt:n,endedAt:n,startBoundary:choice('inclusive','exclusive'),eventTypes:ids},['workspaceId','scope','startedAt','endedAt'],true);
    case 'activity.create':return obj({eventType:choice(...ACTIVITY_TYPES),entityTable:s,entityId:ns,payload:json},['eventType','entityTable','payload'],true);
    case 'audit.create':return obj({action:choice(...AUDIT_ACTIONS),entityTable:s,entityId:ns,beforeData:any(json,nil),afterData:any(json,nil)},['action','entityTable'],true);
    case 'calendar.create':case 'calendar.update':return obj({name:{type:'string',maxLength:160},filters:calendarFilters},['name','filters']);
    case 'backup.plan':return obj({package:packageSchema,mode:choice('copy_to_new_board','replace_current_board'),target},['package','mode','target'],true);
    case 'backup.import':return obj({package:packageSchema,plan,newBoardTitle:ns},['package','plan'],true);
    case 'preferences.layout.update':return obj({workspaceSidebarWidth:{type:'number',minimum:154,maximum:520},taskWorkbenchWidth:{type:'number',minimum:182,maximum:560},taskWorkbenchUnplacedRatio:{type:'number',minimum:0.18,maximum:0.82},goalTaskWidthDesktop:{type:'number',minimum:112,maximum:640},goalTaskWidthMobile:{type:'number',minimum:112,maximum:640},goalCollapsedColumns:arr({type:'string',maxLength:64},0,32)});
    case 'preferences.filters.update':return obj({expectedVersion:choice(4,5,6,null),expectedUpdatedAt:s,filters:described(json,'Original task filter JSON (up to 64 KiB), as returned by preferences.filters.read. Preserve native versioned field shape.')},['expectedVersion','filters']);
    case 'meeting.audio.verify':return obj({operation:choice('verify-segment'),...captureFields,segmentIndex:{type:'integer',minimum:0,maximum:4095}},['captureId','expectedSourceVersion','segmentIndex']);
    case 'meeting.audio.reserve':return obj({operation:s,...captureFields,segmentIndex:numeric,epoch:numeric,bytes:numeric,startOffsetMs:numeric,start_offset_ms:numeric,endOffsetMs:numeric,end_offset_ms:numeric,overlapMs:numeric,overlap_ms:numeric,gapBeforeMs:numeric,gap_before_ms:numeric,mime,reservationKey:s},['captureId','expectedSourceVersion','segmentIndex']);
    case 'meeting.audio.complete_upload':return obj({operation:choice('complete-upload'),...captureFields,audioManifestHash:{type:'string',maxLength:256},pointerManifestHash:{type:'string',maxLength:256},sourceCompleteness:choice('complete','partial','missing'),audioManifest:any(arr(audioEntry,0,4096),nil)},['operation','captureId','expectedSourceVersion','audioManifestHash','pointerManifestHash','sourceCompleteness']);
    case 'meeting.capture':return any(
      captureVariant('begin',{tenantId:s,projectId:s,recordId:s,idempotencyKey:s},['tenantId','projectId','recordId','idempotencyKey']),
      captureVariant('status',{captureId:s},['captureId']),
      ...['progress','resume'].map(op=>captureVariant(op,{...captureFields,epochManifest:arr(epoch,0,128),...(op==='progress'?{lastProgressAt:{}}:{})},['captureId','expectedSourceVersion'])),
      captureVariant('pause',captureFields,['captureId','expectedSourceVersion']),
      captureVariant('stop',{...captureFields,stoppedAt:{},pointerLoss:b,epochManifest:arr(epoch,0,128),finalPointerSequence:any(numeric,nil),gaps,reason:s},['captureId','expectedSourceVersion']),
      captureVariant('append-pointer',{...captureFields,batchKey:s,digest:s,intervals:arr(pointer,0,500)},['captureId','expectedSourceVersion','batchKey','digest','intervals']),
      captureVariant('cancel',{...captureFields,reason:s},['captureId','expectedSourceVersion']),
      captureVariant('revise-source',{...captureFields,requestKey:s},['captureId','expectedSourceVersion','requestKey']));
    case 'meeting.review.read':return obj({operation:choice('review'),...captureFields},['captureId']);
    case 'meeting.review':return any(
      captureVariant('review',captureFields,['captureId']),
      captureVariant('decide-match',{...captureFields,resolutionId:s,expectedResolutionRevision:{type:'integer',minimum:0},operations:arr(any(obj({action:choice('clear-all')},['action']),obj({action:choice('accept','reject','add','replace'),taskId:s},['action','taskId'])),1,100)},['captureId','expectedSourceVersion','resolutionId','expectedResolutionRevision','operations']),
      captureVariant('save-projection',{...captureFields,recordId:s,expectedRecordUpdatedAt:s,expectedReviewRevision:{type:'integer',minimum:0},requestKey:s,userDraft:obj({title:s,content:s,status:choice('draft','published','archived'),metadata:json},['title','content','status','metadata'],true),taskLinks:arr(described(obj({nodeId:s,itemId:s,role:linkRole},[],false),'nodeId or legacy itemId required; both must agree; role defaults related.'),0,500),tenantId:s,projectId:s},['captureId','expectedSourceVersion','recordId','expectedRecordUpdatedAt','expectedReviewRevision','requestKey','userDraft','taskLinks']));
    default:return undefined;
  }
}
function orderDestination():Schema{return any(obj({parentId:ns,position:choice('append')},['parentId','position']),obj({parentId:ns,position:choice('before','after','swap'),anchorId:s},['parentId','position','anchorId']));}
function tagColor():Schema{return choice('green','yellow','orange','red','purple','blue','sky','lime','pink','black','gray');}

export function operationGuidance(name:string):string{
  const common='原生逐資源判權；身分只取目前 session。命令沿外層 operationId，結果不明先 operations/readback，不能換 ID 重送。';
  const guide:Record<string,string>={
    'meeting.synthesis.prepare':'原生草稿snapshot準備：已保存草稿可records.read取recordId做版本綁定；未保存使用者草稿可省recordId，draftMetadata帶原人類metadata，不造server資料，source沿meeting-synthesis-v2；tasks.list/activity.list提供本人事實。回normalized/prompt/snapshot。本人模型只整理草稿、不改任務、不補未說過的事。',
    'meeting.synthesis.validate':'品質失敗回validated=false與violations，修正本人模型輸出後再驗；先prepare，保留source/可選recordId/snapshot，providerText為本人模型JSON {content,warnings}、runId穩定。重新查scope/record/tasks，沿原純品質validator回原DTO(provider=tool-owned)；共用原UI human-draft merge/protected-block/quick-note/trace投影為projectedDraft；本人檢查後只records.upsert(projectedDraft)保存，勿存raw content。不自動改task；validate/save不原子化。',
    'rag.sources.prepare':'workspaceId必填，boardId可選。完整本人可見且原rag_enabled之知識集合：只使用latest version.content_hash等於document目前content_hash的current pin；未完成版本不冒稱current。version原文即時分段、不需embedding/chunks。讀完所有cursor/offset直到completeness complete；同sourceId拼接完整JSON。保留snapshot/id/sourceHash/reference（原doc/version/source與正常read操作；無版本深連結者deepLink=null，不猜URL）。tool-owned selection無向量分數；一般documents/attachments可見資料不受此知識集合選擇限制。',
    'rag.answer.validate':'先讀全部sources pages/parts，提交原snapshot/query/answer與citations[{id,sourceHash}]。重新核引用來源目前RLS與版本（無關來源變更不拒絕），漂移409；回sourcesValidated及tool-owned selection，只核來源不保證答案每個事實。manifest不可當引用；分頁全snapshot一致，答案只核引用source版本。不寫入；需保存時使用records.upsert原operationId/readback。',
    'documents.versions.list':'先 documents.list，id 使用 document UUID；回傳 version ID/contentDelivery/contentBytes，較大本文用 attachments.document.read 分段讀取。',
    'documents.chunks.list':'先 documents.list，id 使用 document UUID（不是 version ID）；回傳完整可見 chunks 與 documentVersionId。',
    'attachments.document.read':'resourceId=document UUID、attachmentId=documents.versions.list 的 version UUID；action=preview/download，內容皆沿原文件權限。offset 為 byte offset，maxBytes最多3MiB；依 nextOffset 讀至完整並自行合併 bytes 後解 UTF-8。',
    'attachments.audio.read':'resourceId=原 meeting record ID、attachmentId=meeting.review.read 的音訊 segment UUID；action=preview/download，依原 protected playback 判權。offset/maxBytes 與 nextOffset 為 byte 分段讀回。',
    'records.upsert':'先 records.read/list 取得原始完整內容；meeting 必須有 occurredAt，work_log 必須有 startedAt/endedAt（Unix milliseconds，開始<=結束）。taskLinks 用 tasks.list 原 nodeId；metadata 沿原 JSON。',
    'records.by_task.list':'先 tasks.list 或 tracking.tasks.canonical.read 取得 taskId；完整關聯紀錄含 taskLinks，includeArchived=true 才包含封存。沿原 listRecordsByTask 的 record RLS；不能以 records.list 的未封存子集合取代。',
    'tracking.tasks.canonical.read':'workspaceId 與 taskIds（最多200筆，原生 legacy ID 或 storage UUID）必填；空陣列合法。沿原 authorizeTaskTrackingDerivedRead/RLS 取 requested canonical tasks 及可見祖先，並非一般 tasks.list 權限；先 tracking.list/staged.list 取得相關 IDs，受限 ID 不回傳。',
    'backup.fingerprint.read':'沿原 backup.readBoardFingerprint，workspaceId/boardId 必填；回目前原生完整來源的穩定 SHA-256。唯讀、不產生 plan/intent、不執行匯入。',
    'activity.create':'原生明示活動紀錄。外層 workspaceId 必填、boardId 可省略；body 的 actor/時間不採信。board 用 write_activity；workspace 沿原 read_activity workspace guard。只能用 enum 中原生 eventType；同外層 operationId replay 不重複紀錄。',
    'audit.create':'原生明示稽核紀錄。外層 workspaceId 必填、boardId 可省略，actor/時間由原 native session 決定；workspace/board 均沿原 write_audit。beforeData/afterData 可 null；同外層 operationId replay 不重複紀錄。',
    'tasks.notes.update':'先 tasks.list 取得 detailNotes/description/updatedAt 作 expected，next 為完整下一快照；衝突重新讀取，不覆寫他人筆記。richContent 沿原 task-note.lexical-v1/editorState.root 文件。',
    'tasks.order.update':'先 tasks.list 取得 parentId、排序與 anchor。kind=create 使用完整 task-create node；kind=move 帶當前 sourceParentId。protectedTaskIds 為仍待確認的重疊任務，無則 []。',
    'tasks.schedule.update':'先 tasks.list/dependencies.list 取得現況；每筆 expected 完整五欄快照，data 只能改日期/狀態。最多100筆、60KiB；guards 如使用必須恰一筆。內層 operationId 同次重試保持不變。',
    'tasks.schedule.status':'唯讀原生排程結果：帶原 workspaceId/boardId 與完整原始 schedule value（原內層 operationId、updates/expected/data、guards），回 applied|not-applied 與目前 canonical nodes。可讀本人由正常 API 提交的原生回執，不建立 AI command intent，也不重送排程。仍需目前 edit_task；同 ID 不同內容409。查詢無外層 command operationId；不以 AI 通用 readback 取代此查詢。',
    'tasks.place':'先 tasks.list/tasks.unplaced.list 取得整棵子樹，expectedSubtreeIds 以 rootTaskId 起首按原父子排序；只跨 board 與 account_unplaced 邊界，append 的 anchorTaskId=null；同次內層 operationId 不變。',
    'tasks.unplaced.upsert':'先 tasks.unplaced.list；更新沿完整 expectedTask CAS，新增才用 null。未同步的裝置草稿先由正常入口同步，服務端無未同步副本。',
    'boards.transfer':'先 boards.transfer.preview 取得阻擋/計數，blocked=false 才沿同一 targetWorkspaceId 與目前 board title 提交 expectedBoardTitle；禁止自行略過原因。',
    'boards.transfer.preview':'先 workspaces.list/boards.list 選來源與目標；value.targetWorkspaceId。回傳 blocked/reasons/counts，不執行搬移。',
    'backup.read':'回傳完整 BoardBackupSource（含封存、筆記、依賴、標籤、追蹤位置），不是可直接匯入的 projet-backup package。匯入使用正常 UI 匯出的完整原始 v2/v3 JSON。',
    'backup.plan':'先提供正常匯出的原始 package 與目標。回傳完整 plan、allowed、blockers、expiresAt、expectedTargetFingerprint；不執行寫入。replace 需明確指定 target.boardId。',
    'backup.import':'先 backup.plan；保留 package 與完整 plan 原值，allowed=true 且未過期才能提交。變更目標/內容/現況需重新規劃。原生驗證完整指紋及原子回復。',
    'preferences.filters.update':'先 preferences.filters.read；無設定用 expectedVersion=null，新舊版本4/5/6依讀回值；expectedUpdatedAt 使用讀回原始 UTC timestamp作CAS。',
    'permissions.update':'先 permissions.read/current.read。value 為完整五角色 capability arrays，owner 全能力固定；沿原管理權限。',
    'calendar.create':'先 calendar.references.list 取得原生 workspace/project/person/tag IDs；filters 為 version4 per_board_filter_snapshot，以所選 board ID 為 board_filters key。所有人/未分派/他人篩選沿原看板管理判權。',
    'calendar.update':'先 calendar.list/calendar.references.list；完整 name 與 version4 filters 替換，並沿原範圍/他人篩選判權。',
    'meeting.capture':'operation 分支：records.read 的 draft meeting 才能 begin；之後先 status 取 captureId/sourceVersion/狀態。epoch/pointer/gaps 僅提交真實錄製資料，不能回寫已提交歷史。此操作不啟動付費模型。',
    'meeting.audio.reserve':'先 meeting.capture status 取得版本。保留 reservationKey；每段<=10MiB、index0..4095。回傳 segmentId/objectPath/原生上傳資訊，再 attachments.audio.upload，然後 meeting.audio.verify。',
    'attachments.audio.upload':'使用 reserve 回傳的 segmentId 與相同 capture/version/index；content 為原始音訊標準 base64（解碼<=10MiB），mime 沿原檔。未知先 readback，不重複 PUT。',
    'meeting.audio.verify':'先 reserve/upload；用相同 captureId/current sourceVersion/segmentIndex 驗原物件，讀回 verified bytes/SHA-256/objectPath，供 complete_upload 使用；不可捏造 storage metadata。',
    'meeting.audio.complete_upload':'先 stop 並 verify 各音訊段；audioManifest 沿 verified 原值，audioManifestHash/pointerManifestHash 沿實際錄製 manifest。原native complete會預約公司額度與建立paid provider queue，本人模型job lane尚無，因此新的AI complete在付費SQL前明確拒絕not_onboarded/409、retryable=false（目前沒有tool-owned job lane，未執行寫入），不更改輸入。partial/missing可空或稀疏，只沿native stopped／source_frozen_at=null分支，保原qualification/null503與權限。原已存在operationId先readback，不重送或換ID。',
    'meeting.review.read':'先 capture status，讀取目前 review/sourceVersion、resolution revision、record timestamp、已驗音訊/轉錄與任務關聯 facts。',
    'meeting.review':'先 meeting.review.read 與 records.read。decide-match 用 resolutionId/expectedResolutionRevision；save-projection 用 expectedReviewRevision 與原始微秒 UTC expectedRecordUpdatedAt，不自行補造或四捨五入。',
    'invites.create':'先 invites.list/board_members.list；external 沿原 typed outbox；只可用有效身分原權限，不以 email 當 Principal。保留同 operationId；外部 ACK loss 由 immutable owner receipt readback 對帳，unknown 絕不代表未寄送。',
    'invites.accept':'原始 invite token（16..512字元），需本人正常 Google/qualification 映射；不能以 email 或顯示名稱替代。',
  };
  if(name.startsWith('tracking.')&&!name.endsWith('.list'))return `先 tracking.list/tracking.staged.list/tasks.list 取得 sourcePlacementId（primary:<taskId> 或 tracking reference ID）、revision 與子樹。move/stage/delete 需完整 expectedSubtreeIds；move/place 需 targetBoardId/targetParentPlacementId；before/after 需 anchorPlacementId。內層 operationId UUID保持不變。${common}`;
  return `${guide[name]??`ProJet 原生 ${name}；先用對應 list/read 取得原始 IDs 與完整欄位。`}${common}`;
}
