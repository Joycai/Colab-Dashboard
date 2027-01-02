import { z } from 'zod';

export const SESSION_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export const sessionNameSchema = z
  .string()
  .trim()
  .regex(
    SESSION_NAME_REGEX,
    '会话名必须以字母或数字开头，仅允许字母、数字、下划线或连字符，最长 64 个字符',
  );

export const GPU_MODELS = ['T4', 'L4', 'G4', 'A100', 'H100'] as const;
export const TPU_MODELS = ['V5E1', 'V6E1'] as const;

export const gpuModelSchema = z.enum(GPU_MODELS);
export const tpuModelSchema = z.enum(TPU_MODELS);
export const acceleratorTypeSchema = z.enum(['cpu', 'gpu', 'tpu']);

export type AcceleratorType = z.infer<typeof acceleratorTypeSchema>;
export type GpuModel = z.infer<typeof gpuModelSchema>;
export type TpuModel = z.infer<typeof tpuModelSchema>;

export const apiErrorCodeSchema = z.enum([
  'CLI_NOT_FOUND',
  'CLI_EXEC_ERROR',
  'UNAUTHENTICATED',
  'INVALID_INPUT',
  'SESSION_NOT_FOUND',
  'NOT_FOUND',
  'QUOTA_EXCEEDED',
  'TIMEOUT',
  'PARSE_DEGRADED',
  'FORBIDDEN_ORIGIN',
  'INTERNAL_ERROR',
]);

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiErrorPayload {
  code: ApiErrorCode;
  message: string;
  details?: string;
}

export interface ApiFailure {
  ok: false;
  error: ApiErrorPayload;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
