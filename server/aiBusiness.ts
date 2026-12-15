import type {ActorQueryPort, ServerActorV1} from './actorTransaction.js';
import dayjs from 'dayjs';
import {DomainReadRepository,type DomainTask} from './domainRead.js';
import {DomainWriteRepository} from './domainWrite.js';
import {CollaborationReadRepository} from './collaborationRead.js';
import {CollaborationWriteRepository} from './collaborationWrite.js';
import {RecordActivityRepository} from './recordActivity.js';
import {TaskWorkbenchRepository} from './taskWorkbench.js';
import {TaskTrackingRepository} from './taskTracking.js';
import {CalendarRepository,normalizeCalendarInput} from './calendar.js';
import {BackupRepository,parsePlanRequest,parseExecuteRequest} from './backup.js';
import {readOrUpdateLayout,normalizeLayout,readTaskFilter,parseFilterUpdate,upsertTaskFilter,removeTaskFilter} from './preferencesHttp.js';
import {MeetingCaptureRepository} from './meetingCapture.js';
import {MeetingReviewRepository} from './meetingReview.js';
import {QuickTaskRepository} from './quickTask.js';
import {reserveMeetingAudio} from './meetingAudio.js';
import {executeAiMeetingUpload} from './aiMeetingUpload.js';
import {readDocuments,readDocumentVersions,readDocumentChunks,readAudit,readDocumentAttachment} from './aiSources.js';
import {readOrUpdateSessionProfile,normalizeSessionDisplayName} from './sessionHttp.js';
import {getTaskAssigneeIds} from '../src/utils/taskAssignments.js';
import {normalizeManualTaskStatus, isTaskOverdue} from '../src/utils/taskStatus.js';
import {AiError, digest, object, text} from './aiContract.js';

import {prepareMeeting,validateMeeting,prepareRag,validateRag} from './aiInference.js';

type Input = Record<string, unknown>;
type Handler = (port: ActorQueryPort, actor: ServerActorV1, input: Input) => Promise<unknown>;
const read = new DomainReadRepository();
const write = new DomainWriteRepository();
const collaboration = new CollaborationReadRepository();
const manage = new CollaborationWriteRepository();
const records = new RecordActivityRepository();
const workbench = new TaskWorkbenchRepository();
const tracking = new TaskTrackingRepository();
const calendar = new CalendarRepository();
const backup = new BackupRepository();
const capture = new MeetingCaptureRepository();
const review = new MeetingReviewRepository();
const quick = new QuickTaskRepository();
const ws = (i: Input) => text(i.workspaceId);
const board = (i: Input) => text(i.boardId);
const id = (i: Input) => text(i.id);
const body = (i: Input) => object(i.value);
const native = <T>(i: Input) => body(i) as T;
export function businessDay(nowMs=Date.now()){
  const parts=new Intl.DateTimeFormat('en',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(nowMs);
  const get=(type:string)=>parts.find(part=>part.type===type)!.value;
  return dayjs(`${get('year')}-${get('month')}-${get('day')}`);
}

export async function tasksOpenMine(port: ActorQueryPort, actor: ServerActorV1) {
  const today=businessDay();
  const workspaces = await read.listWorkspaces(port);
  const tasks: Array<Omit<DomainTask,'storageId'>> = [...await workbench.list(port)];
  for (const workspace of workspaces) for (const b of workspace.boards) {
    tasks.push(...await read.listTasks(port, workspace.id, b.id));
  }
  return tasks.filter(task => getTaskAssigneeIds(task).includes(actor.localUserId)
    && normalizeManualTaskStatus(task.status) !== 'completed')
    .map(task => ({...task, normalizedStatus: normalizeManualTaskStatus(task.status), overdue: isTaskOverdue(task,today)}));
}

export const queries: Record<string, Handler> = {
  'meeting.synthesis.prepare':prepareMeeting,
  'meeting.synthesis.validate':validateMeeting,
  'rag.sources.prepare':prepareRag,
  'rag.answer.validate':validateRag,
  'tasks.open.mine': (p,a) => tasksOpenMine(p,a),
  'session.profile.read': (p,a) => readOrUpdateSessionProfile(p,a),
  'workspaces.list': p => read.listWorkspaces(p),
  'boards.list': async (p,_a,i) => (await read.listWorkspaces(p)).filter(w => i.workspaceId === undefined || w.id === ws(i)).flatMap(w => w.boards.map(b => ({...b,workspaceId:w.id}))),
  'tasks.list': (p,_a,i) => read.listTasks(p,ws(i),board(i)),
  'tasks.schedule.status': (p,_a,i) => write.commitDependencySchedule(p,ws(i),board(i),body(i),true),
  'tasks.unplaced.list': p => workbench.list(p),
  'tasks.quick.receipt': (p,_a,i) => quick.readReceipt(p,text(i.captureId)),
  'tags.list': (p,_a,i) => read.listTags(p,ws(i)),
  'dependencies.list': (p,_a,i) => read.listDependencies(p,ws(i),board(i)),
  'workspace_members.list': (p,_a,i) => read.listWorkspaceMembers(p,ws(i)),
  'board_members.list': (p,_a,i) => read.listBoardMembers(p,ws(i),board(i)),
  'permissions.read': (p,_a,i) => read.getBoardRolePermissions(p,ws(i),board(i)),
  'permissions.current.read': (p,_a,i) => read.getCurrentBoardAccess(p,ws(i),board(i)),
  'invites.list': (p,_a,i) => collaboration.listPendingInvites(p,ws(i),board(i)),
  'revisions.list': p => collaboration.listResourceRevisions(p),
  'records.list': (p,_a,i) => records.listRecords(p,ws(i),board(i)),
  'records.read': (p,_a,i) => records.getRecord(p,ws(i),board(i),id(i)),
  'records.by_task.list': (p,_a,i) => records.listRecordsByTask(p,ws(i),board(i),text(i.taskId),i.includeArchived===true),
  'activity.list': (p,_a,i) => records.listActivity(p,native<Parameters<typeof records.listActivity>[1]>(i)),
  'tracking.list': (p,_a,i) => tracking.list(p,ws(i)),
  'tracking.staged.list': (p,_a,i) => tracking.listStaged(p,ws(i)),
  'tracking.tasks.canonical.read': (p,_a,i) => tracking.listCanonicalTasks(p,ws(i),i.taskIds),
  'calendar.list': p => calendar.list(p),
  'calendar.references.list': p => calendar.listReferences(p),
  'backup.read': (p,_a,i) => backup.readBoardSource(p,ws(i),board(i)),
  'backup.fingerprint.read': (p,_a,i) => backup.readBoardFingerprint(p,ws(i),board(i)),
  'backup.plan': (p,_a,i) => backup.planImport(p,parsePlanRequest(body(i))),
  'preferences.layout.read': p => readOrUpdateLayout(p),
  'preferences.filters.read': (p,_a,i) => readTaskFilter(p,board(i)),
  'documents.list': p => readDocuments(p),
  'documents.versions.list': (p,_a,i) => readDocumentVersions(p,i.id),
  'documents.chunks.list': (p,_a,i) => readDocumentChunks(p,i.id),
  'audit.list': p => readAudit(p),
  'attachments.document.read': (p,_a,i) => readDocumentAttachment(p,i),
  'meeting.review.read': (p,_a,i) => review.execute(p,{...body(i),operation:'review'}),
  'boards.transfer.preview': (p,_a,i) => manage.previewBoardTransfer(p,ws(i),board(i),text(body(i).targetWorkspaceId)),
};

export const commands: Record<string, Handler> = {
  'meeting.audio.reserve': (p,_a,i) => reserveMeetingAudio(p,body(i)),
  'meeting.audio.complete_upload': (p,_a,i) => executeAiMeetingUpload(p,body(i)),
  'tasks.quick.create': (p,_a,i) => quick.create(p,native<Parameters<typeof quick.create>[1]>(i)),
  'session.profile.update': (p,a,i) => readOrUpdateSessionProfile(p,a,normalizeSessionDisplayName(body(i).displayName)),
  'tasks.create': (p,_a,i) => write.createTask(p,ws(i),board(i),native<Parameters<typeof write.createTask>[3]>(i)),
  'tasks.update': (p,_a,i) => write.updateTask(p,ws(i),board(i),id(i),native<Parameters<typeof write.updateTask>[4]>(i)),
  'tasks.batch.update': (p,_a,i) => write.batchUpdateTasks(p,ws(i),board(i),body(i).updates as Parameters<typeof write.batchUpdateTasks>[3]),
  'tasks.delete': (p,_a,i) => write.deleteTask(p,ws(i),board(i),id(i)),
  'tasks.notes.update': (p,_a,i) => write.compareAndSetTaskNotes(p,ws(i),board(i),id(i),body(i)),
  'tasks.order.update': (p,_a,i) => write.commitBoardOrder(p,ws(i),board(i),body(i)),
  'tasks.schedule.update': (p,_a,i) => write.commitDependencySchedule(p,ws(i),board(i),body(i)),
  'tags.create': (p,_a,i) => write.createTag(p,ws(i),native<Parameters<typeof write.createTag>[2]>(i)),
  'tags.update': (p,_a,i) => write.updateTag(p,ws(i),id(i),native<Parameters<typeof write.updateTag>[3]>(i)),
  'tags.delete': (p,_a,i) => write.deleteTag(p,ws(i),id(i)),
  'dependencies.delete': (p,_a,i) => write.deleteDependency(p,ws(i),board(i),id(i)),
  'dependencies.set': (p,_a,i) => write.setDependency(p,ws(i),board(i),native<Parameters<typeof write.setDependency>[3]>(i)),
  'dependencies.update': (p,_a,i) => write.updateDependency(p,ws(i),board(i),id(i),native<Parameters<typeof write.updateDependency>[4]>(i)),
  'tasks.tags.set': (p,_a,i) => write.setTaskTags(p,ws(i),board(i),id(i),i.tagIds as string[]),
  'workspaces.create': (p,_a,i) => manage.createWorkspace(p,native<Parameters<typeof manage.createWorkspace>[1]>(i)),
  'workspaces.update': (p,_a,i) => manage.updateWorkspace(p,ws(i),native<Parameters<typeof manage.updateWorkspace>[2]>(i)),
  'workspaces.delete': (p,_a,i) => manage.deleteWorkspace(p,ws(i)),
  'boards.create': (p,_a,i) => manage.createBoard(p,ws(i),native<Parameters<typeof manage.createBoard>[2]>(i)),
  'boards.update': (p,_a,i) => manage.updateBoard(p,ws(i),board(i),native<Parameters<typeof manage.updateBoard>[3]>(i)),
  'boards.delete': (p,_a,i) => manage.deleteBoard(p,ws(i),board(i)),
  'boards.transfer': (p,_a,i) => manage.moveBoardToWorkspace(p,ws(i),board(i),native<Parameters<typeof manage.moveBoardToWorkspace>[3]>(i)),
  'board_members.upsert': (p,_a,i) => manage.upsertBoardMember(p,ws(i),board(i),id(i),text(i.role) as Parameters<typeof manage.upsertBoardMember>[4]),
  'board_members.delete': (p,_a,i) => manage.removeBoardMember(p,ws(i),board(i),id(i)),
  'permissions.update': (p,_a,i) => manage.updateRolePermissions(p,ws(i),board(i),body(i)),
  'invites.create': (p,_a,i) => manage.createInvite(p,ws(i),board(i),native<Parameters<typeof manage.createInvite>[3]>(i)),
  'invites.revoke': (p,_a,i) => manage.revokeInvite(p,ws(i),board(i),id(i)),
  'invites.accept': (p,a,i) => manage.acceptInvite(p,body(i).token,a),
  'records.upsert': (p,_a,i) => records.upsertRecord(p,ws(i),board(i),native<Parameters<typeof records.upsertRecord>[3]>(i)),
  'records.archive': (p,_a,i) => records.archiveRecord(p,ws(i),board(i),id(i)),
  'activity.create': (p,_a,i) => records.logActivity(p,{...body(i),workspaceId:ws(i),boardId:i.boardId??null} as Parameters<typeof records.logActivity>[1]),
  'audit.create': (p,_a,i) => records.logAudit(p,{...body(i),workspaceId:ws(i),boardId:i.boardId??null} as Parameters<typeof records.logAudit>[1]),
  'tasks.unplaced.upsert': (p,_a,i) => workbench.upsert(p,id(i),body(i),i.expectedTask ?? null),
  'tasks.unplaced.delete': (p,_a,i) => workbench.remove(p,id(i)),
  'tasks.place': (p,_a,i) => workbench.place(p,body(i)),
  'tracking.create': (p,_a,i) => tracking.create(p,ws(i),body(i)),
  'tracking.move': (p,_a,i) => tracking.move(p,ws(i),body(i)),
  'tracking.stage': (p,_a,i) => tracking.stage(p,ws(i),body(i)),
  'tracking.place': (p,_a,i) => tracking.placeStaged(p,ws(i),body(i)),
  'tracking.delete': (p,_a,i) => tracking.remove(p,ws(i),body(i)),
  'tracking.restore': (p,_a,i) => tracking.restore(p,ws(i),body(i)),
  'calendar.create': async (p,_a,i) => calendar.create(p,await normalizeCalendarInput(p,body(i))),
  'calendar.update': async (p,_a,i) => calendar.update(p,id(i),await normalizeCalendarInput(p,body(i))),
  'calendar.set_active': (p,_a,i) => {if(typeof i.active!=='boolean')throw new AiError('invalid_request'); return calendar.setActive(p,id(i),i.active);},
  'calendar.rotate': (p,_a,i) => calendar.rotate(p,id(i)),
  'calendar.delete': (p,_a,i) => calendar.delete(p,id(i)),
  'backup.import': (p,_a,i) => backup.executeImport(p,parseExecuteRequest(body(i))),
  'preferences.layout.update': (p,_a,i) => readOrUpdateLayout(p,normalizeLayout(body(i),true)),
  'preferences.filters.update': (p,_a,i) => upsertTaskFilter(p,board(i),parseFilterUpdate(body(i))),
  'preferences.filters.delete': (p,_a,i) => {
    if(i.expectedVersion!==undefined&&i.expectedVersion!==6)throw new AiError('invalid_request');
    return removeTaskFilter(p,board(i),i.expectedVersion);
  },
  'meeting.capture': (p,_a,i) => capture.execute(p,body(i)),
  'meeting.review': (p,_a,i) => review.execute(p,body(i)),
};

export function businessHandler(name: string) {
  const handler = Object.hasOwn(queries,name)?queries[name]:Object.hasOwn(commands,name)?commands[name]:undefined;
  if (!handler) throw new AiError('not_onboarded',404);
  return {handler, command: Object.hasOwn(commands,name)};
}

export function sourceFor(value: unknown, operation: string, origin: string) {
  if(operation.startsWith('tasks.schedule.')&&value&&typeof value==='object'&&!Array.isArray(value)){
    const nodes=object(value).nodes;
    if(Array.isArray(nodes))return nodes.flatMap(node=>sourceRow(node,operation,origin));
  }
  return sourceRow(value,operation,origin);
}

function sourceRow(value: unknown, operation: string, origin: string) {
  // Derived parts carry typed native read refs; they have no virtual UI deep link.
  if(operation.startsWith('rag.'))return [];

  if(!value||typeof value!=='object'||Array.isArray(value))return [];
  const row = object(value);
  const resourceType = operation.startsWith('tasks.') ? 'task' : operation.split('.')[0]!;
  const resourceId = typeof row.id === 'string' ? row.id : typeof row.boardId === 'string' ? row.boardId : null;
  if (!resourceId) return [];
  const url = new URL('/',origin);
  if (typeof row.workspaceId === 'string') url.searchParams.set('workspaceId',row.workspaceId);
  if (typeof row.boardId === 'string') url.searchParams.set('boardId',row.boardId);
  if (resourceType === 'task') url.searchParams.set('taskId',resourceId);
  return [{appKey:'projed',resourceType,id:resourceId,url:url.href,
    ...(typeof row.updatedAt === 'number' ? {updatedAt:new Date(row.updatedAt).toISOString()} : {}),
    ...(typeof row.revision === 'string' ? {version:row.revision} : typeof row.version === 'number' ? {version:String(row.version)} : {version:digest(row)})}];
}
