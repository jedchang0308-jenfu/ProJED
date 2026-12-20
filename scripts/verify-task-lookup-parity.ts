import assert from 'node:assert/strict';
import { getNodeTags } from '../src/utils/tags';

const tags = ['B', 'A'].map(id => ({ id, name: id, order: 1, color: 'green' as const, workspaceId: 'w' }));
const task = { tagIds: ['B', 'missing', 'B', 'A'] };
assert.deepEqual(getNodeTags(task, tags), [tags[1], tags[0]]);
assert.deepEqual(getNodeTags(task, tags.slice(1)), [tags[1]]);
assert.deepEqual(getNodeTags(task, tags), [tags[1], tags[0]]);
