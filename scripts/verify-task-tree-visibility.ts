import assert from 'node:assert/strict';
import type { TaskNode } from '../src/types';
import { buildMindMapTree } from '../src/components/MindMap/mindMapTree';
import { buildGoalTaskRows, visibleGoalRows } from '../src/features/goalMode/taskRows';
import { buildExpandedProjectionTasks, buildProjectionParentIndex } from '../src/features/taskTracking/model';

const scope = { workspaceId: 'w', boardId: 'b' };
const task = (id: string, parentId: string | null, order: number): TaskNode =>
  ({ ...scope, id, title: id, parentId, order, status: 'todo' });
const tasks = [task('a', null, 0), task('c', 'a', 1), task('d', 'c', 2), task('z', null, 3)];
const references = [{ ...scope, id: 'r', taskId: 'c', parentPlacementId: 'primary:z',
  order: 1, revision: 1, createdAt: 1, updatedAt: 1 }];
const rows = buildGoalTaskRows({
  nodes: Object.fromEntries(tasks.map(t => [t.id, t])), boardId: 'b', references,
  visibleTaskIds: new Set(tasks.map(t => t.id)), parentNodesIndex: buildProjectionParentIndex(tasks),
});
assert.deepEqual(visibleGoalRows(rows, new Set(['a', 'c'])).map(r => [r.rowId, r.row]), [['a', 0], ['z', 1], ['r', 2]]);
assert.deepEqual(visibleGoalRows(rows, new Set(['c'])).map(r => r.rowId), ['a', 'c', 'z', 'r']);
assert.deepEqual(rows.map(r => r.rowId), ['a', 'c', 'd', 'z', 'r']);

const placements = buildExpandedProjectionTasks(tasks, references, 'b');
const tree = buildMindMapTree(placements, 'b', new Set(['a', 'c', 'z', 'r']));
assert.deepEqual(tree.rootNodes.map(t => t.id), ['a', 'z']);
assert.equal(tree.childrenByNodeId.get('z')?.[0].canonicalTaskId, 'c');
assert.equal(tree.childrenByNodeId.get('a')?.[0].id, 'c');
assert.equal(tree.childrenByNodeId.has('c'), false);
