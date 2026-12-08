import { authGcpRequestSchema } from '@/lib/schemas/auth';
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

    const validated = authGcpRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? 'GCP 认证参数不合法',
        400,
      );
    }

    const result = await getColabAdapter().authSessionGcp(
      validated.data.sessionName,
    );
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
