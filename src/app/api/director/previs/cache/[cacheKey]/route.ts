import { getCachedGlbPath } from '@/server/director/blender-bridge';
import { streamLocalFileResponse } from '@/server/http/file-stream';
import { handleAdapterError } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ cacheKey: string }> },
) {
  try {
    const { cacheKey } = await context.params;
    const glbPath = getCachedGlbPath(cacheKey);
    const res = await streamLocalFileResponse(request, glbPath, {
      contentType: 'model/gltf-binary',
      cacheControl: 'private, max-age=3600',
    });
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  } catch (err) {
    return handleAdapterError(err);
  }
}
