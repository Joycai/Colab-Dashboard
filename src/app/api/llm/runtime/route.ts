import { sessionNameSchema } from '@/lib/schemas/common';
import {
  errorJson,
  handleAdapterError,
  okJson,
} from '@/server/http/response';
import { getLlmRuntimeSnapshot } from '@/server/llm/runtime-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawSession = url.searchParams.get('sessionName')?.trim() ?? '';

    let sessionName: string | null = null;
    if (rawSession) {
      const valid = sessionNameSchema.safeParse(rawSession);
      if (!valid.success) {
        return errorJson(
          'INVALID_INPUT',
          valid.error.issues[0]?.message ?? '非法的实例会话名称',
          400,
        );
      }
      sessionName = valid.data;
    }

    const snapshot = await getLlmRuntimeSnapshot(sessionName);
    return okJson(snapshot);
  } catch (err) {
    return handleAdapterError(err);
  }
}
