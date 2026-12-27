import { mcpCallRequestSchema } from '@/lib/schemas/director';
import { callMcpMediaTool } from '@/server/director/mcp-manager';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = mcpCallRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的 MCP 调用参数',
        400,
      );
    }

    const result = await callMcpMediaTool(validated.data);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
