import { isTaskDate } from '../../shared/taskDate';
import dayjs from 'dayjs';
import type { TaskNode } from '../types';

type Dates = Pick<TaskNode, 'startDate' | 'endDate' | 'isDurationLocked'>;
type Tree = { nodes: Record<string, TaskNode>; parentNodesIndex: Record<string, string[]> };
type Locks = { startLocked: boolean; endLocked: boolean };

export function durationOf({startDate, endDate}: Dates) {
  return startDate && endDate && dayjs(startDate).isValid() && dayjs(endDate).isValid()
    ? dayjs(endDate).diff(dayjs(startDate), 'day') : '';
}

export function dateEdit(node: Dates, field: 'startDate' | 'endDate', value: string): Dates {
  const days = field === 'startDate' && value && node.isDurationLocked ? durationOf(node) : '';
  if (days !== '') {
    return { startDate: value, endDate: dayjs(value).add(days, 'day').format('YYYY-MM-DD') };
  }
  return { [field]: value };
}

export function dateIssue(node: TaskNode, patch: Dates, tree: Tree, locks: Locks): string | undefined {
  if (!('startDate' in patch || 'endDate' in patch || 'isDurationLocked' in patch)) return;
  const {startDate, endDate, isDurationLocked} = {...node,...patch};
  if (isDurationLocked && !startDate) return node.isDurationLocked
    ? '請先解除固定工期，再清除開始日期。' : '請先設定開始日期，再固定工期。';
  if (startDate && endDate && startDate > endDate) return '開始日期不能晚於結束日期。';
  const parent = node.parentId ? tree.nodes[node.parentId] : undefined;
  for (const field of ['startDate','endDate'] as const) {
    if (!(field in patch) || patch[field] === node[field]) continue;
    const start = field === 'startDate';
    if (start ? locks.startLocked : locks.endLocked) return '日期已由相依關係鎖定，請先確認相依任務。';
    const value = patch[field];
    if (!value) continue;
    if (!isTaskDate(value))
      return start ? '請重新選擇有效的開始日期。' : '請重新選擇有效的結束日期。';
    if ((parent?.startDate && value < parent.startDate) || (parent?.endDate && value > parent.endDate))
      return '日期超出上層任務「' + parent.title + '」的範圍。';
    for (const id of tree.parentNodesIndex[node.id] ?? []) {
      const child = tree.nodes[id];
      const bound = child?.[field];
      if (bound && (start ? value > bound : value < bound))
        return '日期範圍必須涵蓋下層任務「' + child.title + '」。';
    }
  }
}
