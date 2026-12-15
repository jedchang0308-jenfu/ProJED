import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {KernelError} from './errors.js';

export const AI_CONTRACT = 'jenfu.ai-app.v1' as const;
export const AI_APP = 'projed' as const;
export class AiError extends KernelError {
  constructor(readonly aiCode: string, readonly status = 400, readonly retryable = false) { super('DOMAIN_DATA_INVALID',aiCode,status); }
}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AiError('invalid_request');
  return value as Record<string, unknown>;
}
export function text(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 512 || value.trim() !== value || Array.from(value).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)) throw new AiError('invalid_request');
  return value;
}
export function uuid(value: unknown): string {
  const result = text(value);
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(result)) throw new AiError('invalid_request');
  return result;
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([,v]) => v !== undefined).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
export const digest = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
export function paginate<T>(items: readonly T[], input: Record<string, unknown>, binding: {principalId: string; contextId: string; secret: string; operation: string}) {
  const pageSize = input.pageSize ?? 100;
  if (!Number.isInteger(pageSize) || Number(pageSize) < 1 || Number(pageSize) > 200) throw new AiError('invalid_request');
  const query=Object.fromEntries(Object.entries(input).filter(([key])=>key!=='cursor'));
  const snapshot = digest(items);
  const scope = digest({principalId: binding.principalId, contextId: binding.contextId, operation: binding.operation, query, snapshot});
  const sign = (value: string) => createHmac('sha256', binding.secret).update(value).digest('base64url');
  let offset = 0;
  if (input.cursor !== undefined) {
    try {
      const cursor = text(input.cursor);
      const [payload, signature, extra] = cursor.split('.');
      if (!payload || !signature || extra || signature.length !== 43) throw Error();
      if (!timingSafeEqual(Buffer.from(sign(payload)), Buffer.from(signature))) throw Error();
      const decoded = object(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
      if (decoded.scope !== scope || !Number.isSafeInteger(decoded.offset) || Number(decoded.offset) < 1 || Number(decoded.offset) >= items.length) throw Error();
      offset = Number(decoded.offset);
    } catch { throw new AiError('cursor_stale', 409); }
  }
  const data = items.slice(offset, offset + Number(pageSize));
  const next = offset + data.length;
  const payload = Buffer.from(JSON.stringify({scope, offset: next})).toString('base64url');
  return {data, snapshot, completeness: next < items.length
    ? {state: 'page' as const, nextCursor: `${payload}.${sign(payload)}`}
    : {state: 'complete' as const}};
}
