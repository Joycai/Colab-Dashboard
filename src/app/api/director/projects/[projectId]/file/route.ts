import path from 'node:path';
import {
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
} from '@/server/director/project-store';
import { streamLocalFileResponse } from '@/server/http/file-stream';
import { errorJson, handleAdapterError } from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.obj': 'text/plain; charset=utf-8',
  '.blend': 'application/octet-stream',
  '.md': 'text/markdown; charset=utf-8',
};

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const url = new URL(request.url);
    const rel = url.searchParams.get('rel') ?? '';
    if (!rel) {
      return errorJson('INVALID_INPUT', '缺少 rel 参数', 400);
    }

    const root = await resolveProjectRoot(projectId);
    let absPath: string;
    try {
      absPath = await resolveSafeExistingProjectPath(root, rel);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return errorJson('SESSION_NOT_FOUND', '未找到项目文件', 404);
      }
      throw err;
    }

    const ext = path.extname(absPath).toLowerCase();
    const mimeType = MIME_BY_EXT[ext];
    if (!mimeType) {
      return errorJson('INVALID_INPUT', `不支持直接预览的文件类型：${ext}`, 400);
    }

    const res = await streamLocalFileResponse(request, absPath, {
      contentType: mimeType,
      cacheControl: 'private, max-age=60',
    });
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  } catch (err) {
    return handleAdapterError(err);
  }
}
