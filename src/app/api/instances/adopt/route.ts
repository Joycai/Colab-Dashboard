import { adoptInstanceRequestSchema } from '@/lib/schemas/instance';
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

    const validated = adoptInstanceRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '接管实例参数校验失败',
        400,
      );
    }

    const adopted = await getColabAdapter().adoptInstance(validated.data);
    return okJson(adopted, 200);
  } catch (err) {
    return handleAdapterError(err);
  }
}
