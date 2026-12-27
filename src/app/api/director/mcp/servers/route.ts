import { createMcpServerRequestSchema } from '@/lib/schemas/director';
import {
  createMcpServer,
  listPublicMcpServers,
} from '@/server/director/mcp-store';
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
    const servers = await listPublicMcpServers();
    return okJson(servers);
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

    const validated = createMcpServerRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的 MCP 服务配置',
        400,
      );
    }

    const created = await createMcpServer(validated.data);
    return okJson(created, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
