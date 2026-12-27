import { convertBlendRequestSchema } from '@/lib/schemas/director';
import { convertBlendToGlb } from '@/server/director/blender-bridge';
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

    const validated = convertBlendRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的 .blend 文件路径',
        400,
      );
    }

    const result = await convertBlendToGlb(projectId, validated.data.relPath);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
