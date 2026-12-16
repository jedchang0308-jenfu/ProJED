import test from 'node:test';
import assert from 'node:assert/strict';
import { dateEdit, dateIssue, durationOf } from '../../../src/utils/taskDateEdit';
import { changedAssignmentFields, normalizeTaskAssignmentUpdates } from '../../../src/utils/taskAssignments';
import { describeTaskDetailsSaveFailure, taskDetailsSaveFailure, taskDetailsWriteOutcomeUnknown } from '../../../src/components/taskDetailsSaveFailure';
import { HttpApiError } from '../../../src/services/httpApi/httpApiClient';
import { parseScheduleCommand, scheduleSnapshot } from '../../../shared/dependencySchedule';
import type { TaskNode } from '../../../src/types';

const task: TaskNode = {id:'a',parentId:null,workspaceId:'w',boardId:'b',status:'todo',title:'A',
  startDate:'2026-12-01',endDate:'2026-12-04',order:1,isDurationLocked:true};
const tree = { nodes:{a:task},parentNodesIndex:{} };
const locks = {startLocked:false,endLocked:false};

test('fixed duration moves both ends atomically even beyond the old end; no invalid dates', () => {
  const patch = dateEdit(task,'startDate','2026-12-20');
  assert.deepEqual(patch,{startDate:'2026-12-20',endDate:'2026-12-23'});
  assert.equal(dateIssue(task,patch,tree,locks),undefined);
  assert.equal(durationOf(patch),3);
  assert.equal(durationOf({...patch,endDate:patch.startDate}),0);
  assert.match(dateIssue(task,patch,tree,{...locks,endLocked:true})!,/相依/);
  const clear = dateEdit(task,'startDate','');
  assert.deepEqual(clear,{startDate:''});
  assert.match(dateIssue(task,clear,tree,locks)!,/解除/);
  assert.equal(dateIssue(task,{...clear,isDurationLocked:false},tree,locks),undefined);
  assert.match(dateIssue(task,{endDate:'2027-02-29'},tree,locks)!,/有效/);
  assert.match(dateIssue(task,{endDate:'2026-11-30'},tree,locks)!,/不能晚/);
});

test('parent and child boundaries apply to the final pair of dates', () => {
  const child = {...task, id:'child',parentId:task.id,startDate:'2026-12-02'};
  const family = {nodes:{a:task, child},parentNodesIndex:{a:['child']}};
  assert.match(dateIssue(task,{startDate:'2026-12-03'},family,locks)!,/下層/);
  assert.match(dateIssue(child,{endDate:'2026-12-08'},family,locks)!,/上層/);
});

test('blank dates do not poison dependency snapshots, including the source guard', () => {
  const expected = scheduleSnapshot({...task,startDate:'',endDate:'',isDurationLocked:false});
  assert.equal(expected.startDate,null);
  assert.equal(expected.endDate,null);
  const command = {operationId:'clear',updates:[{id:'a',expected,data:{endDate:null}}],
    guards:[{workspaceId:'w',boardId:'b',id:'b',expected}]};
  assert.deepEqual(parseScheduleCommand(command),command);
  assert.throws(()=>parseScheduleCommand({...command, updates:[{id:'a',expected,data:{endDate:'2026-02-30'}}]}));
});

test('assignment edits omit untouched lists, preserve primary order and disallow duplicate roles', () => {
  const before = {...task,assigneeIds:['a','b'],collaboratorIds:['c']};
  assert.deepEqual(changedAssignmentFields(before,['b','a'],['c']),{assigneeIds:['b','a']});
  assert.deepEqual(changedAssignmentFields(before,['a','b'],[]),{collaboratorIds:[]});
  assert.deepEqual(changedAssignmentFields(before,[],['c','a']),{assigneeIds:[],collaboratorIds:['c','a']});
  assert.deepEqual(normalizeTaskAssignmentUpdates(before,{assigneeIds:['c']}),
    {assigneeId:'c',assigneeIds:['c'],collaboratorIds:[]});
});

test('known validation reasons offer guidance; unknown details do not disclose server text', () => {
  for (const [reason,field,hint] of [
    ['DATE_FORMAT','startDate','開始日期'],['DATE_FORMAT','endDate','結束日期'],
    ['DATE_ORDER','endDate','不能晚於'],['DURATION_LOCKED','startDate','解除固定'],
    ['NOT_BOARD_MEMBER','assigneeIds','重新選擇'],['other','private','未通過驗證'],
  ] as const) {
    const error = new HttpApiError('DOMAIN_DATA_INVALID',400,'abc',false,undefined,{reason,field});
    const description = describeTaskDetailsSaveFailure(taskDetailsSaveFailure('fields',error),false);
    assert.ok(description.includes(hint));
    assert.ok(!description.includes('private'));
    assert.equal(taskDetailsWriteOutcomeUnknown(error),false);
  }
  const mismatch = new HttpApiError('TASK_SAVE_MISMATCH',200,'abc',false,undefined,{field:'assigneeIds'});
  assert.equal(taskDetailsWriteOutcomeUnknown(mismatch),true);
  assert.match(describeTaskDetailsSaveFailure(taskDetailsSaveFailure('fields',mismatch),true),/主責/);
});
