import fs from 'node:fs/promises';
import path from 'node:path';
import { stageDirectorAssetRequestSchema } from '@/lib/schemas/director';
import { buildProjectFileUrl } from '@/server/director/project-scanner';
import {
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
  resolveSafeProjectPath,
} from '@/server/director/project-store';
import {
  errorJson,
  guardSameOrigin,
  handleAdapterError,
  okJson,
  readJsonBody,
} from '@/server/http/response';
import {
  saveUploadedInputAsset,
  toPublicAsset,
} from '@/server/studio/asset-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function guessMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.webm') return 'video/webm';
  return 'image/png';
}

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  try {
    const { projectId } = await context.params;
    const projectRoot = await resolveProjectRoot(projectId);

    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;

    const validated = stageDirectorAssetRequestSchema.safeParse(parsedBody.body);
    if (!validated.success) {
      return errorJson(
        'INVALID_INPUT',
        validated.error.issues[0]?.message ?? '无效的素材导入参数',
        400,
      );
    }

    if (validated.data.source === 'project_file') {
      const absPath = await resolveSafeExistingProjectPath(
        projectRoot,
        validated.data.relPath,
      );
      const buffer = await fs.readFile(absPath);
      const asset = await saveUploadedInputAsset({
        buffer,
        originalFilename: path.basename(absPath),
        mimeType: guessMime(absPath),
      });
      return okJson({
        asset: toPublicAsset(asset),
        savedProjectRelPath: validated.data.relPath,
        savedProjectUrl: buildProjectFileUrl(projectId, validated.data.relPath),
      }, 201);
    }

    const base64Part = validated.data.dataUrl.slice('data:image/png;base64,'.length);
    const buffer = Buffer.from(base64Part, 'base64');
    const safeFilename = validated.data.filename
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/\.png$/i, '')
      .slice(0, 80) || 'previs_snapshot';
    const finalName = `${safeFilename}.png`;

    const asset = await saveUploadedInputAsset({
      buffer,
      originalFilename: finalName,
      mimeType: 'image/png',
    });

    let savedProjectRelPath: string | null = null;
    let savedProjectUrl: string | null = null;

    if (validated.data.saveToProjectSubdir) {
      const normalizedSubdir = validated.data.saveToProjectSubdir
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '');
      const allowedSubdir =
        normalizedSubdir.startsWith('03_previs_3d/') ||
        normalizedSubdir === '05_outputs/dailies' ||
        normalizedSubdir.startsWith('05_outputs/dailies/');
      if (!allowedSubdir) {
        return errorJson(
          'INVALID_INPUT',
          '为防止污染正式资产，仅允许保存到 03_previs_3d/ 或 05_outputs/dailies/',
          400,
        );
      }
      const relPath = `${normalizedSubdir}/${finalName}`;
      const absOut = resolveSafeProjectPath(projectRoot, relPath);
      await fs.mkdir(path.dirname(absOut), { recursive: true });
      await fs.writeFile(absOut, buffer, { mode: 0o644 });
      savedProjectRelPath = relPath;
      savedProjectUrl = buildProjectFileUrl(projectId, relPath);
    }

    return okJson(
      {
        asset: toPublicAsset(asset),
        savedProjectRelPath,
        savedProjectUrl,
      },
      201,
    );
  } catch (err) {
    return handleAdapterError(err);
  }
}
