import { studioDriveMountRequestSchema } from '@/lib/schemas/studio';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import {
  cancelDriveMount,
  confirmDriveMount,
  startDriveMount,
} from '@/server/runtime/drive-mount-manager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = studioDriveMountRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '非法的 Drive 挂载请求',
        400,
      );
    }

    const { action, sessionName, mountId } = validated.data;
    if (action === 'start') {
      const result = await startDriveMount(sessionName!);
      return okJson(result);
    }
    if (action === 'confirm') {
      const result = await confirmDriveMount(mountId!);
      return okJson(result);
    }
    const result = await cancelDriveMount(mountId);
    return okJson(result);
  } catch (err) {
    return handleAdapterError(err);
  }
}
