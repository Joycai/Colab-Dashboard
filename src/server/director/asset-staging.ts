import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import type { stageDirectorAssetRequestSchema } from '@/lib/schemas/director';
type StageDirectorAssetRequest = z.infer<typeof stageDirectorAssetRequestSchema>;
import type { PublicStudioAsset } from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { writeFileAtomic } from '@/server/fs/atomic-json-store';
import {
  MAX_VIDEO_UPLOAD_BYTES,
  saveUploadedInputAsset,
  toPublicAsset,
} from '@/server/studio/asset-store';
import { isPngBuffer } from '@/server/studio/media-sniff';
import { buildProjectFileUrl } from './project-scanner';
import {
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
  resolveSafeWritableProjectPath,
} from './project-store';

function guessMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.webm') return 'video/webm';
  return 'image/png';
}

export interface StagedDirectorAssetResult {
  asset: PublicStudioAsset;
  savedProjectRelPath: string | null;
  savedProjectUrl: string | null;
}

/**
 * Stages a project file or base64 PNG previs snapshot into Studio's asset store,
 * optionally persisting snapshots atomically inside `03_previs_3d/` or `05_outputs/dailies/`.
 */
export async function stageDirectorAsset(
  projectId: string,
  input: StageDirectorAssetRequest,
  dataDir?: string,
): Promise<StagedDirectorAssetResult> {
  const projectRoot = await resolveProjectRoot(projectId, dataDir);

  if (input.source === 'project_file') {
    const absPath = await resolveSafeExistingProjectPath(projectRoot, input.relPath);
    const stat = await fs.stat(absPath);
    if (!stat.isFile()) {
      throw new ColabAdapterError('INVALID_INPUT', '所选路径不是有效文件');
    }
    if (stat.size === 0 || stat.size > MAX_VIDEO_UPLOAD_BYTES) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        `文件大小超出允许范围（最大 ${Math.round(MAX_VIDEO_UPLOAD_BYTES / (1024 * 1024))} MB）`,
      );
    }
    const buffer = await fs.readFile(absPath);
    const asset = await saveUploadedInputAsset(
      {
        buffer,
        originalFilename: path.basename(absPath),
        mimeType: guessMime(absPath),
      },
      dataDir,
    );
    return {
      asset: toPublicAsset(asset),
      savedProjectRelPath: input.relPath,
      savedProjectUrl: buildProjectFileUrl(projectId, input.relPath),
    };
  }

  const base64Part = input.dataUrl.slice('data:image/png;base64,'.length);
  const buffer = Buffer.from(base64Part, 'base64');
  if (!isPngBuffer(buffer)) {
    throw new ColabAdapterError('INVALID_INPUT', '预演截图必须是有效的 PNG 图片');
  }

  const safeFilename =
    input.filename
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/\.png$/i, '')
      .slice(0, 80) || 'previs_snapshot';
  const finalName = `${safeFilename}.png`;

  const asset = await saveUploadedInputAsset(
    {
      buffer,
      originalFilename: finalName,
      mimeType: 'image/png',
    },
    dataDir,
  );

  let savedProjectRelPath: string | null = null;
  let savedProjectUrl: string | null = null;

  if (input.saveToProjectSubdir) {
    const normalizedSubdir = input.saveToProjectSubdir
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '');
    const allowedSubdir =
      normalizedSubdir.startsWith('03_previs_3d/') ||
      normalizedSubdir === '05_outputs/dailies' ||
      normalizedSubdir.startsWith('05_outputs/dailies/');
    if (!allowedSubdir) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        '为防止污染正式资产，仅允许保存到 03_previs_3d/ 或 05_outputs/dailies/',
      );
    }
    const relPath = `${normalizedSubdir}/${finalName}`;
    const absOut = await resolveSafeWritableProjectPath(projectRoot, relPath);
    await writeFileAtomic(absOut, buffer, { mode: 0o644 });
    savedProjectRelPath = relPath;
    savedProjectUrl = buildProjectFileUrl(projectId, relPath);
  }

  return {
    asset: toPublicAsset(asset),
    savedProjectRelPath,
    savedProjectUrl,
  };
}
