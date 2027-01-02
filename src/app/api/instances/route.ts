import { createInstanceRequestSchema } from '@/lib/schemas/instance';
import { getColabAdapter } from '@/server/colab/adapter';
import { reconcileAndMergeCreationTasks } from '@/server/colab/creation-manager';
import { createInstanceFromRequest } from '@/server/colab/instance-service';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const liveInstances = await getColabAdapter().listInstances();
    return okJson(reconcileAndMergeCreationTasks(liveInstances));
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = createInstanceRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '创建实例参数校验失败',
        400,
      );
    }

    const { instance, statusCode } = await createInstanceFromRequest(
      validated.data,
    );
    return okJson(instance, statusCode);
  } catch (err) {
    return handleAdapterError(err);
  }
}
