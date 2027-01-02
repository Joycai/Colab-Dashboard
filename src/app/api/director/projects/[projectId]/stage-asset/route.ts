import { stageDirectorAssetRequestSchema } from '@/lib/schemas/director';
import { stageDirectorAsset } from '@/server/director/asset-staging';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { projectId } = await context.params;
    const parsedBody = await readJsonBody(request, { maxBytes: 36 * 1024 * 1024 });
    if (!parsedBody.ok) return parsedBody.response;

    const validated = stageDirectorAssetRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的素材导入参数',
        400,
      );
    }

    const result = await stageDirectorAsset(projectId, validated.data);
    return okJson(result, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
