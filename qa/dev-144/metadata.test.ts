import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,randomUUID} from 'node:crypto';
import {queries,commands,businessHandler,sourceFor} from '../../server/aiBusiness.js';
import {inputSchema,validateInput} from '../../server/aiSchemas.js';
import {describeAiOperations} from '../../server/aiHttp.js';
import {parseScheduleCommand} from '../../shared/dependencySchedule.js';
import {normalizePlacementCommand} from '../../server/taskWorkbench.js';
import {normalizeMeetingAudioReservation} from '../../server/meetingAudioInput.js';
import {normalizeMeetingUploadCompletion} from '../../server/meetingUploadInput.js';
import {normalizeMeetingDecision,normalizeMeetingProjection} from '../../server/meetingReviewInput.js';
import {normalizeCalendarInput} from '../../server/calendar.js';
import {parsePlanRequest,parseExecuteRequest,INCLUDED_DOMAINS,EXCLUDED_DOMAINS} from '../../server/backup.js';
import {AiAudioCommands} from '../../server/aiAudio.js';
import {AiError} from '../../server/aiContract.js';
import type {ActorQueryPort,ServerActorV1} from '../../server/actorTransaction.js';
import type {RuntimeConfig} from '../../server/config.js';
import type {RuntimeDatabase} from '../../server/db.js';
import type {MeetingAudioService} from '../../server/meetingAudio.js';

const id=randomUUID(),scope={workspaceId:'workspace',boardId:'board'};
const validate=(name:string,value:unknown,outer:Record<string,unknown>={})=>validateInput({...outer,value},inputSchema(name,Object.hasOwn(commands,name)));
const actor={localUserId:id} as ServerActorV1;

test('every available payload is described, variants are exposed and caller identity stays closed',()=>{
  const descriptor=describeAiOperations(new Set([...Object.keys(queries),...Object.keys(commands)]),true);
  assert.equal(descriptor.descriptorVersion,'projed.ai.2026-12-07.v7');
  assert.equal(descriptor.operations.length,99);
  for(const operation of descriptor.operations){
    const schema=operation.inputSchema as Record<string,unknown>;
    assert.equal(schema.additionalProperties,false,operation.name);
    assert.throws(()=>validateInput({principalId:'forged'},schema),AiError,operation.name);
    const properties=schema.properties as Record<string,Record<string,unknown>>;
    if(properties.value)assert.ok(properties.value.properties||properties.value.anyOf,operation.name);
    assert.ok(operation.description.length>30);
  }
  const capture=(inputSchema('meeting.capture',true).properties as Record<string,Record<string,unknown>>).value!;
  assert.equal((capture.anyOf as unknown[]).length,9);
  const schemas=JSON.stringify(descriptor);
  assert.ok(schemas.includes('expectedResolutionRevision')&&schemas.includes('expectedTargetFingerprint'));
  assert.ok(!schemas.includes('Native command payload'));
});

test('outer scopes match consumed native IDs; workspace and board mutations do not invent id',()=>{
  for(const name of ['workspaces.update','workspaces.delete'])validateInput({workspaceId:'w',...(name.endsWith('update')?{value:{title:'new'}}:{})},inputSchema(name,true));
  for(const name of ['boards.update','boards.delete'])validateInput({...scope,...(name.endsWith('update')?{value:{title:'new'}}:{})},inputSchema(name,true));
  validateInput({workspaceId:'w',boardId:'b',id:'person',role:'viewer'},inputSchema('board_members.upsert',true));
  assert.throws(()=>validateInput({workspaceId:'w',boardId:'b',role:'viewer'},inputSchema('board_members.upsert',true)));
});

test('canonical derived read has native workspace/ID bounds and explicit log commands retain optional board scope',()=>{
  for(const taskIds of [[],['task'],Array.from({length:200},(_,index)=>String(index))])validateInput({workspaceId:'workspace',taskIds},inputSchema('tracking.tasks.canonical.read',false));
  for(const taskIds of [[''],['x'.repeat(513)],Array.from({length:201},(_,index)=>String(index))])assert.throws(()=>validateInput({workspaceId:'workspace',taskIds},inputSchema('tracking.tasks.canonical.read',false)),AiError);
  assert.equal(businessHandler('tracking.tasks.canonical.read').command,false);
  validateInput({...scope,taskId:'task',includeArchived:true},inputSchema('records.by_task.list',false));
  validateInput(scope,inputSchema('backup.fingerprint.read',false));
  validateInput({workspaceId:'workspace',value:{eventType:'task_collected',entityTable:'fixture',payload:{}}},inputSchema('activity.create',true));
  validateInput({workspaceId:'workspace',value:{action:'member_role_changed',entityTable:'fixture',beforeData:null,afterData:null}},inputSchema('audit.create',true));
});

test('schedule read/status provenance is derived from original canonical nodes',()=>{
  const nodes=[{id:'task',workspaceId:'workspace',boardId:'board',updatedAt:123}];
  for(const name of ['tasks.schedule.status','tasks.schedule.update']){
    assert.deepEqual(sourceFor({status:'applied',nodes},name,'http://localhost:12024'),sourceFor(nodes[0],'tasks.list','http://localhost:12024'));
  }
});

test('native schedule and placement parsers consume described CAS commands and still reject stale shapes',()=>{
  const expected={startDate:null,endDate:null,status:'todo',isDurationLocked:null,isArchived:false};
  const schedule={operationId:id,updates:[{id:'task',expected,data:{status:'in_progress'}}]};
  validate('tasks.schedule.update',schedule,scope);assert.equal(parseScheduleCommand(schedule).updates.length,1);
  validate('tasks.schedule.status',schedule,scope);assert.equal(businessHandler('tasks.schedule.status').command,false);
  assert.deepEqual((inputSchema('tasks.schedule.status',false).properties as Record<string,unknown>).value,(inputSchema('tasks.schedule.update',true).properties as Record<string,unknown>).value);
  assert.throws(()=>validate('tasks.schedule.update',{...schedule,updates:[{id:'task',data:{status:'todo'}}]},scope));
  assert.throws(()=>parseScheduleCommand({...schedule,updates:[{id:'task',expected,data:{status:'invented'}}]}));
  const placement={commandVersion:2,operationId:id,rootTaskId:'task',expectedSubtreeIds:['task'],source:{kind:'account_unplaced'},destination:{ownership:{kind:'board',...scope},parentId:null,anchorTaskId:null,position:'append'},clientPlatform:'desktop'};
  validate('tasks.place',placement);assert.equal(normalizePlacementCommand(placement).rootTaskId,'task');
  assert.throws(()=>normalizePlacementCommand({...placement,destination:{...placement.destination,position:'before'}}));
  assert.throws(()=>normalizePlacementCommand({...placement,expectedSubtreeIds:['other']}));
});

test('meeting numeric strings, historical aliases and nullable missing-source manifests reach native parsers',async()=>{
  const reservation={captureId:id,expectedSourceVersion:'1',segmentIndex:'0',start_offset_ms:'0',end_offset_ms:'10',mime:'Audio/WebM; codecs=opus'};
  validate('meeting.audio.reserve',reservation);
  assert.equal(normalizeMeetingAudioReservation(id,1,reservation).endOffsetMs,10);
  const completion={operation:'complete-upload',captureId:id,expectedSourceVersion:'1',audioManifestHash:'a',pointerManifestHash:'p',sourceCompleteness:'missing',audioManifest:null};
  validate('meeting.audio.complete_upload',completion);assert.deepEqual(normalizeMeetingUploadCompletion(completion).audioManifest,[]);
  const omitted={...completion};delete (omitted as Record<string,unknown>).audioManifest;
  validate('meeting.audio.complete_upload',omitted);assert.deepEqual(normalizeMeetingUploadCompletion(omitted).audioManifest,[]);
  assert.throws(()=>normalizeMeetingUploadCompletion({...completion,sourceCompleteness:'complete'}));
  const calls:string[]=[];
  const port={query:async()=>({rows:[{record_id:id,source_version:1}]}),authorizeMeetingCaptureMutation:async()=>{calls.push('native-authority');}} as unknown as ActorQueryPort;
  const audio=new AiAudioCommands({} as RuntimeConfig,{} as RuntimeDatabase,{} as MeetingAudioService);
  validate('meeting.audio.verify',{captureId:id,expectedSourceVersion:'1',segmentIndex:0});
  await audio.authorize(port,{value:{captureId:id,expectedSourceVersion:'1',segmentIndex:0}});
  assert.deepEqual(calls,['native-authority']);
  await assert.rejects(audio.authorize(port,{value:{captureId:id,expectedSourceVersion:'2',segmentIndex:0}}),AiError);
  assert.throws(()=>validate('meeting.audio.verify',{captureId:id,segmentIndex:0}));
});

test('review DTO variants preserve native legacy task-link and historical draft fields',()=>{
  const decision={operation:'decide-match',captureId:id,resolutionId:randomUUID(),expectedSourceVersion:'1',expectedResolutionRevision:0,operations:[{action:'clear-all'},{action:'accept',taskId:'task'}]};
  validate('meeting.review',decision);assert.equal(normalizeMeetingDecision(decision).operations.length,2);
  const projection={operation:'save-projection',captureId:id,recordId:id,expectedSourceVersion:'1',expectedRecordUpdatedAt:'2026-12-04T12:34:56.123456Z',expectedReviewRevision:0,requestKey:'original-request',userDraft:{title:'',content:'',status:'draft',metadata:{},historicalField:'retained input'},taskLinks:[{itemId:'legacy-task'}]};
  validate('meeting.review',projection);assert.equal(normalizeMeetingProjection(projection).taskLinks[0]!.nodeId,'legacy-task');
  assert.throws(()=>validate('meeting.review',{...decision,operations:[{action:'accept'}]}));
  assert.throws(()=>normalizeMeetingProjection({...projection,taskLinks:[{nodeId:'one',itemId:'two'}]}));
});

function calendarPort(manage:boolean){
  const writes:unknown[][]=[];
  const port={query:async(sql:string,args:unknown[]=[])=>{
    if(sql.includes('current_actor_user_id_v1()::text'))return {rows:[{id}]};
    if(sql.includes('FROM projed_core.tenants'))return {rows:[{id:'tenant',legacy_workspace_id:'workspace',title:'Workspace'}]};
    if(sql.includes('FROM projed_core.projects project'))return {rows:[{id:'project',tenant_id:'tenant',legacy_board_id:'board',title:'Board',legacy_workspace_id:'workspace',workspace_title:'Workspace'}]};
    if(sql.includes('FROM projed_core.tenant_members'))return {rows:[{user_id:id}]};
    if(sql.includes('AS allowed'))return {rows:[{allowed:manage}]};
    if(sql.includes('INSERT INTO projed_core.calendar_subscriptions')||sql.includes('UPDATE projed_core.calendar_subscriptions')){
      writes.push(args);return {rows:[{id,owner_user_id:id,name:args[1],filters_json:JSON.parse(String(args[sql.includes('INSERT')?3:2])),is_active:true,expires_at:null,last_accessed_at:null,created_at:new Date(),updated_at:new Date()}]};
    }
    throw new Error('Unexpected native SQL');
  }} as unknown as ActorQueryPort;
  return {port,writes};
}
const calendarInput=(allPeople:boolean)=>({name:'  Calendar  ',filters:{version:4,v4_scope_type:'per_board_filter_snapshot',workspace_ids:['workspace'],project_ids:['board'],board_filters:{board:{included:true,date_types:['due_date'],filters:{statuses:['todo'],due:{includeOverdue:true,upcomingWithinDays:null},people:{ids:allPeople?[]:[id],includeUnassigned:false},tagIds:[],keyword:''}}}}});

test('AI calendar create/update use the same native scope/people validator before any writes',async()=>{
  for(const name of ['calendar.create','calendar.update']){
    const denied=calendarPort(false),all=calendarInput(true);
    validate(name,all,name.endsWith('update')?{id}:{});
    await assert.rejects(normalizeCalendarInput(denied.port,all),{code:'ACCESS_DENIED'});
    await assert.rejects(businessHandler(name).handler(denied.port,actor,{id,value:all}),{code:'ACCESS_DENIED'});
    assert.equal(denied.writes.length,0);
    const allowed=calendarPort(false),mine=calendarInput(false);
    const normalized=await normalizeCalendarInput(allowed.port,mine);
    await businessHandler(name).handler(allowed.port,actor,{id,value:mine});
    assert.equal(allowed.writes.length,1);assert.equal(allowed.writes[0]![1],normalized.name);
    const admin=calendarPort(true);await businessHandler(name).handler(admin.port,actor,{id,value:all});assert.equal(admin.writes.length,1);
    assert.throws(()=>validate(name,{name:'bad',filters:{}},name.endsWith('update')?{id}:{}));
  }
});

test('backup plan/import schema accepts original checked package and exact normal plan, rejects broken checksum natively',()=>{
  const payload={board:{title:'Board'},tasks:[],dependencies:[],tags:[],trackingReferences:[]};
  const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
  const pkg={format:'projed-backup',schemaVersion:3,packageId:id,createdAt:'2026-12-04T00:00:00Z',source:{appVersion:'test',backend:'local-test',workspaceId:'workspace',workspaceTitle:null,boardId:'board',boardTitle:'Board'},scope:{type:'board'},manifest:{entities:{tasks:0,dependencies:0,tags:0,trackingReferences:0},includes:INCLUDED_DOMAINS,excludes:EXCLUDED_DOMAINS,canonicalization:'json-sort-v1',checksum:{algorithm:'SHA-256',value:createHash('sha256').update(JSON.stringify(canonical(payload))).digest('hex')}},payload};
  const target={workspaceId:'workspace',workspaceTitle:'Workspace',boardTitle:'Board'};
  const request={package:pkg,mode:'copy_to_new_board',target};
  validate('backup.plan',request);assert.equal(parsePlanRequest(request).package.packageId,id);
  const plan={planId:randomUUID(),executionId:randomUUID(),packageId:id,createdAt:'2026-12-04T00:00:00Z',expiresAt:'2026-12-04T00:10:00Z',mode:'copy_to_new_board',target,allowed:true,expectedTargetFingerprint:null,counts:{},warnings:[],blockers:[]};
  validate('backup.import',{package:pkg,plan,newBoardTitle:null});assert.equal(parseExecuteRequest({package:pkg,plan}).plan.planId,plan.planId);
  assert.throws(()=>validate('backup.import',{package:pkg}));
  assert.throws(()=>parsePlanRequest({...request,package:{...pkg,manifest:{...pkg.manifest,checksum:{algorithm:'SHA-256',value:'0'.repeat(64)}}}}),{code:'CHECKSUM_MISMATCH'});
});

test('own preference delete preserves optional native version CAS instead of forcing version6',async()=>{
  for(const expectedVersion of [undefined,6]){
    const captured:unknown[][]=[];
    const port={query:async(sql:string,args:unknown[])=>{
      if(sql.includes('DELETE FROM')){captured.push(args);return {rows:[],rowCount:1};}
      return {rows:[{id:'project',tenant_id:'tenant'}]};
    }} as unknown as ActorQueryPort;
    const input={boardId:'board',...(expectedVersion===undefined?{}:{expectedVersion})};
    validateInput(input,inputSchema('preferences.filters.delete',true));
    await businessHandler('preferences.filters.delete').handler(port,actor,input);
    assert.equal(captured[0]!.length,expectedVersion===undefined?1:2);
  }
  assert.throws(()=>validateInput({boardId:'board',expectedVersion:5},inputSchema('preferences.filters.delete',true)));
});

test('task references are discoverable for creation, update and batch without changing native limits',()=>{
  for(const name of ['tasks.create','tasks.update','tasks.batch.update']){
    const props=JSON.parse(JSON.stringify(inputSchema(name,true))).properties;
    assert.match(props.workspaceId.description,/workspaces.list/);
    assert.match(props.boardId.description,/boards.list/);
    const fields=props.value.properties.updates?.items.properties.data.properties??props.value.properties;
    for(const key of ['assigneeId','assigneeIds','collaboratorIds'])assert.match(fields[key].description,/board_members.list.*userId/);
    assert.match(fields.tagIds.description,/工作區 tags.list/);
  }
  const batch=inputSchema('tasks.batch.update',true);
  const item={id:'t',data:{assigneeIds:['u'],tagIds:['tag']}};
  const check=(updates:unknown[])=>validateInput({workspaceId:'w',boardId:'b',value:{updates}},batch);
  check([item]);
  assert.throws(()=>check([]));
  assert.throws(()=>check([item,{data:{}}]));
  assert.throws(()=>check(Array(201).fill(item)));
});
