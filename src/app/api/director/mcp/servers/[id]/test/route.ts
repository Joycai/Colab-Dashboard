import { z } from 'zod';
import { testMcpServer } from '@/server/director/mcp-manager';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const idSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return errorJson('INVALID_INPUT', '非法的 MCP 服务 ID', 400);
    }

    const result = await testMcpServer(id);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
