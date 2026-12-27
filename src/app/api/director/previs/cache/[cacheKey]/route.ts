import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import { Readable } from 'node:stream';
import { getCachedGlbPath } from '@/server/director/blender-bridge';
import { errorJson, handleAdapterError } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ cacheKey: string }> },
) {
  try {
    const { cacheKey } = await context.params;
    const glbPath = getCachedGlbPath(cacheKey);
    let stat;
    try {
      stat = await fs.stat(glbPath);
    } catch {
      return errorJson('SESSION_NOT_FOUND', '未找到对应的 3D GLB 缓存文件', 404);
    }

    const nodeStream = createReadStream(glbPath);
    return new Response(Readable.toWeb(nodeStream) as ReadableStream, {
      status: 200,
      headers: {
        'Content-Type': 'model/gltf-binary',
        'Content-Length': String(stat.size),
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    return handleAdapterError(err);
  }
}
