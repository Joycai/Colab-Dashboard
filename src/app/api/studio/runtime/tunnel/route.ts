import { studioTunnelRequestSchema } from '@/lib/schemas/studio';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import {
  closeStudioTunnel,
  ensureStudioTunnel,
} from '@/server/studio/tunnel-manager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = studioTunnelRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的隧道请求参数',
        400,
      );
    }

    const tunnel = await ensureStudioTunnel(validated.data.sessionName);
    return okJson(tunnel);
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

    const validated = studioTunnelRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的隧道关闭参数',
        400,
      );
    }

    const closed = closeStudioTunnel(validated.data.sessionName);
    return okJson({ closed, sessionName: validated.data.sessionName });
  } catch (err) {
    return handleAdapterError(err);
  }
}
