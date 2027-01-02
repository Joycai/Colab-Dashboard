import { z } from 'zod';
import {
  importBufferToProjectDaily,
  importDownloadToProjectDaily,
  listRecentDownloadMedia,
} from '@/server/director/flow-relay';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import { MAX_VIDEO_UPLOAD_BYTES } from '@/server/studio/asset-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const importDownloadJsonSchema = z.object({
  projectId: z.string().min(8).max(64),
  filename: z.string().trim().min(1).max(255),
  shotId: z.string().trim().max(120).optional(),
});

export async function GET() {
  try {
    const items = await listRecentDownloadMedia(15);
    return okJson(items);
  } catch (err) {
    return handleAdapterError(err);
  }
}

const multipartMetaSchema = z.object({
  projectId: z.string().trim().min(8, '无效的 projectId').max(64),
  shotId: z.string().trim().max(120).optional(),
});

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType.includes('multipart/form-data')) {
      const declaredLength = Number(request.headers.get('content-length') ?? '');
      if (Number.isFinite(declaredLength) && declaredLength > MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024) {
        return errorJson('INVALID_INPUT', '文件大小必须在 1 字节到 100 MB 之间', 413);
      }
      const formData = await request.formData();
      const rawFile = formData.get('file');
      const rawProjectId = String(formData.get('projectId') ?? '').trim();
      const rawShotId = String(formData.get('shotId') ?? '').trim() || undefined;
      const meta = multipartMetaSchema.safeParse({
        projectId: rawProjectId,
        shotId: rawShotId,
      });
      if (!meta.success) {
        return errorJson(
          'INVALID_INPUT',
          meta.error.issues[0]?.message ?? '无效的导入参数',
          400,
        );
      }
      if (!rawFile || !(rawFile instanceof Blob)) {
        return errorJson('INVALID_INPUT', '请通过 file 字段上传视频或图片文件', 400);
      }
      if (rawFile.size === 0 || rawFile.size > MAX_VIDEO_UPLOAD_BYTES) {
        return errorJson('INVALID_INPUT', '文件大小必须在 1 字节到 100 MB 之间', 400);
      }
      const filename =
        'name' in rawFile && typeof rawFile.name === 'string'
          ? rawFile.name
          : 'flow_clip.mp4';
      const buf = Buffer.from(await rawFile.arrayBuffer());
      const saved = await importBufferToProjectDaily(
        meta.data.projectId,
        buf,
        filename,
        meta.data.shotId,
      );
      return okJson(saved, 201);
    }

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = importDownloadJsonSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的导入参数',
        400,
      );
    }

    const saved = await importDownloadToProjectDaily(
      validated.data.projectId,
      validated.data.filename,
      validated.data.shotId,
    );
    return okJson(saved, 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
