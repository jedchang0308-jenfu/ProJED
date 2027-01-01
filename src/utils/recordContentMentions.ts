import type { RecordTaskLinkRole } from '../types/index.js';
import { serializeTaskMention, TASK_MENTION_PATTERN } from './recordTaskMentionSyntax.js';

export { serializeTaskMention, TASK_MENTION_PATTERN } from './recordTaskMentionSyntax.js';

export type RecordContentSegment =
  | { type: 'text'; text: string }
  | { type: 'task'; nodeId: string; title: string; raw: string };

export type DraftTaskLink = { nodeId: string; role: RecordTaskLinkRole };

export const parseRecordContentMentions = (content: string): RecordContentSegment[] => {
  const segments: RecordContentSegment[] = [];
  TASK_MENTION_PATTERN.lastIndex = 0;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TASK_MENTION_PATTERN.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: content.slice(lastIndex, match.index) });
    }

    segments.push({
      type: 'task',
      title: match[1]!,
      nodeId: match[2]!,
      raw: match[0],
    });

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ type: 'text', text: content.slice(lastIndex) });
  }

  return segments.length ? segments : [{ type: 'text', text: content }];
};

export const extractTaskMentionIds = (content: string): string[] => {
  const ids = new Set<string>();
  TASK_MENTION_PATTERN.lastIndex = 0;
  for (const match of content.matchAll(TASK_MENTION_PATTERN)) ids.add(match[2]!);
  return [...ids];
};

export const insertTaskMention = (
  content: string,
  offset: number | null | undefined,
  nodeId: string,
  title: string
) => {
  const insertAt = Math.max(0, Math.min(offset ?? content.length, content.length));
  const token = serializeTaskMention(nodeId, title);
  const before = content.slice(0, insertAt);
  const after = content.slice(insertAt);
  const prefix = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
  const suffix = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${prefix}${token}${suffix}`;

  return {
    content: `${before}${inserted}${after}`,
    cursorOffset: before.length + prefix.length + token.length + suffix.length,
  };
};

export const uniqueRecordTaskLinks = (links: DraftTaskLink[]) => {
  const seen = new Set<string>();
  return links.filter(link => {
    if (seen.has(link.nodeId)) return false;
    seen.add(link.nodeId);
    return true;
  });
};

export const syncTaskLinksFromRecordContent = (
  content: string,
  currentLinks: DraftTaskLink[],
  legacyNodeIds: string[] = []
) => {
  const existing = new Map<string, DraftTaskLink>();
  for (const link of currentLinks) if (!existing.has(link.nodeId)) existing.set(link.nodeId, link);
  const next = extractTaskMentionIds(content).map<DraftTaskLink>((nodeId, index) => {
    const role = existing.get(nodeId)?.role ?? (index === 0 && !legacyNodeIds.length ? 'main' : 'related');
    if (legacyNodeIds.length) existing.delete(nodeId);
    return { nodeId, role };
  });
  for (const id of legacyNodeIds) {
    const link = existing.get(id);
    if (link) next.push(link);
    existing.delete(id);
  }
  return next;
};

export const renderRecordContentAsPlainText = (content: string) => content.replace(TASK_MENTION_PATTERN, '$1');
