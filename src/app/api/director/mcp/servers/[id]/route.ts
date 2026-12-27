import { z } from 'zod';
import { updateMcpServerRequestSchema } from '@/lib/schemas/director';
import {
  deleteMcpServer,
  updateMcpServer,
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

const idSchema = z.string().uuid();

export async function PATCH(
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

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = updateMcpServerRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的更新参数',
        400,
      );
    }

    const updated = await updateMcpServer(id, validated.data);
    if (!updated) {
      return errorJson('SESSION_NOT_FOUND', '未找到指定的 MCP 服务', 404);
    }
    return okJson(updated);
  } catch (err) {
    return handleAdapterError(err);
  }
}

export async function DELETE(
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

    const removed = await deleteMcpServer(id);
    if (!removed) {
      return errorJson('SESSION_NOT_FOUND', '未找到指定的 MCP 服务', 404);
    }
    return okJson({ deleted: true });
  } catch (err) {
    return handleAdapterError(err);
  }
}
