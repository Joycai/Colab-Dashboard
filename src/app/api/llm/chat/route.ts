import { llmChatRequestSchema } from '@/lib/schemas/llm';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { runLlmChatCompletion } from '@/server/llm/runtime-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = llmChatRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的对话测试请求参数',
        400,
      );
    }

    const result = await runLlmChatCompletion(validated.data);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
