import { directorContinuationRequestSchema } from '@/lib/schemas/director';
import { generateStoryContinuation } from '@/server/director/flow-relay';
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

    const validated = directorContinuationRequestSchema.safeParse(
      parsedBody.body,
    );
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的续拍推演参数',
        400,
      );
    }

    const result = await generateStoryContinuation(validated.data);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
