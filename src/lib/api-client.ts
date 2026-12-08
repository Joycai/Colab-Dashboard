import type { ApiErrorPayload, ApiResponse } from '@/lib/schemas/common';

export class ApiClientError extends Error {
  readonly code: ApiErrorPayload['code'];
  readonly details?: string;
  readonly status: number;

  constructor(payload: ApiErrorPayload, status: number) {
    super(payload.message);
    this.name = 'ApiClientError';
    this.code = payload.code;
    this.details = payload.details;
    this.status = status;
  }
}

export async function apiRequest<T>(
  input: string,
  init?: RequestInit,
): Promise<T> {
  const isFormData =
    typeof FormData !== 'undefined' && init?.body instanceof FormData;

  const headers = new Headers(init?.headers);
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(input, {
    ...init,
    headers,
    cache: 'no-store',
  });

  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(
      {
        code: 'INTERNAL_ERROR',
        message: `服务端返回了非 JSON 响应（HTTP ${response.status}）`,
      },
      response.status,
    );
  }

  if (!response.ok || !parsed.ok) {
    if (parsed && !parsed.ok) {
      throw new ApiClientError(parsed.error, response.status);
    }
    throw new ApiClientError(
      {
        code: 'INTERNAL_ERROR',
        message: `请求失败（HTTP ${response.status}）`,
      },
      response.status,
    );
  }

  return parsed.data;
}

export function formatLocalTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
