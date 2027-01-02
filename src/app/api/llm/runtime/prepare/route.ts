import {
  llmRuntimeCancelRequestSchema,
  llmRuntimePrepareRequestSchema,
} from '@/lib/schemas/llm';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import {
  cancelPrepareLlmRuntime,
  startPrepareLlmRuntime,
} from '@/server/llm/runtime-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = llmRuntimePrepareRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的 LLM 部署请求参数',
        400,
      );
    }

    const snapshot = await startPrepareLlmRuntime(validated.data);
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

    const validated = llmRuntimeCancelRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的中止部署参数',
        400,
      );
    }

    const snapshot = await cancelPrepareLlmRuntime(validated.data.sessionName, {
      closeTunnel: true,
    });
    return okJson(snapshot);
  } catch (err) {
    return handleAdapterError(err);
  }
}
