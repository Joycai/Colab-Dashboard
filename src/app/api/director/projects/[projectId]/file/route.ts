import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
} from '@/server/director/project-store';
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

    const stat = await fs.stat(absPath);
    if (!stat.isFile()) {
      return errorJson('INVALID_INPUT', '目标路径不是文件', 400);
    }
    const totalSize = stat.size;
    const commonHeaders: Record<string, string> = {
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    };

    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }
      let start = match[1] ? Number.parseInt(match[1], 10) : 0;
      let end = match[2] ? Number.parseInt(match[2], 10) : totalSize - 1;
      if (!match[1] && match[2]) {
        const suffixLen = Number.parseInt(match[2], 10);
        start = Math.max(0, totalSize - suffixLen);
        end = totalSize - 1;
      }
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        start >= totalSize ||
        end < start
      ) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }
      end = Math.min(end, totalSize - 1);
      const nodeStream = createReadStream(absPath, { start, end });
      return new Response(Readable.toWeb(nodeStream) as ReadableStream, {
        status: 206,
        headers: {
          ...commonHeaders,
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Content-Length': String(end - start + 1),
        },
      });
    }

    const nodeStream = createReadStream(absPath);
    return new Response(Readable.toWeb(nodeStream) as ReadableStream, {
      status: 200,
      headers: {
        ...commonHeaders,
        'Content-Length': String(totalSize),
      },
    });
  } catch (err) {
    return handleAdapterError(err);
  }
}
