import { llmTunnelRequestSchema } from '@/lib/schemas/llm';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { handleLlmTunnelAction } from '@/server/llm/runtime-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = llmTunnelRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的 LLM 隧道请求参数',
        400,
      );
    }

    const snapshot = await handleLlmTunnelAction(validated.data);
    return okJson(snapshot);
  } catch (err) {
    return handleAdapterError(err);
  }
}
