import { sessionNameSchema } from '@/lib/schemas/common';
import { deleteInstanceRequestSchema } from '@/lib/schemas/instance';
import { getColabAdapter } from '@/server/colab/adapter';
import { getCreationTaskAsInstance } from '@/server/colab/creation-manager';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { cleanupSessionLlmResources } from '@/server/llm/runtime-orchestrator';
import { cleanupSessionStudioResources } from '@/server/studio/runtime-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ name: string }> },
) {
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

    const adapter = getColabAdapter();
    const instance = await adapter.getInstanceStatus(validName.data);
    if (!instance) {
      const taskInstance = getCreationTaskAsInstance(validName.data);
      if (taskInstance) {
        return okJson({
          ...taskInstance,
          connectUrl: null,
        });
      }
      return errorJson(
        'SESSION_NOT_FOUND',
        `未找到名为 '${validName.data}' 的运行中实例`,
        404,
      );
    }

    const connectUrl =
      instance.sessionName !== '?'
        ? await adapter.getInstanceUrl(instance.sessionName).catch(() => null)
        : null;

    return okJson({
      ...instance,
      connectUrl,
    });
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function DELETE(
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

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = deleteInstanceRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '销毁实例需要显式确认',
        400,
      );
    }

    try {
      await getColabAdapter().stopInstance(validName.data);
    } catch (err) {
      // Even if remote session already expired, tear down local tunnels/prepare tasks.
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: string }).code === 'SESSION_NOT_FOUND'
      ) {
        cleanupSessionStudioResources(validName.data);
        cleanupSessionLlmResources(validName.data);
      }
      throw err;
    }
    cleanupSessionStudioResources(validName.data);
    cleanupSessionLlmResources(validName.data);
    return okJson({ stopped: true, target: validName.data });
  } catch (err) {
    return handleAdapterError(err);
  }
}
