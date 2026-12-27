import { saveDirectorDailyRequestSchema } from '@/lib/schemas/director';
import { copyStudioAssetToProjectDaily } from '@/server/director/mcp-manager';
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
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = saveDirectorDailyRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的归档参数',
        400,
      );
    }

    const saved = await copyStudioAssetToProjectDaily({
      projectId,
      assetId: validated.data.assetId,
      shotId: validated.data.shotId,
      label: validated.data.label,
    });
    return okJson(saved, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
