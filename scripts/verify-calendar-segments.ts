import assert from 'node:assert/strict';
import dayjs from 'dayjs';
import { buildWeekSegments } from '../src/utils/calendarSegments';

const weeks = [0, 7].map(offset => Array.from({ length: 7 }, (_, i) => ({
  date: dayjs('2026-03-08').add(offset + i, 'day'),
})));
const [first, second] = buildWeekSegments([
  { id: 'outside', endDate: '2026-03-07' },
  { id: 'reverse', startDate: '2026-03-11', endDate: '2026-03-10' },
  { id: 'empty' },
  { id: 'cross', startDate: '2026-03-07', endDate: '2026-03-16' },
  ...['d', 'b', 'c', 'a'].map(id => ({ id, endDate: '2026-03-10' })),
  { id: 'reuse', startDate: '2026-03-11' },
  { id: 'tail', startDate: '2026-03-21', endDate: '2026-04-01' },
], weeks);
assert.deepEqual(first.segments.map(s => [s.item.id, s.col, s.span, s.lane]), [
  ['cross', 0, 7, 0], ['a', 2, 1, 1], ['b', 2, 1, 2], ['reuse', 3, 1, 1],
]);
assert.deepEqual(first.overflowByCol, { 2: 2 });
assert.equal(first.segments[0].isTaskStart, false);
assert.equal(first.segments[1].isSingleDay, true);
assert.deepEqual(second.segments.map(s => [s.item.id, s.col, s.span, s.isTaskStart, s.isTaskEnd]), [
  ['cross', 0, 2, false, true], ['tail', 6, 1, true, false],
]);
