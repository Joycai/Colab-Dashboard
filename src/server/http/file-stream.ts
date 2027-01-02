import 'server-only';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import { Readable } from 'node:stream';
import { errorJson } from '@/server/http/response';

export interface StreamFileOptions {
  contentType: string;
  cacheControl?: string;
  contentDisposition?: string;
  allowRanges?: boolean;
}

function parseSingleByteRange(
  rangeHeader: string,
  totalSize: number,
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  if (!rawStart) {
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    const start = Math.max(0, totalSize - suffixLength);
    return { start, end: Math.max(0, totalSize - 1) };
  }

  const start = Number.parseInt(rawStart, 10);
  if (!Number.isFinite(start) || start < 0 || start >= totalSize) {
    return null;
  }

  const end = rawEnd
    ? Math.min(Number.parseInt(rawEnd, 10), totalSize - 1)
    : totalSize - 1;

  if (!Number.isFinite(end) || end < start) {
    return null;
  }

  return { start, end };
}

/**
 * Streams a local file over HTTP with strict `stat.isFile()` checking and
 * RFC-compliant single-range `206 Partial Content` / `416` handling.
 */
export async function streamLocalFileResponse(
  request: Request,
  absPath: string,
  options: StreamFileOptions,
): Promise<Response> {
  let stat;
  try {
    stat = await fs.stat(absPath);
  } catch {
    return errorJson('NOT_FOUND', '找不到目标文件', 404);
  }

  if (!stat.isFile()) {
    return errorJson('INVALID_INPUT', '目标路径不是有效文件', 400);
  }

  const totalSize = stat.size;
  const headers: Record<string, string> = {
    'Content-Type': options.contentType,
    'Cache-Control': options.cacheControl ?? 'private, max-age=60',
    'Accept-Ranges': options.allowRanges === false ? 'none' : 'bytes',
  };
  if (options.contentDisposition) {
    headers['Content-Disposition'] = options.contentDisposition;
  }

  const rangeHeader = request.headers.get('range');
  if (options.allowRanges !== false && rangeHeader && totalSize > 0) {
    const parsed = parseSingleByteRange(rangeHeader, totalSize);
    if (!parsed) {
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${totalSize}`,
        },
      });
    }

    const { start, end } = parsed;
    const chunkSize = end - start + 1;
    const nodeStream = createReadStream(absPath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 206,
      headers: {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Content-Length': String(chunkSize),
      },
    });
  }

  const nodeStream = createReadStream(absPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  return new Response(webStream, {
    status: 200,
    headers: {
      ...headers,
      'Content-Length': String(totalSize),
    },
  });
}
