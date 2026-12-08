import { z } from 'zod';
import { updatePresetInputSchema } from '@/lib/schemas/preset';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { deletePreset, updatePreset } from '@/server/presets/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const presetIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/, '非法的预设模板 ID');

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { id } = await context.params;
    const validId = presetIdSchema.safeParse(id);
    if (!validId.success) {
      return errorJson('INVALID_INPUT', '非法的预设模板 ID', 400);
    }

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = updatePresetInputSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '更新预设参数校验失败',
        400,
      );
    }

    const updated = await updatePreset(validId.data, validated.data);
    if (!updated) {
      return errorJson('SESSION_NOT_FOUND', '未找到指定的预设模板', 404);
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
    const validId = presetIdSchema.safeParse(id);
    if (!validId.success) {
      return errorJson('INVALID_INPUT', '非法的预设模板 ID', 400);
    }

    const deleted = await deletePreset(validId.data);
    if (!deleted) {
      return errorJson('SESSION_NOT_FOUND', '未找到指定的预设模板', 404);
    }

    return okJson({ deleted: true, id: validId.data });
  } catch (err) {
    return handleAdapterError(err);
  }
}
