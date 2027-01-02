import { z } from 'zod';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';
import {
  deleteJobRecord,
  getPublicJobById,
} from '@/server/studio/asset-store';
import { cancelStudioJob } from '@/server/studio/job-runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const jobIdSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!jobIdSchema.safeParse(id).success) {
      return errorJson('INVALID_INPUT', '非法的任务 ID', 400);
    }
    const job = await getPublicJobById(id);
    if (!job) {
      return errorJson('SESSION_NOT_FOUND', '未找到对应的生成任务', 404);
    }
    return okJson(job);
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
    if (!jobIdSchema.safeParse(id).success) {
      return errorJson('INVALID_INPUT', '非法的任务 ID', 400);
    }

    const url = new URL(request.url);
    const modeParam = z
      .enum(['cancel', 'remove'])
      .default('remove')
      .safeParse(url.searchParams.get('mode') ?? undefined);
    if (!modeParam.success) {
      return errorJson(
        'INVALID_INPUT',
        'mode 参数仅支持 cancel 或 remove',
        400,
      );
    }
    const mode = modeParam.data;

    await cancelStudioJob(id);
    if (mode === 'cancel') {
      const updated = await getPublicJobById(id);
      if (!updated) {
        return errorJson('SESSION_NOT_FOUND', '未找到对应的生成任务', 404);
      }
      return okJson({ cancelled: true, deleted: false, job: updated });
    }

    const deleted = await deleteJobRecord(id);
    if (!deleted) {
      return errorJson('SESSION_NOT_FOUND', '未找到对应的生成任务', 404);
    }

    return okJson({ cancelled: true, deleted: true, id });
  } catch (err) {
    return handleAdapterError(err);
  }
}
