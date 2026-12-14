import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { z } from 'zod';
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

    const stat = await fs.stat(found.absolutePath);
    const totalSize = stat.size;
    const url = new URL(request.url);
    const forceDownload = url.searchParams.get('download') === '1';

    const commonHeaders: Record<string, string> = {
      'Content-Type': found.asset.mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };

    if (forceDownload) {
      commonHeaders['Content-Disposition'] =
        `attachment; filename="${safeContentDispositionFilename(found.asset.filename)}"`;
    }

    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        return new Response(null, {
          status: 416,
          headers: {
            'Content-Range': `bytes */${totalSize}`,
          },
        });
      }

      const startRaw = match[1];
      const endRaw = match[2];
      let start = startRaw ? Number.parseInt(startRaw, 10) : 0;
      let end = endRaw ? Number.parseInt(endRaw, 10) : totalSize - 1;

      if (!startRaw && endRaw) {
        // Suffix range bytes=-N
        const suffixLen = Number.parseInt(endRaw, 10);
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
          headers: {
            'Content-Range': `bytes */${totalSize}`,
          },
        });
      }

      end = Math.min(end, totalSize - 1);
      const chunkLength = end - start + 1;
      const nodeStream = createReadStream(found.absolutePath, { start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;

      return new Response(webStream, {
        status: 206,
        headers: {
          ...commonHeaders,
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Content-Length': String(chunkLength),
        },
      });
    }

    const nodeStream = createReadStream(found.absolutePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    return new Response(webStream, {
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
