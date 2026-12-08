import { sessionNameSchema } from '@/lib/schemas/common';
import { cancelOrDismissCreationTask } from '@/server/colab/creation-manager';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ name: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { name } = await context.params;
    const validName = sessionNameSchema.safeParse(name);
    if (!validName.success) {
      return errorJson(
        'INVALID_INPUT',
        validName.error.issues[0]?.message ?? '非法的实例会话名称',
        400,
      );
    }

    const result = cancelOrDismissCreationTask(validName.data);
    if (!result) {
      return errorJson(
        'SESSION_NOT_FOUND',
        `未找到会话 '${validName.data}' 的创建中任务`,
        404,
      );
    }

    return okJson({
      target: validName.data,
      ...result,
    });
  } catch (err) {
    return handleAdapterError(err);
  }
}
