import {
  studioRuntimeCancelRequestSchema,
  studioRuntimePrepareRequestSchema,
} from '@/lib/schemas/studio';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import {
  cancelPrepareRuntime,
  startPrepareRuntime,
} from '@/server/studio/runtime-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = studioRuntimePrepareRequestSchema.safeParse(
      parsedBody.body,
    );
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的部署初始化参数',
        400,
      );
    }

    const snapshot = await startPrepareRuntime(validated.data);
    return okJson(snapshot, 202);
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function DELETE(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = studioRuntimeCancelRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的中止初始化参数',
        400,
      );
    }

    const snapshot = await cancelPrepareRuntime(validated.data.sessionName, {
      closeTunnel: true,
    });
    return okJson(snapshot);
  } catch (err) {
    return handleAdapterError(err);
  }
}
