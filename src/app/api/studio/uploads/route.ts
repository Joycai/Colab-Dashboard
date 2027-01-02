import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
} from '@/server/http/response';
import {
  MAX_VIDEO_UPLOAD_BYTES,
  saveUploadedInputAsset,
  toPublicAsset,
} from '@/server/studio/asset-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const declaredLength = Number(request.headers.get('content-length') ?? '');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_VIDEO_UPLOAD_BYTES + 1024 * 1024) {
      return errorJson('INVALID_INPUT', '上传文件大小不能超过 100 MB', 413);
    }
    const formData = await request.formData();
    const rawFile = formData.get('file');
    if (!rawFile || !(rawFile instanceof Blob)) {
      return errorJson('INVALID_INPUT', '请通过 file 字段上传参考图片或视频', 400);
    }
    if (rawFile.size === 0) {
      return errorJson('INVALID_INPUT', '上传文件不能为空', 400);
    }
    if (rawFile.size > MAX_VIDEO_UPLOAD_BYTES) {
      return errorJson('INVALID_INPUT', '上传文件大小不能超过 100 MB', 400);
    }

    const arrayBuffer = await rawFile.arrayBuffer();
    const filename =
      'name' in rawFile && typeof rawFile.name === 'string'
        ? rawFile.name
        : 'upload.bin';

    const rawWidth = formData.get('width');
    const rawHeight = formData.get('height');
    const rawDuration = formData.get('durationSec');
    const width =
      typeof rawWidth === 'string' && /^\d+$/.test(rawWidth)
        ? Number.parseInt(rawWidth, 10)
        : undefined;
    const height =
      typeof rawHeight === 'string' && /^\d+$/.test(rawHeight)
        ? Number.parseInt(rawHeight, 10)
        : undefined;
    const parsedDuration =
      typeof rawDuration === 'string' ? Number.parseFloat(rawDuration) : NaN;
    const durationSec =
      Number.isFinite(parsedDuration) && parsedDuration >= 0
        ? parsedDuration
        : undefined;

    const record = await saveUploadedInputAsset({
      buffer: Buffer.from(arrayBuffer),
      originalFilename: filename,
      mimeType: rawFile.type || 'application/octet-stream',
      width: width && width > 0 ? width : undefined,
      height: height && height > 0 ? height : undefined,
      durationSec,
    });

    return okJson(toPublicAsset(record), 201);
  } catch (err) {
    return handleAdapterError(err);
  }
}
