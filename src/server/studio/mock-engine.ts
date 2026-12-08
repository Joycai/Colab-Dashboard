import 'server-only';
import { randomUUID } from 'node:crypto';
import type { CreateStudioJobRequest } from '@/lib/schemas/studio';
import { saveOutputAsset, updateJobRecord } from './asset-store';

// Valid 1-second 320x180 H.264 + 32kHz AAC MP4 sample generated cleanly with ffmpeg (+faststart).
const MOCK_SAMPLE_MP4_BASE64 =
  'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAepbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAF3AAABdwAAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAwp0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAABdwAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAUAAAAC0AAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAXcAAAAAAAABAAAAAAKCbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAwAAAAMABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACLW1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAe1zdGJsAAAAuXN0c2QAAAAAAAAAAQAAAKlhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAUAAtABIAAAASAAAAAAAAAABFUxhdmM2My4yNC4xMDAgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAL2F2Y0MBQsAM/+EAF2dCwAzaBQZ+fARAAAADAEAAAAwDxQqoAQAFaM4DHIAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAg8AAAAAAAAAAYc3R0cwAAAAAAAAABAAAAGAAAAgAAAAAUc3RzcwAAAAAAAAABAAAAAQAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAB0c3RzegAAAAAAAAAAAAAAGAAAAyEAAAALAAAACwAAAAsAAAALAAAACwAAAAsAAAALAAAACwAAAAsAAAALAAAACwAAAAsAAAALAAAACwAAAAsAAAALAAAACwAAAAsAAAALAAAACwAAAAsAAAALAAAACwAAAHBzdGNvAAAAAAAAABgAAAfwAAALHQAACy4AAAs/AAALVgAAC2cAAAt4AAALjwAAC6AAAAuxAAALyAAAC9kAAAvqAAAL+wAADBIAAAwjAAAMNAAADEsAAAxcAAAMbQAADIQAAAyVAAAMpgAADLcAAAPJdHJhawAAAFx0a2hkAAAAAwAAAAAAAAAAAAAAAgAAAAAAAXcAAAAAAAAAAAAAAAABAQAAAAABAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAJGVkdHMAAAAcZWxzdAAAAAAAAAABAAF3AAAABAAAAQAAAAADQW1kaWEAAAAgbWRoZAAAAAAAAAAAAAAAAAAAfQAAAIQAVcQAAAAAAC1oZGxyAAAAAAAAAABzb3VuAAAAAAAAAAAAAAAAU291bmRIYW5kbGVyAAAAAuxtaW5mAAAAEHNtaGQAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAArBzdGJsAAAAfnN0c2QAAAAAAAAAAQAAAG5tcDRhAAAAAAAAAAEAAAAAAAAAAAACABAAAAAAfQAAAAAAADZlc2RzAAAAAAOAgIAlAAIABICAgBdAFQAAAAAAfQAAAAZcBYCAgAUSkFblAAaAgIABAgAAABRidHJ0AAAAAAAAfQAAAAZcAAAAGHN0dHMAAAAAAAAAAQAAACEAAAQAAAAA0HN0c2MAAAAAAAAAEAAAAAEAAAABAAAAAQAAAAIAAAACAAAAAQAAAAMAAAABAAAAAQAAAAUAAAACAAAAAQAAAAYAAAABAAAAAQAAAAgAAAACAAAAAQAAAAkAAAABAAAAAQAAAAsAAAACAAAAAQAAAAwAAAABAAAAAQAAAA8AAAACAAAAAQAAABAAAAABAAAAAQAAABIAAAACAAAAAQAAABMAAAABAAAAAQAAABUAAAACAAAAAQAAABYAAAABAAAAAQAAABkAAAACAAAAAQAAAJhzdHN6AAAAAAAAAAAAAAAhAAAAFwAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAABgAAAAYAAAAGAAAAdHN0Y28AAAAAAAAAGQAAB9kAAAsRAAALKAAACzkAAAtKAAALYQAAC3IAAAuDAAALmgAAC6sAAAu8AAAL0wAAC+QAAAv1AAAMBgAADB0AAAwuAAAMPwAADFYAAAxnAAAMeAAADI8AAAygAAAMsQAADMIAAAAac2dwZAEAAAByb2xsAAAAAgAAAAH//wAAABxzYmdwAAAAAHJvbGwAAAABAAAAIQAAAAEAAABidWR0YQAAAFptZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAAC1pbHN0AAAAJal0b28AAAAdZGF0YQAAAAEAAAAATGF2ZjYzLjE2LjEwMAAAAAhmcmVlAAAE/W1kYXTeAgBMYXZjNjMuMjQuMTAwAEIgAAAAOAAAAlQGBf//UNxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjUgcjMyMjIgYjM1NjA1YSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjUgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0wIHJlZj0xIGRlYmxvY2s9MDowOjAgYW5hbHlzZT0wOjAgbWU9ZGlhIHN1Ym1lPTAgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MCBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTAgOHg4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9MCB0aHJlYWRzPTYgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MjUwIGtleWludF9taW49MjQgc2NlbmVjdXQ9MCBpbnRyYV9yZWZyZXNoPTAgcmM9Y3JmIG1idHJlZT0wIGNyZj0zOC4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTAAgAAAAMVliIQ6EYoAAgRxzHZNycnJycnJycnJycnJycnJycnJ1uuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuvCEQAAAAHCEQAAAAHAAAAAdBmiAqgHjAIRAAAAAcAAAAB0GaQC6AeMAhEAAAABwAAAAHQZpgLoB4wCEQAAAAHCEQAAAAHAAAAAdBmoAugHjAIRAAAAAcAAAAB0GaoC6AeMAhEAAAABwAAAAHQZrALoB4wCEQAAAAHCEQAAAAHAAAAAdBmuAugHjAIRAAAAAcAAAAB0GbADKAeMAhEAAAABwAAAAHQZsgMoB4wCEQAAAAHCEQAAAAHAAAAAdBm0AygHjAIRAAAAAcAAAAB0GbYDKAeMAhEAAAABwAAAAHQZuAMoB4wCEQAAAAHAAAAAdBm6AygHjAIRAAAAAcIRAAAAAcAAAAB0GbwDKAeMAhEAAAABwAAAAHQZvgMoB4wCEQAAAAHAAAAAdBmgAygHjAIRAAAAAcIRAAAAAcAAAAB0GaIDKAeMAhEAAAABwAAAAHQZpAMoB4wCEQAAAAHAAAAAdBmmAygHjAIRAAAAAcIRAAAAAcAAAAB0GagDKAeMAhEAAAABwAAAAHQZqgMoB4wCEQAAAAHAAAAAdBmsAygHjAIRAAAAAcAAAAB0Ga4DKAeMAhEAAAABwhEAAAABw=';

export function getMockSampleMp4Buffer(): Buffer {
  return Buffer.from(MOCK_SAMPLE_MP4_BASE64, 'base64');
}

// Valid 1x1 PNG sample for Mock image generation jobs.
const MOCK_SAMPLE_PNG_HEX =
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082';

export function getMockSamplePngBuffer(): Buffer {
  return Buffer.from(MOCK_SAMPLE_PNG_HEX, 'hex');
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('ABORTED'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref();
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('ABORTED'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runMockStudioJob(
  jobId: string,
  request: CreateStudioJobRequest,
  signal: AbortSignal,
  dataDir?: string,
): Promise<void> {
  const startedAt = Date.now();
  try {
    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'uploading',
        progressText: '正在同步参考素材到 Mock ComfyUI…',
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );
    await waitAbortable(180, signal);

    if (request.params.modelId === 'qwen-image-edit-2511') {
      const qwenParams = request.params;
      const previewSteps = Math.min(Math.max(qwenParams.steps, 1), 4);
      const dimLabel =
        qwenParams.width > 0 && qwenParams.height > 0
          ? `${qwenParams.width}×${qwenParams.height}`
          : '自动匹配底图尺寸';

      for (let step = 1; step <= previewSteps; step++) {
        await updateJobRecord(
          jobId,
          (cur) => ({
            ...cur,
            status: 'running',
            promptId: `mock-${jobId.slice(0, 8)}`,
            progressText: `Mock Qwen-2511 采样中 (${step}/${previewSteps}) · ${dimLabel}`,
            elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
            updatedAt: new Date().toISOString(),
          }),
          dataDir,
        );
        await waitAbortable(130, signal);
      }

      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'downloading',
          progressText: '图像解码完成，正在保存 PNG 至本地作品库…',
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: new Date().toISOString(),
        }),
        dataDir,
      );
      await waitAbortable(90, signal);

      const outputAsset = await saveOutputAsset(
        {
          jobId,
          buffer: getMockSamplePngBuffer(),
          filename: `qwen_edit_2511_${qwenParams.mode}_${randomUUID().slice(0, 6)}.png`,
          mimeType: 'image/png',
          kind: 'image',
          width: qwenParams.width > 0 ? qwenParams.width : 1024,
          height: qwenParams.height > 0 ? qwenParams.height : 1024,
        },
        dataDir,
      );

      const now = new Date().toISOString();
      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'succeeded',
          progressText: '生成完成（Mock）',
          outputAssetIds: [outputAsset.id],
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: now,
          completedAt: now,
        }),
        dataDir,
      );
      return;
    }

    if (request.params.modelId === 'minimax-h3-image') {
      const imageParams = request.params;
      const previewSteps = Math.min(Math.max(imageParams.steps, 1), 4);
      const dimLabel =
        imageParams.width > 0 && imageParams.height > 0
          ? `${imageParams.width}×${imageParams.height}`
          : '自动匹配图 1 尺寸';

      for (let step = 1; step <= previewSteps; step++) {
        await updateJobRecord(
          jobId,
          (cur) => ({
            ...cur,
            status: 'running',
            promptId: `mock-${jobId.slice(0, 8)}`,
            progressText: `Mock 生图采样中 (${step}/${previewSteps}) · ${dimLabel}`,
            elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
            updatedAt: new Date().toISOString(),
          }),
          dataDir,
        );
        await waitAbortable(140, signal);
      }

      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'downloading',
          progressText: '图像 VAE 解码完成，正在保存 PNG 至本地作品库…',
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: new Date().toISOString(),
        }),
        dataDir,
      );
      await waitAbortable(100, signal);

      const outputAsset = await saveOutputAsset(
        {
          jobId,
          buffer: getMockSamplePngBuffer(),
          filename: `minimax_h3_image_${imageParams.mode}_${randomUUID().slice(0, 6)}.png`,
          mimeType: 'image/png',
          kind: 'image',
          width: imageParams.width > 0 ? imageParams.width : 2048,
          height: imageParams.height > 0 ? imageParams.height : 2048,
        },
        dataDir,
      );

      const now = new Date().toISOString();
      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'succeeded',
          progressText: '生成完成（Mock）',
          outputAssetIds: [outputAsset.id],
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: now,
          completedAt: now,
        }),
        dataDir,
      );
      return;
    }

    const totalSteps =
      request.params.turboMode === 'turbo-4step'
        ? 4
        : request.params.turboMode === 'turbo-8step'
          ? 8
          : 30;
    const previewSteps = Math.min(totalSteps, 4);

    for (let step = 1; step <= previewSteps; step++) {
      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'running',
          promptId: `mock-${jobId.slice(0, 8)}`,
          progressText: `Mock 采样中 (${step}/${previewSteps}) · ${request.params.width}×${request.params.height}`,
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: new Date().toISOString(),
        }),
        dataDir,
      );
      await waitAbortable(160, signal);
    }

    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'downloading',
        progressText: '音视频解码完成，正在保存 MP4 至本地作品库…',
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );
    await waitAbortable(120, signal);

    const outputAsset = await saveOutputAsset(
      {
        jobId,
        buffer: getMockSampleMp4Buffer(),
        filename: `minimax_h3_${request.params.mode}_${randomUUID().slice(0, 6)}.mp4`,
        mimeType: 'video/mp4',
        kind: 'video',
        width: request.params.width,
        height: request.params.height,
        durationSec: Number((request.params.length / 24).toFixed(2)),
        fps: 24,
        hasAudio: true,
      },
      dataDir,
    );

    const now = new Date().toISOString();
    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'succeeded',
        progressText: '生成完成（Mock）',
        outputAssetIds: [outputAsset.id],
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        updatedAt: now,
        completedAt: now,
      }),
      dataDir,
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'ABORTED') {
      await updateJobRecord(
        jobId,
        (cur) => ({
          ...cur,
          status: 'cancelled',
          progressText: '任务已取消',
          elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
          updatedAt: new Date().toISOString(),
        }),
        dataDir,
      );
      return;
    }

    await updateJobRecord(
      jobId,
      (cur) => ({
        ...cur,
        status: 'failed',
        progressText: 'Mock 生成失败',
        errorMessage: err instanceof Error ? err.message : '未知错误',
        elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
        updatedAt: new Date().toISOString(),
      }),
      dataDir,
    );
  }
}
