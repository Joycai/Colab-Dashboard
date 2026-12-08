import 'server-only';
import type { ApiErrorCode } from '@/lib/schemas/common';

export class ColabAdapterError extends Error {
  readonly code: ApiErrorCode;
  readonly details?: string;

  constructor(
    code: ApiErrorCode,
    message: string,
    options?: { details?: string; cause?: unknown },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = 'ColabAdapterError';
    this.code = code;
    this.details = options?.details;
  }
}
