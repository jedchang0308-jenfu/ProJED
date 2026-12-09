export type KernelErrorCode =
  | 'CONFIG_INVALID'
  | 'ACTOR_INVALID'
  | 'IDENTITY_CONTRACT_UNAVAILABLE'
  | 'IDENTITY_INVALID'
  | 'IDENTITY_STATE_UNAVAILABLE'
  | 'IDENTITY_MAPPING_CONFLICT'
  | 'EXTERNAL_APPROVAL_PENDING'
  | 'RAG_PROVIDER_UNAVAILABLE'
  | 'RAG_MODEL_UNAVAILABLE'
  | 'RAG_PROVIDER_INVALID_RESPONSE'
  | 'RAG_TIMEOUT'
  | 'RAG_QUOTA_EXCEEDED'
  | 'RAG_INDEX_STALE'
  | 'CONTRACT_VERSION_MISMATCH'
  | 'QUALITY_GATE_FAILED'
  | 'EMPTY_SYNTHESIS'
  | 'SYNTHESIS_INVALID_RESPONSE'
  | 'SYNTHESIS_SCOPE_CHANGED'
  | 'MEETING_STORAGE_UNAVAILABLE'
  | 'MEETING_STORAGE_CONFLICT'
  | 'MEETING_STORAGE_REJECTED'
  | 'MEETING_STORAGE_NOT_SENT'
  | 'ASR_PROVIDER_UNQUALIFIED'
  | 'MEETING_AUDIO_DECODER_UNAVAILABLE'
  | 'MEETING_AUDIO_DECODE_FAILED'
  | 'MEETING_AUDIO_DECODE_LIMIT'
  | 'MEETING_AUDIO_DECODE_TIMEOUT'
  | 'MEETING_AUDIO_DECODE_ABORTED'
  | 'RESOURCE_NOT_FOUND'
  | 'DOMAIN_DATA_INVALID'
  | 'ACCESS_DENIED'
  | 'TRANSACTION_USAGE_INVALID'
  | 'DB_BOUNDARY_INVALID'
  | 'DB_BUSY'
  | 'DB_LOCK_TIMEOUT'
  | 'DB_STATEMENT_TIMEOUT'
  | 'DB_UNAVAILABLE'
  | 'DB_COMMIT_UNKNOWN'
  | 'QUICK_TASK_INVALID_CAPTURE'
  | 'QUICK_TASK_INVALID_TITLE'
  | 'QUICK_TASK_IDEMPOTENCY_CONFLICT'
  | 'QUICK_TASK_EXISTING_ROW_INVALID'
  | 'QUICK_TASK_NO_AVAILABLE_WORKSPACE'
  | 'QUICK_TASK_ORDER_EXHAUSTED'
  | 'TASK_PLACEMENT_IDEMPOTENCY_CONFLICT'
  | 'TASK_PLACEMENT_IDENTITY_CONFLICT'
  | 'TASK_PLACEMENT_NOT_ALLOWED'
  | 'TASK_PLACEMENT_SOURCE_UNAVAILABLE'
  | 'TASK_PLACEMENT_TARGET_UNAVAILABLE'
  | 'TASK_PLACEMENT_SUBTREE_CHANGED'
  | 'TASK_PLACEMENT_ARCHIVED'
  | 'TASK_PLACEMENT_ASSIGNMENTS_INVALID'
  | 'TASK_PLACEMENT_TAGS_INVALID'
  | 'TASK_PLACEMENT_LINKED'
  | 'NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'REVISION_CONFLICT'
  | 'INVALID_PARENT'
  | 'CYCLE_DETECTED'
  | 'DUPLICATE_REFERENCE'
  | 'CROSS_WORKSPACE_UNSUPPORTED'
  | 'TRACKING_REFERENCE_BLOCKS_UNPLACED'
  | 'OPERATION_ID_CONFLICT'
  | 'ACTOR_CHANGED'
  | 'INVALID_FILE'
  | 'CHECKSUM_MISMATCH'
  | 'UNSUPPORTED_VERSION'
  | 'LEGACY_SCOPE_AMBIGUOUS'
  | 'TARGET_CHANGED'
  | 'CROSS_BOARD_ID_COLLISION'
  | 'OUT_OF_PACKAGE_REFERENCE'
  | 'IMPORT_ROLLED_BACK'
  | 'VERIFY_MISMATCH'
  | 'BACKEND_UNSUPPORTED';

export class KernelError extends Error {
  constructor(
    readonly code: KernelErrorCode,
    message: string,
    readonly httpStatus = 500,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'KernelError';
  }
}

export function asKernelError(error: unknown): KernelError {
  return error instanceof KernelError
    ? error
    : new KernelError('DB_UNAVAILABLE', 'Database operation failed', 503, { cause: error });
}

export function asDatabaseTimeoutError(error: unknown): KernelError {
  const kernelError = asKernelError(error);
  if (kernelError.code !== 'DB_UNAVAILABLE') return kernelError;
  const cause = kernelError.cause as { code?: string; message?: string } | undefined;
  if (cause?.code === '55P03') return new KernelError('DB_LOCK_TIMEOUT', 'Database lock wait timed out', 503, { cause });
  if (cause?.code === '57014' && cause.message === 'canceling statement due to statement timeout') {
    return new KernelError('DB_STATEMENT_TIMEOUT', 'Database statement timed out', 503, { cause });
  }
  return kernelError;
}
