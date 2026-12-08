import { authLoginRequestSchema } from '@/lib/schemas/auth';
import { getColabAdapter } from '@/server/colab/adapter';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request, { allowEmpty: true });
    if (!parsedBody.ok) return parsedBody.response;

    const raw =
      typeof parsedBody.body === 'object' && parsedBody.body !== null
        ? parsedBody.body
        : {};
    const normalized =
      'action' in raw ? raw : { ...raw, action: 'start' as const };

    const validated = authLoginRequestSchema.safeParse(normalized);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '登录请求参数不合法',
        400,
      );
    }

    const adapter = getColabAdapter();
    const payload = validated.data;

    if (payload.action === 'start') {
      const result = await adapter.startLogin();
      return okJson(result);
    }

    if (payload.action === 'submit') {
      const result = await adapter.submitLoginCode(payload.loginId, payload.code);
      return okJson(result);
    }

    const result = await adapter.cancelLogin(payload.loginId);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
