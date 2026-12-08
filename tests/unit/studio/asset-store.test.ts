import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createJobRecord,
  deleteJobRecord,
  getAssetWithAbsolutePath,
  listPublicJobs,
  resolveSafeStudioPath,
  saveOutputAsset,
  saveUploadedInputAsset,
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
});
