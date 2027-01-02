import { z } from 'zod';
import { streamLocalFileResponse } from '@/server/http/file-stream';
import { errorJson, handleAdapterError } from '@/server/http/response';
import { getAssetWithAbsolutePath } from '@/server/studio/asset-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const assetIdSchema = z.string().uuid();

function safeContentDispositionFilename(filename: string): string {
  const cleaned = filename.replace(/[^\w.\-]+/g, '_');
  return cleaned || 'download.bin';
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!assetIdSchema.safeParse(id).success) {
      return errorJson('INVALID_INPUT', '非法的资产 ID', 400);
    }

    const found = await getAssetWithAbsolutePath(id);
    if (!found) {
      return errorJson('SESSION_NOT_FOUND', '未找到对应的媒体文件', 404);
    }

    const url = new URL(request.url);
    const forceDownload = url.searchParams.get('download') === '1';

    const res = await streamLocalFileResponse(request, found.absolutePath, {
      contentType: found.asset.mimeType,
      cacheControl: 'private, max-age=3600',
      contentDisposition: forceDownload
        ? `attachment; filename="${safeContentDispositionFilename(found.asset.filename)}"`
        : undefined,
    });
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  } catch (err) {
    return handleAdapterError(err);
  }
}
