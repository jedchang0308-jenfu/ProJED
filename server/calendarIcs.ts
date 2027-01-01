import type { CalendarDateType, CalendarFeedTask } from './calendarModel.js';

export const CALENDAR_FEED_TASK_LIMIT = 1000;
const LINE_OCTET_LIMIT = 75;

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function foldLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= LINE_OCTET_LIMIT) return line;
  const chunks: string[] = [];
  let start = 0;
  let offset = 0;
  let octets = 0;
  for (const character of line) {
    const code = character.codePointAt(0)!;
    const width = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (octets + width > LINE_OCTET_LIMIT) {
      chunks.push(line.slice(start, offset));
      start = offset;
      octets = 1; // continuation space
    }
    offset += character.length;
    octets += width;
  }
  chunks.push(line.slice(start));
  return chunks.join('\r\n ');
}

const escapeText = (value: string) => value
  .replaceAll('\\', '\\\\')
  .replaceAll(';', '\\;')
  .replaceAll(',', '\\,')
  .replace(/\r?\n/g, '\\n');

const textLine = (name: string, value: string) => foldLine(`${name}:${escapeText(value)}`);
const rawLine = (name: string, value: string) => foldLine(`${name}:${value}`);
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

export interface CalendarIcsInput {
  subscriptionId: string;
  name: string;
  tasks: CalendarFeedTask[];
  dateTypesByProjectId: ReadonlyMap<string, readonly CalendarDateType[]>;
  tenantNameById: ReadonlyMap<string, string>;
  projectNameById: ReadonlyMap<string, string>;
  workspaceRefById: ReadonlyMap<string, string>;
  boardRefById: ReadonlyMap<string, string>;
  memberLabelById: ReadonlyMap<string, string>;
  appBaseUrl?: string;
  taskLimitReached?: boolean;
  now?: Date;
}

export function buildCalendarIcs(input: CalendarIcsInput): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ProJED//Custom Calendar Subscription//ZH-TW',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    textLine('X-WR-CALNAME', input.name),
    'X-WR-TIMEZONE:Asia/Taipei',
  ];
  if (input.taskLimitReached) {
    lines.push(textLine('X-PROJED-WARNING', `Feed task limit reached: ${CALENDAR_FEED_TASK_LIMIT}`));
  }
  const nowStamp = stamp(input.now ?? new Date());
  const base = (input.appBaseUrl ?? '').replace(/\/+$/, '');
  for (const task of input.tasks) {
    const dateTypes = input.dateTypesByProjectId.get(task.projectId);
    const workspaceName = input.tenantNameById.get(task.tenantId) ?? 'ProJet';
    const projectName = input.projectNameById.get(task.projectId) ?? '';
    const assigneeId = task.assigneeIds[0];
    const assignee = assigneeId ? input.memberLabelById.get(`${task.tenantId}:${assigneeId}`) ?? assigneeId.slice(0, 8) : '未指派';
    const url = base ? `${base}/?${new URLSearchParams({
      modal: 'tasknode',
      wsId: input.workspaceRefById.get(task.tenantId) ?? task.tenantId,
      boardId: input.boardRefById.get(task.projectId) ?? task.projectId,
      itemId: task.legacyTaskId,
    })}` : '';
    const description = [task.description ?? '', '', `看板: ${projectName}`, `負責人: ${assignee}`, `狀態: ${task.status}`]
      .filter((line, index) => index !== 0 || line.trim() !== '');
    if (url) description.push(`ProJet: ${url}`);
    const events: Array<{ type: CalendarDateType; date: string; label: string }> = [];
    if (dateTypes?.includes('start_date') && task.startDate) events.push({ type: 'start_date', date: task.startDate, label: '開始' });
    if (dateTypes?.includes('due_date') && task.endDate) events.push({ type: 'due_date', date: task.endDate, label: '到期' });
    if (!events.length) continue;
    const details = [textLine('DESCRIPTION', description.join('\n'))];
    if (url) details.push(textLine('URL', url));
    for (const event of events) {
      lines.push('BEGIN:VEVENT');
      lines.push(rawLine('UID', `${task.id}-${event.type}-${input.subscriptionId}@projed`));
      lines.push(rawLine('X-PROJED-TASK-ID', task.id));
      lines.push(rawLine('X-PROJED-BOARD-ID', task.projectId));
      lines.push(rawLine('X-PROJED-DATE-TYPE', event.type));
      lines.push(`DTSTAMP:${nowStamp}`);
      lines.push(`DTSTART;VALUE=DATE:${event.date.replaceAll('-', '')}`);
      lines.push(`DTEND;VALUE=DATE:${addDays(event.date, 1).replaceAll('-', '')}`);
      lines.push(textLine('SUMMARY', `[${event.label}] ${workspaceName} - ${task.title}`));
      lines.push(...details, 'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
