import { updateDirectorLlmConfigRequestSchema } from '@/lib/schemas/director';
import {
  readPublicDirectorLlmConfig,
  saveDirectorLlmConfig,
} from '@/server/director/flow-relay';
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
    const cfg = await readPublicDirectorLlmConfig();
    return okJson(cfg);
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function PUT(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = updateDirectorLlmConfigRequestSchema.safeParse(
      parsedBody.body,
    );
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的 LLM 配置参数',
        400,
      );
    }

    const saved = await saveDirectorLlmConfig(validated.data);
    return okJson(saved);
  } catch (err) {
    return handleAdapterError(err);
  }
}
