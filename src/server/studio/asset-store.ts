import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  type PublicStudioAsset,
  type PublicStudioJob,
  type StudioAssetKind,
  type StudioAssetRecord,
  type StudioJobRecord,
  type StudioModality,
  type StudioStoreFile,
  studioStoreFileSchema,
} from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { getServerEnv } from '@/server/config/env';

export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MiB
export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MiB

const TERMINAL_JOB_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);

interface JobLiveProgress {
  elapsedSec?: number;
  progressText?: string;
  updatedAt: string;
}

const globalForLiveProgress = globalThis as typeof globalThis & {
  __colabDashboardStudioLiveProgress?: Map<string, JobLiveProgress>;
};

function getLiveProgressStore(): Map<string, JobLiveProgress> {
  if (!globalForLiveProgress.__colabDashboardStudioLiveProgress) {
    globalForLiveProgress.__colabDashboardStudioLiveProgress = new Map();
  }
  return globalForLiveProgress.__colabDashboardStudioLiveProgress;
}

export function setJobLiveProgress(
  jobId: string,
  progress: { elapsedSec?: number; progressText?: string; updatedAt?: string },
): void {
  if (!uuidSchema.safeParse(jobId).success) {
    return;
  }
  const store = getLiveProgressStore();
  const prev = store.get(jobId);
  store.set(jobId, {
    elapsedSec: progress.elapsedSec ?? prev?.elapsedSec,
    progressText: progress.progressText ?? prev?.progressText,
    updatedAt: progress.updatedAt ?? new Date().toISOString(),
  });
}

export function clearJobLiveProgress(jobId: string): void {
  getLiveProgressStore().delete(jobId);
}

const uuidSchema = z.string().uuid();

function getStudioRootDir(dataDir?: string): string {
  const resolved = dataDir ?? getServerEnv().dataDir;
  return path.resolve(resolved, 'studio');
}

function getJobsFilePath(dataDir?: string): string {
  return path.join(getStudioRootDir(dataDir), 'jobs.json');
}

// Serialize concurrent writes to jobs.json within this process.
let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueStoreTask<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.catch(() => undefined);
  return run;
}

function detectMediaFormat(
  buffer: Buffer,
  declaredMime: string,
): { kind: StudioAssetKind; mimeType: string; ext: string } | null {
  if (buffer.length >= 8) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { kind: 'image', mimeType: 'image/png', ext: 'png' };
    }
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { kind: 'image', mimeType: 'image/jpeg', ext: 'jpg' };
    }
    // WEBP: RIFF....WEBP
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { kind: 'image', mimeType: 'image/webp', ext: 'webp' };
    }
  }

  // MP4 / MOV ISO BMFF: [4-byte size]['ftyp'][4-byte brand]
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp'
  ) {
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    const normalizedMime = declaredMime.trim().toLowerCase();
    if (brand.startsWith('qt') || normalizedMime === 'video/quicktime') {
      return { kind: 'video', mimeType: 'video/quicktime', ext: 'mov' };
    }
    return { kind: 'video', mimeType: 'video/mp4', ext: 'mp4' };
  }

  // WebM (EBML header: 1A 45 DF A3)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { kind: 'video', mimeType: 'video/webm', ext: 'webm' };
  }

  return null;
}

function sanitizeFilename(rawName: string, fallbackExt: string): string {
  const base = path.basename(rawName || '').replace(/[^\w.\-]+/g, '_');
  if (!base || base === '.' || base === '..') {
    return `asset.${fallbackExt}`;
  }
  return base.slice(0, 120);
}

async function readStoreUnsafe(dataDir?: string): Promise<StudioStoreFile> {
  const filePath = getJobsFilePath(dataDir);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const validated = studioStoreFileSchema.safeParse(parsed);
    if (!validated.success) {
      throw new ColabAdapterError(
        'INTERNAL_ERROR',
        '本地 studio/jobs.json 格式校验失败',
      );
    }
    return validated.data;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        schemaVersion: 1,
        assets: [],
        jobs: [],
      };
    }
    throw err;
  }
}

async function writeStoreUnsafe(
  store: StudioStoreFile,
  dataDir?: string,
): Promise<StudioStoreFile> {
  const studioDir = getStudioRootDir(dataDir);
  await fs.mkdir(studioDir, { recursive: true });
  const filePath = getJobsFilePath(dataDir);
  const validated = studioStoreFileSchema.parse(store);
  const tmpPath = path.join(
    studioDir,
    `.jobs.${process.pid}.${randomUUID()}.tmp`,
  );

  try {
    await fs.writeFile(
      tmpPath,
      `${JSON.stringify(validated, null, 2)}\n`,
      { encoding: 'utf8', mode: 0o600 },
    );
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }

  return validated;
}

export function resolveSafeStudioPath(
  relativePath: string,
  dataDir?: string,
): string {
  const root = getStudioRootDir(dataDir);
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的本地资产路径');
  }
  return resolved;
}

export function toPublicAsset(asset: StudioAssetRecord): PublicStudioAsset {
  const { relativePath: _rel, ...rest } = asset;
  void _rel;
  return {
    ...rest,
    url: `/api/studio/assets/${asset.id}`,
  };
}

export function toPublicJob(
  job: StudioJobRecord,
  assetMap: Map<string, StudioAssetRecord>,
): PublicStudioJob {
  const { inputAssetIds, outputAssetIds, ...rest } = job;
  const live = !TERMINAL_JOB_STATUSES.has(job.status)
    ? getLiveProgressStore().get(job.id)
    : undefined;
  return {
    ...rest,
    ...(live
      ? {
          ...(live.elapsedSec !== undefined
            ? { elapsedSec: live.elapsedSec }
            : {}),
          ...(live.progressText !== undefined
            ? { progressText: live.progressText }
            : {}),
          updatedAt:
            live.updatedAt > job.updatedAt ? live.updatedAt : job.updatedAt,
        }
      : {}),
    inputAssets: inputAssetIds
      .map((id) => assetMap.get(id))
      .filter((item): item is StudioAssetRecord => Boolean(item))
      .map(toPublicAsset),
    outputAssets: outputAssetIds
      .map((id) => assetMap.get(id))
      .filter((item): item is StudioAssetRecord => Boolean(item))
      .map(toPublicAsset),
  };
}

export async function saveUploadedInputAsset(
  input: {
    buffer: Buffer;
    originalFilename: string;
    mimeType: string;
    width?: number;
    height?: number;
    durationSec?: number;
  },
  dataDir?: string,
): Promise<StudioAssetRecord> {
  if (input.buffer.length === 0) {
    throw new ColabAdapterError('INVALID_INPUT', '上传文件不能为空');
  }
  if (input.buffer.length > MAX_VIDEO_UPLOAD_BYTES) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '上传文件大小不能超过 100 MB',
    );
  }

  const detected = detectMediaFormat(input.buffer, input.mimeType);
  if (!detected) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '仅支持 PNG/JPEG/WebP 图片或 MP4/MOV/WebM 参考视频',
    );
  }

  if (detected.kind === 'image' && input.buffer.length > MAX_IMAGE_UPLOAD_BYTES) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '上传图片大小不能超过 15 MB',
    );
  }

  const assetId = randomUUID();
  const safeName = sanitizeFilename(input.originalFilename, detected.ext);
  const relativePath = path.join('inputs', `${assetId}.${detected.ext}`);
  const absPath = resolveSafeStudioPath(relativePath, dataDir);

  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, input.buffer, { mode: 0o600 });

  const record: StudioAssetRecord = {
    id: assetId,
    role: 'input',
    kind: detected.kind,
    filename: safeName,
    mimeType: detected.mimeType,
    sizeBytes: input.buffer.length,
    relativePath,
    width: input.width,
    height: input.height,
    ...(input.durationSec !== undefined
      ? { durationSec: input.durationSec }
      : {}),
    createdAt: new Date().toISOString(),
  };

  await enqueueStoreTask(async () => {
    const store = await readStoreUnsafe(dataDir);
    store.assets.push(record);
    await writeStoreUnsafe(store, dataDir);
  });

  return record;
}

export async function saveOutputAsset(
  input: {
    jobId: string;
    buffer: Buffer;
    filename: string;
    mimeType: string;
    kind: StudioAssetKind;
    width?: number;
    height?: number;
    durationSec?: number;
    fps?: number;
    hasAudio?: boolean;
  },
  dataDir?: string,
): Promise<StudioAssetRecord> {
  if (!uuidSchema.safeParse(input.jobId).success) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的任务 ID');
  }

  const assetId = randomUUID();
  const fallbackExt = input.kind === 'video' ? 'mp4' : 'png';
  const safeName = sanitizeFilename(input.filename, fallbackExt);
  const relativePath = path.join('outputs', input.jobId, `${assetId}-${safeName}`);
  const absPath = resolveSafeStudioPath(relativePath, dataDir);

  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, input.buffer, { mode: 0o600 });

  const record: StudioAssetRecord = {
    id: assetId,
    role: 'output',
    kind: input.kind,
    filename: safeName,
    mimeType: input.mimeType,
    sizeBytes: input.buffer.length,
    relativePath,
    width: input.width,
    height: input.height,
    durationSec: input.durationSec,
    fps: input.fps,
    hasAudio: input.hasAudio,
    createdAt: new Date().toISOString(),
  };

  await enqueueStoreTask(async () => {
    const store = await readStoreUnsafe(dataDir);
    store.assets.push(record);
    await writeStoreUnsafe(store, dataDir);
  });

  return record;
}

export async function getAssetById(
  assetId: string,
  dataDir?: string,
): Promise<StudioAssetRecord | null> {
  if (!uuidSchema.safeParse(assetId).success) {
    return null;
  }
  const store = await readStoreUnsafe(dataDir);
  return store.assets.find((item) => item.id === assetId) ?? null;
}

export async function getAssetWithAbsolutePath(
  assetId: string,
  dataDir?: string,
): Promise<{ asset: StudioAssetRecord; absolutePath: string } | null> {
  const asset = await getAssetById(assetId, dataDir);
  if (!asset) {
    return null;
  }
  const absolutePath = resolveSafeStudioPath(asset.relativePath, dataDir);
  try {
    await fs.access(absolutePath);
    return { asset, absolutePath };
  } catch {
    return null;
  }
}

export async function getAssetsByIds(
  assetIds: string[],
  dataDir?: string,
): Promise<StudioAssetRecord[]> {
  const store = await readStoreUnsafe(dataDir);
  const byId = new Map(store.assets.map((item) => [item.id, item]));
  return assetIds
    .map((id) => byId.get(id))
    .filter((item): item is StudioAssetRecord => Boolean(item));
}

export async function createJobRecord(
  job: StudioJobRecord,
  dataDir?: string,
): Promise<PublicStudioJob> {
  return enqueueStoreTask(async () => {
    const store = await readStoreUnsafe(dataDir);
    store.jobs.unshift(job);
    await writeStoreUnsafe(store, dataDir);
    const assetMap = new Map(store.assets.map((item) => [item.id, item]));
    return toPublicJob(job, assetMap);
  });
}

export async function updateJobRecord(
  jobId: string,
  updater: (current: StudioJobRecord) => StudioJobRecord,
  dataDir?: string,
): Promise<PublicStudioJob | null> {
  if (!uuidSchema.safeParse(jobId).success) {
    return null;
  }
  return enqueueStoreTask(async () => {
    const store = await readStoreUnsafe(dataDir);
    const index = store.jobs.findIndex((item) => item.id === jobId);
    if (index === -1) {
      return null;
    }
    const updated = updater(store.jobs[index]);
    store.jobs[index] = updated;
    if (TERMINAL_JOB_STATUSES.has(updated.status)) {
      clearJobLiveProgress(jobId);
    }
    await writeStoreUnsafe(store, dataDir);
    const assetMap = new Map(store.assets.map((item) => [item.id, item]));
    return toPublicJob(updated, assetMap);
  });
}

export async function listPublicJobs(
  options: { modality?: StudioModality; limit?: number } = {},
  dataDir?: string,
): Promise<PublicStudioJob[]> {
  const store = await readStoreUnsafe(dataDir);
  const assetMap = new Map(store.assets.map((item) => [item.id, item]));
  const filtered = options.modality
    ? store.jobs.filter((job) => job.modality === options.modality)
    : store.jobs;
  const sorted = [...filtered].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const sliced =
    options.limit && options.limit > 0 ? sorted.slice(0, options.limit) : sorted;
  return sliced.map((job) => toPublicJob(job, assetMap));
}

export async function getPublicJobById(
  jobId: string,
  dataDir?: string,
): Promise<PublicStudioJob | null> {
  if (!uuidSchema.safeParse(jobId).success) {
    return null;
  }
  const store = await readStoreUnsafe(dataDir);
  const job = store.jobs.find((item) => item.id === jobId);
  if (!job) {
    return null;
  }
  const assetMap = new Map(store.assets.map((item) => [item.id, item]));
  return toPublicJob(job, assetMap);
}

export async function getRawJobById(
  jobId: string,
  dataDir?: string,
): Promise<StudioJobRecord | null> {
  if (!uuidSchema.safeParse(jobId).success) {
    return null;
  }
  const store = await readStoreUnsafe(dataDir);
  return store.jobs.find((item) => item.id === jobId) ?? null;
}

export async function deleteJobRecord(
  jobId: string,
  dataDir?: string,
): Promise<boolean> {
  if (!uuidSchema.safeParse(jobId).success) {
    return false;
  }

  const deletedOutputsDir = resolveSafeStudioPath(
    path.join('outputs', jobId),
    dataDir,
  );

  const removed = await enqueueStoreTask(async () => {
    const store = await readStoreUnsafe(dataDir);
    const target = store.jobs.find((item) => item.id === jobId);
    if (!target) {
      return false;
    }

    const remainingJobs = store.jobs.filter((item) => item.id !== jobId);
    const referencedInputIds = new Set(
      remainingJobs.flatMap((job) => job.inputAssetIds),
    );
    const outputIdsToDrop = new Set(target.outputAssetIds);
    const removableInputAssets = store.assets.filter(
      (asset) =>
        asset.role === 'input' &&
        target.inputAssetIds.includes(asset.id) &&
        !referencedInputIds.has(asset.id),
    );
    const inputIdsToDrop = new Set(removableInputAssets.map((a) => a.id));

    for (const asset of removableInputAssets) {
      const absInput = resolveSafeStudioPath(asset.relativePath, dataDir);
      await fs.rm(absInput, { force: true }).catch(() => undefined);
    }

    store.jobs = remainingJobs;
    store.assets = store.assets.filter(
      (asset) =>
        !outputIdsToDrop.has(asset.id) && !inputIdsToDrop.has(asset.id),
    );
    await writeStoreUnsafe(store, dataDir);
    return true;
  });

  if (removed) {
    clearJobLiveProgress(jobId);
    await fs
      .rm(deletedOutputsDir, { recursive: true, force: true })
      .catch(() => undefined);
  }
  return removed;
}
