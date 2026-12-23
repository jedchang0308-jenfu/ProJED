import type {IncomingMessage} from 'node:http';
import {createHash} from 'node:crypto';
import {runActorTransaction, type ActorQueryPort} from './actorTransaction.js';
import type {RuntimeConfig} from './config.js';
import type {RuntimeDatabase} from './db.js';
import {asKernelError} from './errors.js';
import {AiSessions, parseAiProof} from './aiSessions.js';
import {AI_CONTRACT, AiError, digest, object, paginate, text, uuid} from './aiContract.js';
import {businessHandler, commands, queries, sourceFor} from './aiBusiness.js';
import {resolveBoard, resolveWorkspace} from './domainRead.js';
import {inputSchema,validateInput,operationGuidance,inferenceOutputSchema} from './aiSchemas.js';
import {readTaskFilter} from './preferencesHttp.js';
import {MeetingAudioService} from './meetingAudio.js';
import type {MeetingAudioStorage} from './meetingAudioStorage.js';
import {authorizePlacementReplay,normalizePlacementCommand} from './taskWorkbench.js';
import {authorizeTrackingReplay} from './taskTracking.js';
import {DomainReadRepository} from './domainRead.js';
import {RecordActivityRepository} from './recordActivity.js';
import {AiAudioCommands,audioCommands} from './aiAudio.js';
import {journalInvitation,reconcileInvitation,type AiInvitationServices} from './aiInvitations.js';
import type {MeetingUploadRepository} from './meetingUpload.js';
import {executeAiMeetingUpload} from './aiMeetingUpload.js';
import {CollaborationWriteRepository} from './collaborationWrite.js';
import type {ExternalInvitationPublisher} from './externalBoardInvites.js';

export interface AiHttpOptions {
  environment: string; origin: string; sessions: AiSessions;
  verifyWorkload(request: IncomingMessage, rawBody: string): Promise<void>;
  exchange(handoffCode: string): Promise<unknown>;
}
const capabilityFor = (name: string) => ({
  'tasks.create':'create_task','tasks.delete':'delete_task','tasks.place':'move_task',
  'boards.delete':'edit_board_settings','boards.update':'edit_board_settings',
  'tracking.create':'manage_task_reference','tracking.move':'manage_task_reference',
  'tracking.stage':'manage_task_reference','tracking.place':'manage_task_reference',
  'tracking.delete':'manage_task_reference','tracking.restore':'manage_task_reference',
  'dependencies.delete':'delete_dependency','dependencies.set':'create_dependency',
  'dependencies.update':'create_dependency','invites.create':'manage_board_members','invites.revoke':'manage_board_members',
  'boards.transfer':'move_board_between_workspaces',
  'permissions.update':'configure_permissions','board_members.upsert':'manage_board_members','board_members.delete':'manage_board_members',
  'records.upsert':'write_activity','records.archive':'write_activity',
  'activity.create':'write_activity','audit.create':'write_audit',
  'meeting.capture':'write_activity','meeting.review':'write_activity',
  'meeting.audio.reserve':'write_activity','meeting.audio.complete_upload':'write_activity',
} as Record<string,string>)[name] ?? 'edit_task';

async function authorizeReplay(port: ActorQueryPort, name: string, input: Record<string,unknown>,receiptResult?:unknown) {
  if((await port.query('SELECT projed_core.actor_is_application_admin_v1() AS allowed')).rows[0]?.allowed===true)return;
  if(name.startsWith('calendar.')||name.startsWith('session.profile.')||name==='preferences.layout.update')return;
  if(name.startsWith('preferences.filters.')){await readTaskFilter(port,text(input.boardId));return;}
  // Empty destructive receipts disclose only this Principal's already submitted
  // operation status. The deleted resource need not exist to confirm commit.
  if(name!=='board_members.delete'&&receiptResult&&object(receiptResult).data===null&&(/\.delete$/.test(name)||name==='records.archive'))return;
  if(name==='tasks.place'){await authorizePlacementReplay(port,normalizePlacementCommand(input.value));return;}
  if(name.startsWith('tracking.')){
    const kind=name==='tracking.delete'?'remove':name==='tracking.place'?'place-staged':name.split('.')[1]!;
    await authorizeTrackingReplay(port,text(input.workspaceId),input.value,kind);return;
  }
  if(name==='invites.accept'){
    const data=object(object(receiptResult).data);await resolveBoard(port,text(data.workspaceId),text(data.boardId));return;
  }
  if(name==='backup.import'){
    const plan=object(object(input.value).plan),target=object(plan.target);
    const workspace=await resolveWorkspace(port,text(target.workspaceId));
    if(plan.mode==='copy_to_new_board'){
      const allowed=await port.query("SELECT projed_core.actor_has_workspace_capability_v1($1::uuid,'create_board') AS allowed",[workspace.id]);
      if(!allowed.rows[0]?.allowed)throw new AiError('forbidden',403);
    }else{
      const board=await resolveBoard(port,text(target.workspaceId),text(target.boardId));
      const caps=['read_board','create_task','edit_task','delete_task','manage_task_reference','create_dependency','delete_dependency'];
      const allowed=await port.query('SELECT bool_and(projed_core.actor_has_board_capability_v1($1::uuid,$2::uuid,cap)) AS allowed FROM unnest($3::text[]) cap',[board.tenantId,board.id,caps]);
      if(!allowed.rows[0]?.allowed)throw new AiError('forbidden',403);
    }return;
  }
  if(name.startsWith('meeting.')){
    const value=object(input.value);
    const captures=await port.query<{tenant_id:string;project_id:string}>('SELECT tenant_id::text,project_id::text FROM projed_core.meeting_capture_sessions WHERE id::text=$1',[value.captureId??'']);
    const row=captures.rows[0];
    if(!row&&value.operation!=='begin')throw new AiError('not_found',404);
    const board=await resolveBoard(port,text(row?.tenant_id??value.tenantId),text(row?.project_id??value.projectId));
    const allowed=await port.query('SELECT projed_core.actor_has_board_capability_v1($1::uuid,$2::uuid,$3) AS allowed',[board.tenantId,board.id,value.operation==='review'?'read_activity':'write_activity']);
    if(!allowed.rows[0]?.allowed)throw new AiError('forbidden',403);return;
  }
  if(name==='workspaces.create'){const data=object(object(receiptResult).data);await resolveWorkspace(port,text(data.id));return;}
  if (name.startsWith('tasks.unplaced.')) return;
  if (name.startsWith('tasks.quick.')) return; // Native receipts are scoped to current_actor_user_id_v1().
  if (input.workspaceId === undefined) throw new AiError('forbidden',403);
  if (input.boardId !== undefined) {
    const board = await resolveBoard(port,text(input.workspaceId),text(input.boardId));
    if(name==='boards.transfer'){
      const target=await resolveWorkspace(port,text(object(input.value).targetWorkspaceId));
      await port.authorizeBoardTransfer(board.tenantId,board.id,target.id);return;
    }
    const cap = capabilityFor(name);
    const sql = cap==='configure_permissions'
      ? 'SELECT projed_core.actor_can_configure_role_permissions_v1($1::uuid,$2::uuid) AS allowed'
      : 'SELECT projed_core.actor_has_board_capability_v1($1::uuid,$2::uuid,$3) AS allowed';
    const result = await port.query(sql,cap==='configure_permissions' ? [board.tenantId,board.id] : [board.tenantId,board.id,cap]);
    if (result.rows[0]?.allowed !== true) throw new AiError('forbidden',403);
    const value=input.value&&typeof input.value==='object'?object(input.value):{};
    if(name.startsWith('tasks.')&&['assigneeId','assigneeIds','collaboratorIds'].some(key=>Object.hasOwn(value,key)&&(name!=='tasks.create'||(Array.isArray(value[key])?value[key].length>0:Boolean(value[key]))))){
      const assigned=await port.query("SELECT projed_core.actor_has_board_capability_v1($1::uuid,$2::uuid,'assign_task') AS allowed",[board.tenantId,board.id]);
      if(!assigned.rows[0]?.allowed)throw new AiError('forbidden',403);
    }
    if(name==='tasks.create'||name==='tasks.update'||name==='tasks.notes.update'||name==='tasks.tags.set'){
      const taskId=name==='tasks.create'?text(object(input.value).id):text(input.id);
      if((await new DomainReadRepository().listTasks(port,text(input.workspaceId),text(input.boardId),[taskId])).length!==1)throw new AiError('not_found',404);
    }
    if(name==='records.upsert'){
      const data=object(object(receiptResult).data);await new RecordActivityRepository().getRecord(port,text(input.workspaceId),text(input.boardId),text(data.id));
    }
  } else {
    const workspace = await resolveWorkspace(port,text(input.workspaceId));
    const cap = name==='activity.create'?'read_activity':name==='audit.create'?'write_audit':name.startsWith('tags.') ? 'write_tags' : name==='boards.create' ? 'create_board'
      : name==='workspaces.delete' ? 'delete_workspace' : 'manage_workspace_settings';
    const result = await port.query(cap==='write_tags'
      ? 'SELECT projed_core.actor_can_write_tags_v1($1::uuid) AS allowed'
      : 'SELECT projed_core.actor_has_workspace_capability_v1($1::uuid,$2) AS allowed',cap==='write_tags' ? [workspace.id] : [workspace.id,cap]);
    if (result.rows[0]?.allowed !== true) throw new AiError('forbidden',403);
  }
}

export const pendingCoverage = [
  {name:'meeting.audio.complete_upload.complete',status:'pending',reason:'Native complete upload reserves company budget and enqueues a paid provider run; no tool-owned job lane. New AI complete requests are refused; partial/missing retain native non-complete behavior and original qualification.'},
  {name:'meeting.provider_analysis',status:'pending',reason:'Native company-provider route retained; meeting.synthesis.prepare/validate provides tool-owned draft inference. External ASR/job publication remains separate.'},
  {name:'rag.provider_generation',status:'pending',reason:'Native vector ranking retained as pending; rag.sources.prepare/answer.validate supports tool-owned source selection/citation without vector score parity.'},
];
const descriptorVersion='projed.ai.2026-12-07.v7';
const operationKind=(name:string)=>Object.hasOwn(commands,name)||audioCommands.includes(name) ? 'command' : name.startsWith('attachments.')?'attachment':'query';
const projectedNames=(visible:Set<string>,audioAvailable:boolean)=>
  [...Object.keys(queries),...Object.keys(commands),...(audioAvailable?['attachments.audio.read',...audioCommands]:[])].filter(name => name==='attachments.audio.read'||audioCommands.includes(name)||visible.has(name));

export function describeAiOperations(visible: Set<string>,audioAvailable=false) {
  const operations = projectedNames(visible,audioAvailable).map(name => ({
    name,kind:operationKind(name),resourceType:name.startsWith('tasks.')?'task':name.split('.')[0],
    description:name==='tasks.open.mine' ? '本人負責且未完成的任務；含共同負責、舊版負責人、封存及未放置任務，排除僅協作。依原狀態保留封存及逾期語意。' : operationGuidance(name),
    inputSchema:inputSchema(name,Object.hasOwn(commands,name)),
    outputSchema:inferenceOutputSchema(name)??{type:['array','object','string','number','boolean','null']},
  }));
  return {contractVersion:AI_CONTRACT,appKey:'projed',descriptorVersion,checkedInvoke:true,
    resources:[...new Set(operations.map(op=>op.resourceType))].map(resourceType=>({resourceType,title:resourceType,
      description:'原生可見完整欄位、關聯與業務狀態，日期沿 ProJet Asia/Taipei；會議回執 TwdMicros 為 TWD 百萬分之一元的十進位字串。',
      fields:{id:{type:'string'},updatedAt:{type:'integer',description:'Unix milliseconds'},status:{type:'string'}},relations:[]})),
    moneyUnits:{TwdMicros:{currency:'TWD',unit:'0.000001 TWD',encoding:'decimal string'}},
    operations,coverage:{data:[...Object.keys(queries).map(name=>({name,status:'available'})),
      {name:'attachments.audio',status:'available',runtime:audioAvailable?'configured':'not_configured',reason:'Native protected storage service; unconfigured runtimes return source_unavailable'}],
      operations:[...Object.keys(commands).map(name=>({name,status:name==='meeting.audio.complete_upload'?'partial':'available',...(name==='meeting.audio.complete_upload'?{variants:{partial:'original native default/qualified branch; explicit null refuses; stopped/unfrozen, no paid queue',missing:'original native default/qualified branch; explicit null refuses; stopped/unfrozen, no paid queue',complete:'pending: tool-owned job lane unavailable; new execution refused'}}:{})})),...audioCommands.map(name=>({name,status:audioAvailable?'available':'source_unavailable'})),
        {name:'invites.external_publication',status:'available',reason:'Durable native invitation/outbox and original publisher ACK; unknown delivery requires owner receipt readback'},...pendingCoverage]}};
}

function admissionTiming(requestId:string) {
  type Phase='input'|'workload'|'contract'|'prepare'|'exchange'|'establish';
  let phase:Phase='input';
  let start=performance.now();
  const elapsedMs:Partial<Record<Phase,number>>={};
  function mark(next:Phase) {
    const now=performance.now();
    elapsedMs[phase]=Math.round(now-start);
    phase=next;
    start=now;
  }
  return {mark,finish(status:number,code:string) {
    mark(phase);
    const outcome=['ok','unauthenticated','invalid_request','contract_mismatch','forbidden','source_unavailable','authorization_pending'].includes(code)?code:'other';
    // A diagnostic sink must never change the outcome of an established session.
    try { console.info(JSON.stringify({event:'projed_ai_admission',requestId,phase,status,outcome,elapsedMs})); } catch {}
  }};
}

export function createAiHttpDispatcher(config: RuntimeConfig,database: RuntimeDatabase,options?: AiHttpOptions,audioStorage?:MeetingAudioStorage,
 services:AiInvitationServices&{uploads?:MeetingUploadRepository|null}={}) {
  const audio=audioStorage?new MeetingAudioService(database,config,audioStorage):undefined;
  const audioEffects=audio?new AiAudioCommands(config,database,audio):undefined;
  return async (request: IncomingMessage, requestId: string) => {
    if (!request.url?.startsWith('/api/ai/')) return {matched:false};
    let timing:ReturnType<typeof admissionTiming>|undefined;
    let operationId: string | undefined;
    try {
      if (!options) throw new AiError('not_onboarded',503);
      const incomingId=uuid(request.headers['x-request-id']);
      if(request.url==='/api/ai/v1/sessions') timing=admissionTiming(incomingId);
      if (request.url.includes('?') || request.url.includes('#')) throw new AiError('invalid_request');
      const allowedPaths = ['/api/ai/v1/sessions','/api/ai/v1/describe','/api/ai/v1/invoke','/api/ai/v1/invoke-checked','/api/ai/v1/operations/readback','/api/ai/v1/connections/revoke'];
      if (!allowedPaths.includes(request.url)) throw new AiError('not_found',404);
      const isDescribe = request.url==='/api/ai/v1/describe';
      if (request.method !== (isDescribe ? 'GET' : 'POST')) throw new AiError('invalid_request');
      // Preserve exact bytes for the shared detached workload proof.
      const chunks: Buffer[] = []; let size=0;
      if (!isDescribe) {
        for await (const chunk of request) {size+=Buffer.byteLength(chunk); if(size>15*1024*1024) throw new AiError('limit_exceeded',413); chunks.push(Buffer.from(chunk));}
      }
      const raw=Buffer.concat(chunks).toString('utf8');
      timing?.mark('workload');
      await options.verifyWorkload(request,raw);
      timing?.mark('contract');
      let body: Record<string,unknown> = {};
      if (!isDescribe) {
        try {body=object(JSON.parse(raw));} catch {throw new AiError('invalid_request');}
        if (body.contractVersion!==AI_CONTRACT) throw new AiError('contract_mismatch',409);
        if (body.requestId!==request.headers['x-request-id']) throw new AiError('invalid_request');
      }
      if (request.url==='/api/ai/v1/sessions') {
        timing?.mark('prepare');
        const admission=await options.sessions.prepareAdmission();
        timing?.mark('exchange');
        const proof = parseAiProof(await options.exchange(text(body.handoffCode)),options.environment);
        timing?.mark('establish');
        const session=await options.sessions.establish(proof,admission);
        timing?.finish(200,'ok');
        return {matched:true,status:200,body:session};
      }
      if (request.url==='/api/ai/v1/connections/revoke') {
        const connectionId = uuid(body.connectionId); const generation=body.connectionGeneration;
        if (!Number.isSafeInteger(generation) || Number(generation)<1) throw new AiError('invalid_request');
        return {matched:true,status:200,body:await options.sessions.revoke(connectionId,Number(generation))};
      }
      const actor = await options.sessions.resolve(request.headers['x-jenfu-ai-session']);
      const transact = <T>(callback: (port: ActorQueryPort)=>Promise<T>,readOnly=true) => runActorTransaction(database,config,actor,callback,{readOnly});
      if (isDescribe || request.url==='/api/ai/v1/invoke-checked') {
        const visibleForActor = await transact(async port => {
          const rows=await port.query("SELECT current_setting('projed.session_permissions')::jsonb AS permissions");
          const permissions=object(rows.rows[0]?.permissions);
          const all=Boolean(permissions.applicationAdministration);
          const caps=new Set(Object.values(object(permissions.boards)).flatMap(scope=>object(scope).capabilities as string[]));
          const workspaceCaps=new Set(Object.values(object(permissions.workspaces)).flatMap(scope=>object(scope).capabilities as string[]));
          const visible=new Set(Object.keys(queries));
          for(const name of Object.keys(commands)) {
            const own=name==='workspaces.create'||name==='invites.accept'||name.startsWith('tasks.unplaced.')||name.startsWith('tasks.quick.')
              ||name.startsWith('calendar.')||name.startsWith('session.profile.')||name==='preferences.layout.update';
            const workspaceCapability=name==='boards.create'?'create_board':name==='workspaces.delete'?'delete_workspace'
              :name==='workspaces.update'?'manage_workspace_settings':name.startsWith('tags.')?'write_tags':null;
            if(all||own||(workspaceCapability?workspaceCaps.has(workspaceCapability):caps.has(capabilityFor(name)))
              ||['activity.create','audit.create'].includes(name)&&workspaceCaps.has(name==='activity.create'?'read_activity':'write_audit')
              ||name==='backup.import'&&workspaceCaps.has('create_board'))visible.add(name);
          }
          return visible;
        });
        if(isDescribe)return {matched:true,status:200,body:describeAiOperations(visibleForActor,Boolean(audio))};
        // Check before any receipt, upload or invitation effect. The native
        // handler still rechecks the actor and the specific target.
        const name=text(body.operation);
        if(!projectedNames(visibleForActor,Boolean(audio)).includes(name)){
          if(!Object.hasOwn(commands,name)&&!Object.hasOwn(queries,name)&&!audioCommands.includes(name)&&name!=='attachments.audio.read')
            throw new AiError('not_onboarded',404);
          throw new AiError('forbidden',403);
        }
        if(body.expectedDescriptorVersion!==descriptorVersion||body.expectedKind!==operationKind(name)){
          throw new AiError('descriptor_changed',409);
        }
      }
      if (request.url==='/api/ai/v1/operations/readback') {
        operationId=uuid(body.operationId);
        const audioResult=await audioEffects?.readback(operationId,()=>options.sessions.resolve(request.headers['x-jenfu-ai-session']));
        if(audioResult){await transact(async()=>undefined);return {matched:true,status:200,body:{contractVersion:AI_CONTRACT,appKey:'projed',operationId,...audioResult}};}
        const result=await transact(async port=>{
          const rows=await port.query('SELECT operation,input,result FROM projed_core.ai_operations WHERE principal_id=$1 AND operation_id=$2',[actor.principalId,operationId]);
          if(!rows.rows[0]){
            const prepared=(await port.query<{result:unknown}>("SELECT result FROM projed_core.ai_effect_receipts WHERE operation_id=$1 AND effect='invitation' AND operation='invites.accept'",[operationId])).rows[0];
            if(!prepared)return {state:'not_found'};
            const receipt=object(prepared.result);
            await new CollaborationWriteRepository().externalInvitationForRecordedRecipient(port,text(receipt.invitationId),actor);
            return {state:'pending',result:{contractVersion:AI_CONTRACT,appKey:'projed',requestId:receipt.requestId,operationId,data:null,acceptance:'not_committed'}};
          }
          await authorizeReplay(port,rows.rows[0].operation,object(rows.rows[0].input),rows.rows[0].result);
          return {state:'committed',result:rows.rows[0].result};
        },false);
        if('result' in result){
          result.result=await reconcileInvitation(operationId,result.result,services,callback=>transact(callback,false));
          result.result=await reconcileInvitation(operationId,result.result,services,callback=>transact(callback,false),'invitation-bind');
        }
        return {matched:true,status:200,body:{contractVersion:AI_CONTRACT,appKey:'projed',operationId,...result}};
      }
      const name=text(body.operation); const input=object(body.input);
      if(audioCommands.includes(name)){
        operationId=uuid(body.operationId);validateInput(input,inputSchema(name,true));
        if(!audioEffects)throw new AiError('source_unavailable',503);
        const result=await audioEffects.execute(name,input,operationId,requestId,()=>options.sessions.resolve(request.headers['x-jenfu-ai-session']));
        await transact(async()=>undefined);return {matched:true,status:200,body:result};
      }
      if(name==='attachments.audio.read'){
        validateInput(input,inputSchema(name,false));if(!audio)throw new AiError('source_unavailable',503);
        const result=await audio.playback(()=>options.sessions.resolve(request.headers['x-jenfu-ai-session']),uuid(input.attachmentId),text(input.resourceId),AbortSignal.timeout(8000));
        const offset=Number(input.offset??0),maxBytes=Number(input.maxBytes??3145728);
        if(offset>result.bytes.byteLength)throw new AiError('invalid_request');
        const end=Math.min(offset+maxBytes,result.bytes.byteLength);
        await transact(async()=>undefined);
        return{matched:true,status:200,body:{contractVersion:AI_CONTRACT,appKey:'projed',requestId,
          data:{mimeType:result.mime,encoding:'base64',content:Buffer.from(result.bytes.subarray(offset,end)).toString('base64'),
            offset,totalBytes:result.bytes.byteLength,truncated:end<result.bytes.byteLength,...(end<result.bytes.byteLength?{nextOffset:end}:{})},
          provenance:{queriedAt:new Date().toISOString(),sources:[{appKey:'projed',resourceType:'meeting-audio',id:input.attachmentId,
            url:new URL('/?view=records&recordId='+encodeURIComponent(String(input.resourceId)),options.origin).href,version:createHash('sha256').update(result.bytes).digest('hex')}]},
          completeness:{state:end<result.bytes.byteLength?'partial':'complete',...(end<result.bytes.byteLength?{reason:'Read remaining bytes with nextOffset'}:{})}}};
      }
      const {handler,command}=businessHandler(name);
      validateInput(input,inputSchema(name,command));
      if(command) operationId=uuid(body.operationId);
      const acceptedReceipt=name==='invites.accept'?await transact(async port=>{
        const hash=digest({operation:name,input});
        const prior=(await port.query<{intent_hash:string}>('SELECT intent_hash FROM projed_core.ai_operations WHERE principal_id=$1 AND operation_id=$2',[actor.principalId,operationId])).rows[0];
        if(prior){if(prior.intent_hash!==hash)throw new AiError('operation_conflict',409);return true;}
        const effects=await port.query<{operation:string;intent_hash:string}>('SELECT operation,intent_hash FROM projed_core.ai_effect_receipts WHERE operation_id=$1',[operationId]);
        if(effects.rows.some(row=>row.operation!==name||row.intent_hash!==hash))throw new AiError('operation_conflict',409);
        return false;
      }):false;
      if(name==='invites.accept'&&!acceptedReceipt){
        const invitation=await transact(port=>new CollaborationWriteRepository().externalInvitationForRecipient(port,object(input.value).token,actor),false);
        if(invitation){
          if(!services.publisher||!actor.googleSubject)throw new AiError('source_unavailable',503);
          const notifications:Array<Parameters<ExternalInvitationPublisher>[0]>=[{action:'submit',...invitation},
            {action:'bind',requestId:invitation.requestId,principalId:actor.principalId,googleSubject:actor.googleSubject}];
          for(const notification of notifications){
            const effect=notification.action==='bind'?'invitation-bind':'invitation';
            await transact(async port=>{
              const prior=(await port.query<{intent_hash:string}>('SELECT intent_hash FROM projed_core.ai_effect_receipts WHERE operation_id=$1 AND effect=$2',[operationId,effect])).rows[0];
              if(prior){if(prior.intent_hash!==digest({operation:name,input}))throw new AiError('operation_conflict',409);return;}
              await port.query(`INSERT INTO projed_core.ai_effect_receipts(principal_id,local_user_id,operation_id,effect,operation,intent_hash,input,state,result)
                VALUES($1,$2,$3,$4,$5,$6,$7,'pending',$8)`,[actor.principalId,actor.localUserId,operationId,effect,name,digest({operation:name,input}),notification,{invitationId:invitation.invitationId,requestId}]);
            },false);
            const ack=object(await reconcileInvitation(operationId!,{},services,callback=>transact(callback,false),effect));
            if(object(ack.externalPublication).state!=='confirmed')throw new AiError('operation_unknown',503,true);
          }
        }
      }
      if(name==='invites.create'&&object(input.value).external===true&&!services.publisher)throw new AiError('source_unavailable',503);
      if(name.startsWith('meeting.audio.')&&!audio)throw new AiError('source_unavailable',503);
      if(name==='meeting.audio.complete_upload'&&services.uploads===null)throw new AiError('source_unavailable',503);
      const result=await transact(async port=>{
        if(command) {
          const intentHash=digest({operation:name,input});
          const effects=await port.query<{effect:string;operation:string;intent_hash:string}>("SELECT effect,operation,intent_hash FROM projed_core.ai_effect_receipts WHERE principal_id=$1 AND operation_id=$2",[actor.principalId,operationId]);
          if(effects.rows.some(row=>row.effect==='audio'||row.operation!==name||name==='invites.accept'&&row.intent_hash!==intentHash))throw new AiError('operation_conflict',409);
          const prior=(await port.query('SELECT operation,input,intent_hash,result FROM projed_core.ai_operations WHERE principal_id=$1 AND operation_id=$2',[actor.principalId,operationId])).rows[0];
          if(prior) {
            if(prior.intent_hash!==intentHash) throw new AiError('operation_conflict',409);
            await authorizeReplay(port,prior.operation,object(prior.input),prior.result); return prior.result;
          }
          const mutation=(await (name==='meeting.audio.complete_upload'?executeAiMeetingUpload(port,input.value,services.uploads):handler(port,actor,input))) ?? null;
          const notificationPending=await journalInvitation(port,actor,operationId!,name,input,mutation);
          const data=name==='board_members.delete'?null:mutation;
          const envelope={contractVersion:AI_CONTRACT,appKey:'projed',requestId,operationId,data,
            provenance:{queriedAt:new Date().toISOString(),sourceVersion:digest(data),sources:sourceFor(data,name,options.origin)},completeness:notificationPending
              ?{state:'partial',reason:'Native invitation committed; external qualification acknowledgement is pending'}:{state:'complete'}};
          const storedInput=name==='invites.accept'?{value:{tokenDigest:digest(object(input.value).token)}}:input;
          await port.query(`INSERT INTO projed_core.ai_operations(principal_id,local_user_id,operation_id,operation,intent_hash,input,result)
            VALUES($1,$2,$3,$4,$5,$6,$7)`,[actor.principalId,actor.localUserId,operationId,name,intentHash,storedInput,envelope]);
          return envelope;
        }
        const all=await handler(port,actor,input);
        const page=Array.isArray(all) ? paginate(all,input,{principalId:actor.principalId,contextId:actor.contextId,secret:actor.sessionTokenHash!,operation:name}) : null;
        const data=page?.data ?? all;
        return {contractVersion:AI_CONTRACT,appKey:'projed',requestId,data,
          provenance:{queriedAt:new Date().toISOString(),sourceVersion:page?.snapshot ?? digest(data),
            sources:(Array.isArray(data)?data:[data]).flatMap(row=>sourceFor(row,name,options.origin))},
          completeness:page?.completeness ?? {state:'complete'}};
      },!command);
      // Native session/account barrier rechecked after query/attachment work.
      await transact(async()=>undefined);
      const output=command?await reconcileInvitation(operationId!,result,services,callback=>transact(callback,false)):result;
      await transact(async()=>undefined);
      return {matched:true,status:200,body:output};
    } catch(error) {
      const kernel=asKernelError(error);
      const mapped = error instanceof AiError ? error : new AiError(
        kernel.code==='DB_COMMIT_UNKNOWN'?'operation_unknown':kernel.code==='OPERATION_ID_CONFLICT'?'operation_conflict'
          : ['ACCESS_DENIED','PERMISSION_DENIED','ACTOR_CHANGED'].includes(kernel.code)?'forbidden'
          : ['RESOURCE_NOT_FOUND','NOT_FOUND'].includes(kernel.code)?'not_found'
          : kernel.httpStatus===400?'invalid_request':'source_unavailable',
        kernel.httpStatus>=500 ? 503 : kernel.httpStatus,kernel.httpStatus>=500);
      timing?.finish(mapped.status,mapped.aiCode);
      return {matched:true,status:mapped.status,body:{contractVersion:AI_CONTRACT,error:{code:mapped.aiCode,message:mapped.aiCode,requestId,retryable:mapped.retryable,...(operationId?{operationId}:{})}}};
    }
  };
}
