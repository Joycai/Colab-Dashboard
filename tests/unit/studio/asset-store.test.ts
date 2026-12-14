import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearJobLiveProgress,
  createJobRecord,
  deleteJobRecord,
  getAssetWithAbsolutePath,
  getPublicJobById,
  listPublicJobs,
  resolveSafeStudioPath,
  saveOutputAsset,
  saveUploadedInputAsset,
  setJobLiveProgress,
  updateJobRecord,
} from '@/server/studio/asset-store';
import { getMockSampleMp4Buffer } from '@/server/studio/mock-engine';

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

let tempDir: string;

beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-studio-store-'));
});

afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe('Studio asset & job store', () => {
  it('validates image magic bytes, resolves assets safely, and cleans up files on job delete', async () => {
    await expect(
      saveUploadedInputAsset(
        {
          buffer: Buffer.from('not-an-image'),
          originalFilename: 'evil.png',
          mimeType: 'image/png',
        },
        tempDir,
      ),
    ).rejects.toThrow();

    expect(() => resolveSafeStudioPath('../etc/passwd', tempDir)).toThrow();

    const inputAsset = await saveUploadedInputAsset(
      {
        buffer: TINY_PNG,
        originalFilename: 'ref-hero.png',
        mimeType: 'image/png',
      },
      tempDir,
    );

    const jobId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const now = new Date().toISOString();
    await createJobRecord(
      {
        id: jobId,
        modality: 'video',
        modelId: 'minimax-h3',
        sessionName: 'minimax-h3-test',
        gpuModel: 'A100',
        status: 'succeeded',
        progressText: 'done',
        usedSageAttention: false,
        params: {
          modelId: 'minimax-h3',
          mode: 'ref2va',
          prompt: '<Picture 1> walking',
          width: 896,
          height: 512,
          length: 124,
          turboMode: 'turbo-4step',
          attentionMode: 'sdpa-flash',
          refImageSize: 'match',
          cfg: 4.5,
          refAssetIds: [inputAsset.id],
          refVideoAssetIds: [],
          keepRefVideoAudio: false,
          enableCharacterSwapLora: false,
          characterSwapLoraStrength: 1.0,
        },
        inputAssetIds: [inputAsset.id],
        outputAssetIds: [],
        createdAt: now,
        updatedAt: now,
      },
      tempDir,
    );

    const outputAsset = await saveOutputAsset(
      {
        jobId,
        buffer: getMockSampleMp4Buffer(),
        filename: 'out.mp4',
        mimeType: 'video/mp4',
        kind: 'video',
      },
      tempDir,
    );

    const resolvedOut = await getAssetWithAbsolutePath(outputAsset.id, tempDir);
    expect(resolvedOut).not.toBeNull();
    expect(resolvedOut?.absolutePath.startsWith(tempDir)).toBe(true);

    const jobs = await listPublicJobs({}, tempDir);
    expect(jobs).toHaveLength(1);

    const deleted = await deleteJobRecord(jobId, tempDir);
    expect(deleted).toBe(true);

    expect(await getAssetWithAbsolutePath(outputAsset.id, tempDir)).toBeNull();
    expect(await getAssetWithAbsolutePath(inputAsset.id, tempDir)).toBeNull();
  });

  it('validates MP4 and WebM video magic bytes for uploaded reference videos', async () => {
    const mp4Asset = await saveUploadedInputAsset(
      {
        buffer: getMockSampleMp4Buffer(),
        originalFilename: 'dance-ref.mp4',
        mimeType: 'video/mp4',
        durationSec: 4.5,
      },
      tempDir,
    );
    expect(mp4Asset.kind).toBe('video');
    expect(mp4Asset.mimeType).toBe('video/mp4');
    expect(mp4Asset.durationSec).toBe(4.5);

    const webmAsset = await saveUploadedInputAsset(
      {
        buffer: Buffer.from('1a45dfa39f4286810142f7810142f28104', 'hex'),
        originalFilename: 'motion.webm',
        mimeType: 'video/webm',
      },
      tempDir,
    );
    expect(webmAsset.kind).toBe('video');
    expect(webmAsset.mimeType).toBe('video/webm');

    const resolvedMp4 = await getAssetWithAbsolutePath(mp4Asset.id, tempDir);
    expect(resolvedMp4?.asset.relativePath.endsWith('.mp4')).toBe(true);
  });

  it('merges transient live progress into active jobs and clears it on terminal update', async () => {
    const jobId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const now = new Date().toISOString();
    await createJobRecord(
      {
        id: jobId,
        modality: 'image',
        modelId: 'minimax-h3-image',
        sessionName: 'minimax-img-live',
        gpuModel: 'A100',
        status: 'running',
        progressText: '已发送至 ComfyUI，等待采样…',
        usedSageAttention: false,
        params: {
          modelId: 'minimax-h3-image',
          mode: 't2i',
          prompt: 'a lantern night street',
          width: 1024,
          height: 1024,
          steps: 6,
          shift: 6,
          attentionMode: 'sdpa-flash',
          refAssetIds: [],
          loras: [],
        },
        inputAssetIds: [],
        outputAssetIds: [],
        createdAt: now,
        updatedAt: now,
      },
      tempDir,
    );

    setJobLiveProgress(jobId, {
      elapsedSec: 12.5,
      progressText: 'ComfyUI 采样生成中（已耗时 13s）…',
    });

    const liveJob = await getPublicJobById(jobId, tempDir);
    expect(liveJob?.elapsedSec).toBe(12.5);
    expect(liveJob?.progressText).toContain('ComfyUI 采样生成中');

    // Disk file should remain untouched by live progress updates
    const rawDisk = JSON.parse(
      await fs.readFile(path.join(tempDir, 'studio', 'jobs.json'), 'utf8'),
    );
    expect(rawDisk.jobs[0].progressText).toBe('已发送至 ComfyUI，等待采样…');

    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'succeeded',
        progressText: '生成完成',
        elapsedSec: 14,
      }),
      tempDir,
    );

    const finished = await getPublicJobById(jobId, tempDir);
    expect(finished?.status).toBe('succeeded');
    expect(finished?.progressText).toBe('生成完成');
    clearJobLiveProgress(jobId);
  });
});
