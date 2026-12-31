export const hasOwn = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`HTTP_API_INVALID_${label}`);
  return value;
}

export function numberValue(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`HTTP_API_INVALID_${label}`);
  return value;
}

// Domain writes and the task workbench classify missing data as an envelope error.
export function requiredEnvelopeData(value: unknown, label: string): unknown {
  if (!isRecord(value) || !hasOwn(value, 'data')) throw new Error(`HTTP_API_INVALID_${label}_ENVELOPE`);
  return value.data;
}

export function requiredData(value: unknown, label: string): unknown {
  const envelope = record(value, `${label}_ENVELOPE`);
  if (!hasOwn(envelope, 'data')) throw new Error(`HTTP_API_INVALID_${label}_DATA`);
  return envelope.data;
}

export function requiredItems(value: unknown, label: string): unknown[] {
  const parsed = requiredData(value, label);
  if (!Array.isArray(parsed)) throw new Error(`HTTP_API_INVALID_${label}_DATA`);
  return parsed;
}
