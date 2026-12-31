import type {
  AnyTaskFilterQuery,
  LegacyTaskFilterQueryV5,
  TaskFilterableNode,
  TaskFilterQuery,
  TaskFilterQueryV6,
} from './types';
import { normalizeTaskFilters, normalizeTaskFiltersV5 } from './storage';
import { getTaskAssignmentIds } from '../../utils/taskAssignments';
import { getDeferredTaskStatusForFilters } from './deferredRefresh';
import { normalizeManualTaskStatus, type ManualTaskStatus } from '../../utils/taskStatus';

export const UNASSIGNED_ASSIGNEE_FILTER = '__unassigned__';
const DAY_MS = 86400000;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const calendarDay = (value: string) => {
  const match = DATE_ONLY_RE.exec(value);
  if (!match) return NaN;
  const year = +match[1], month = +match[2] - 1, day = +match[3];
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day
    ? date.getTime() / DAY_MS : NaN;
};

const taipeiDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
});

const formatTaipeiDate = (date: Date): string => {
  const parts = taipeiDateFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes, fallback: string) => parts.find(part => part.type === type)?.value ?? fallback;
  return `${get('year', '1970')}-${get('month', '01')}-${get('day', '01')}`;
};

export const getTaipeiToday = (now: Date | number = new Date()): string => formatTaipeiDate(new Date(now));

export const toTaipeiCalendarDate = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const dateOnly = value.slice(0, 10);
  if (value.length === 10 && DATE_ONLY_RE.test(dateOnly)) return Number.isFinite(calendarDay(dateOnly)) ? dateOnly : null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? formatTaipeiDate(date) : null;
};

export const diffInTaipeiCalendarDays = (from: string, to: string): number | null => {
  const days = calendarDay(to) - calendarDay(from);
  return Number.isFinite(days) ? days : null;
};

const normalizeKeyword = (value: string) => value.trim().toLocaleLowerCase();
const intersects = (values: readonly string[], selected: ReadonlySet<string>, includeEmpty = false) =>
  values.length === 0 ? includeEmpty : values.some(value => selected.has(value));
const isV6 = (filters: AnyTaskFilterQuery): filters is TaskFilterQueryV6 => 'version' in filters && filters.version === 6;

export const matchesLegacyDueDateFilterV5 = (
  node: Pick<TaskFilterableNode, 'endDate' | 'isArchived' | 'status'> | null | undefined,
  due: LegacyTaskFilterQueryV5['due'],
  today = getTaipeiToday(),
) => {
  if (!node) return false;
  const dateEnabled = due.includeOverdue || due.upcomingWithinDays !== null;
  if (!dateEnabled) return true;
  const dueDate = toTaipeiCalendarDate(node.endDate);
  if (!dueDate) return false;
  if (due.includeOverdue && !node.isArchived && normalizeManualTaskStatus(node.status) !== 'completed' && dueDate < today) return true;
  if (due.upcomingWithinDays === null) return false;
  const days = diffInTaipeiCalendarDays(today, dueDate);
  return days !== null && days >= 0 && days <= due.upcomingWithinDays;
};

export const matchesDueDateFilter = (
  node: Pick<TaskFilterableNode, 'endDate' | 'isArchived' | 'status'> | null | undefined,
  due: TaskFilterQuery['due'] | LegacyTaskFilterQueryV5['due'],
  today = getTaipeiToday(),
) => {
  if ('includeOverdue' in due && !('mode' in due)) return matchesLegacyDueDateFilterV5(node, due, today);
  if (!node) return false;
  if (due.mode === 'all' || due.mode === 'none') return true;
  if (due.mode === 'legacy-v5') return matchesLegacyDueDateFilterV5(node, due, today);
  return matchesDateBucket(node.endDate, due, calendarDay(today));
};

const matchesDateBucket = (end: TaskFilterableNode['endDate'], due: Exclude<TaskFilterQuery['due'], { mode: 'legacy-v5' }>, today: number) => {
  if (due.buckets.length === 0) return true;
  const dueDate = end?.length === 10 && DATE_ONLY_RE.test(end) ? end : toTaipeiCalendarDate(end);
  const days = dueDate ? calendarDay(dueDate) - today : NaN;
  const bucket = !Number.isFinite(days) ? 'unset' : days < 0 ? 'before_today' : days <= due.withinDays ? 'within_days' : 'after_days';
  return due.buckets.includes(bucket);
};

export const matchesAssigneeFilter = (
  node: Pick<TaskFilterableNode, 'assigneeId' | 'assigneeIds' | 'collaboratorIds'> | null | undefined,
  people: TaskFilterQuery['people'] | LegacyTaskFilterQueryV5['people'],
) => {
  if (!node) return false;
  if ('mode' in people && (people.mode === 'all' || people.mode === 'none')) return true;
  if (!people.ids.length && !people.includeUnassigned) return true;
  const assignmentIds = getTaskAssignmentIds(node);
  return intersects(assignmentIds, new Set(people.ids), people.includeUnassigned);
};

export const matchesTagFilters = (
  node: Pick<TaskFilterableNode, 'tagIds'> | null | undefined,
  selected: readonly string[] | TaskFilterQuery['tags'],
) => {
  if (!node) return false;
  if (!('mode' in selected)) return selected.length === 0 || intersects(node.tagIds ?? [], new Set(selected));
  if (selected.mode === 'all' || selected.mode === 'none' || (selected.ids.length === 0 && !selected.includeUntagged)) return true;
  return intersects(node.tagIds ?? [], new Set(selected.ids), selected.includeUntagged);
};

export const matchesKeywordFilter = (node: Pick<TaskFilterableNode, 'title'> | null | undefined, keyword: string) => {
  if (!node) return false;
  const normalizedKeyword = normalizeKeyword(keyword);
  return normalizedKeyword === '' || normalizeKeyword(node.title ?? '').includes(normalizedKeyword);
};

export type CompiledTaskFilter = {
  query: AnyTaskFilterQuery;
  matches: (node: TaskFilterableNode | null | undefined, statusOverride?: TaskFilterableNode['status']) => boolean;
};

export const compileLegacyTaskFilterV5 = (filters: LegacyTaskFilterQueryV5, today = getTaipeiToday()): CompiledTaskFilter => {
  const query = normalizeTaskFiltersV5(filters);
  const statusSet = new Set<ManualTaskStatus>(query.statuses);
  const peopleSet = new Set(query.people.ids);
  const tagSet = new Set(query.tagIds);
  const normalizedKeyword = normalizeKeyword(query.keyword);
  return {
    query,
    matches: (node, statusOverride) => {
      if (!node) return false;
      const status = statusOverride ?? node.status;
      return (statusSet.size === 0 || statusSet.has(normalizeManualTaskStatus(status)))
        && matchesLegacyDueDateFilterV5({ endDate: node.endDate, isArchived: node.isArchived, status }, query.due, today)
        && ((!query.people.includeUnassigned && peopleSet.size === 0)
          || intersects(getTaskAssignmentIds(node), peopleSet, query.people.includeUnassigned))
        && (tagSet.size === 0 || intersects(node.tagIds ?? [], tagSet))
        && (normalizedKeyword === '' || normalizeKeyword(node.title ?? '').includes(normalizedKeyword));
    },
  };
};

export const compileTaskFilter = (filters: AnyTaskFilterQuery, today = getTaipeiToday()): CompiledTaskFilter => {
  if (!isV6(filters)) return compileLegacyTaskFilterV5(filters, today);
  const query = normalizeTaskFilters(filters);
  const todayDay = query.due.mode === 'selected' ? calendarDay(today) : null;
  const statusSet = new Set<ManualTaskStatus>(query.statuses.values);
  const peopleSet = new Set(query.people.ids);
  const tagSet = new Set(query.tags.ids);
  const normalizedKeyword = normalizeKeyword(query.keyword);
  return {
    query,
    matches: (node, statusOverride) => {
      if (!node) return false;
      const status = statusOverride ?? node.status;
      if (query.statuses.mode === 'selected' && !statusSet.has(normalizeManualTaskStatus(status))) return false;
      if (query.people.mode === 'selected'
        && !intersects(getTaskAssignmentIds(node), peopleSet, query.people.includeUnassigned)) return false;
      if (query.tags.mode === 'selected'
        && !intersects(node.tagIds ?? [], tagSet, query.tags.includeUntagged)) return false;
      if (normalizedKeyword && !normalizeKeyword(node.title ?? '').includes(normalizedKeyword)) return false;
      if (query.due.mode === 'selected') return matchesDateBucket(node.endDate, query.due, todayDay ?? calendarDay(today));
      return query.due.mode === 'all' || matchesDueDateFilter({ endDate: node.endDate, isArchived: node.isArchived, status }, query.due, today);
    },
  };
};

export const matchesTaskFiltersWithStatus = (node: TaskFilterableNode | null | undefined, filters: AnyTaskFilterQuery, status: TaskFilterableNode['status'], today = getTaipeiToday()) => compileTaskFilter(filters, today).matches(node, status);
export const matchesTaskFilters = (node: TaskFilterableNode | null | undefined, filters: AnyTaskFilterQuery, today = getTaipeiToday()) => node ? compileTaskFilter(filters, today).matches(node, getDeferredTaskStatusForFilters(node.id, node.status)) : false;
