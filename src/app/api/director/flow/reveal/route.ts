import { revealFilesRequestSchema } from '@/lib/schemas/director';
import { revealAssetsInFinder } from '@/server/director/flow-relay';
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

    const validated = revealFilesRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的定位参数',
        400,
      );
    }

    const res = await revealAssetsInFinder(validated.data);
    return okJson(res);
  } catch (err) {
    return handleAdapterError(err);
  }
}
