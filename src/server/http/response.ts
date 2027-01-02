import 'server-only';
import { NextResponse } from 'next/server';
import type { ApiErrorCode, ApiFailure, ApiSuccess } from '@/lib/schemas/common';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText } from '@/server/colab/redactor';
import { assertSameOrigin } from '@/server/config/origin-guard';

export function okJson<T>(data: T, status = 200): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ ok: true, data }, { status });
}

export function errorJson(
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: string,
): NextResponse<ApiFailure> {
  const safeMessage = redactSensitiveText(message);
  const safeDetails = details ? redactSensitiveText(details) : undefined;

  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message: safeMessage,
        ...(safeDetails ? { details: safeDetails } : {}),
      },
    },
    { status },
  );
}

export function guardSameOrigin(
  request: Request,
): NextResponse<ApiFailure> | null {
  const check = assertSameOrigin(request);
  if (!check.ok) {
    return errorJson('FORBIDDEN_ORIGIN', check.reason, 403);
  }
  return null;
}

export async function readJsonBody(
  request: Request,
  options: { allowEmpty?: boolean; maxBytes?: number } = {},
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse<ApiFailure> }> {
  const maxBytes = options.maxBytes ?? 1 * 1024 * 1024;
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return {
        ok: false,
        response: errorJson('INVALID_INPUT', '请求体大小超出限制', 413),
      };
    }
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    return {
      ok: false,
      response: errorJson('INVALID_INPUT', '请求体大小超出限制', 413),
    };
  }
  if (!raw.trim()) {
    if (options.allowEmpty) {
      return { ok: true, body: {} };
    }
    return {
      ok: false,
      response: errorJson('INVALID_INPUT', '请求体不能为空', 400),
    };
  }

  try {
    return { ok: true, body: JSON.parse(raw) as unknown };
  } catch {
    return {
      ok: false,
      response: errorJson('INVALID_INPUT', '请求体必须是合法 JSON', 400),
    };
  }
}

const ERROR_HTTP_STATUS: Record<ApiErrorCode, number> = {
  CLI_NOT_FOUND: 503,
  CLI_EXEC_ERROR: 502,
  UNAUTHENTICATED: 401,
  INVALID_INPUT: 400,
  SESSION_NOT_FOUND: 404,
  NOT_FOUND: 404,
  QUOTA_EXCEEDED: 429,
  TIMEOUT: 504,
  PARSE_DEGRADED: 502,
  FORBIDDEN_ORIGIN: 403,
  INTERNAL_ERROR: 500,
};

export function handleAdapterError(err: unknown): NextResponse<ApiFailure> {
  if (err instanceof ColabAdapterError) {
    const status = ERROR_HTTP_STATUS[err.code] ?? 500;
    return errorJson(err.code, err.message, status, err.details);
  }

  const rawMessage =
    err instanceof Error ? err.message : '服务端发生未知错误';
  return errorJson('INTERNAL_ERROR', rawMessage, 500);
}
