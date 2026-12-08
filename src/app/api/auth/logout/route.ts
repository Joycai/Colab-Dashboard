import { authLogoutRequestSchema } from '@/lib/schemas/auth';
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
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = authLogoutRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '退出登录需要显式确认',
        400,
      );
    }

    const result = await getColabAdapter().logout();
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
