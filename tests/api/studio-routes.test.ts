import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getAssetRoute } from '@/app/api/studio/assets/[id]/route';
import { GET as getCatalogRoute } from '@/app/api/studio/catalog/route';
import {
  DELETE as deleteJobRoute,
  GET as getJobDetailRoute,
} from '@/app/api/studio/jobs/[id]/route';
import {
  GET as getJobsRoute,
  POST as postJobsRoute,
} from '@/app/api/studio/jobs/route';
import { POST as postDriveMountRoute } from '@/app/api/studio/runtime/drive-mount/route';
import { POST as postPrepareRoute } from '@/app/api/studio/runtime/prepare/route';
import { GET as getRuntimeRoute } from '@/app/api/studio/runtime/route';
import {
  DELETE as deleteTunnelRoute,
  POST as postTunnelRoute,
} from '@/app/api/studio/runtime/tunnel/route';
import { POST as postUploadRoute } from '@/app/api/studio/uploads/route';
import { resetMockAdapterState } from '@/server/colab/mock-adapter';
import { getMockSampleMp4Buffer } from '@/server/studio/mock-engine';

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

let tempDataDir: string;
const prevMode = process.env.COLAB_CLI_MODE;
const prevDataDir = process.env.COLAB_DASHBOARD_DATA_DIR;

function sameOriginJson(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      host: '127.0.0.1:3000',
      origin: 'http://127.0.0.1:3000',
      'content-type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

beforeEach(async () => {
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-studio-api-'));
  process.env.COLAB_CLI_MODE = 'mock';
  process.env.COLAB_DASHBOARD_DATA_DIR = tempDataDir;
  resetMockAdapterState();
});

afterEach(async () => {
  process.env.COLAB_CLI_MODE = prevMode;
  process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
  await fs.rm(tempDataDir, { recursive: true, force: true });
});

describe('Plan 003 Studio API routes (mock mode)', () => {
  it('enforces Origin check and rejects invalid asset ids', async () => {
    const crossOrigin = await postJobsRoute(
      new Request('http://127.0.0.1:3000/api/studio/jobs', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://evil.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
    );
    expect(crossOrigin.status).toBe(403);

    const badAsset = await getAssetRoute(
      new Request('http://127.0.0.1:3000/api/studio/assets/not-a-uuid'),
      { params: Promise.resolve({ id: 'not-a-uuid' }) },
    );
    expect(badAsset.status).toBe(400);
  });

  it('runs end-to-end runtime prepare, upload, video job, range streaming, and cleanup', async () => {
    const catRes = await getCatalogRoute();
    expect(catRes.status).toBe(200);
    const catBody = await catRes.json();
    expect(catBody.data.workspaces).toHaveLength(3);

    const mountRes = await postDriveMountRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/drive-mount', 'POST', {
        action: 'start',
        sessionName: 'mock-a100',
      }),
    );
    expect(mountRes.status).toBe(200);
    expect((await mountRes.json()).data.state).toBe('mounted');

    const prepRes = await postPrepareRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/prepare', 'POST', {
        sessionName: 'mock-a100',
        gpuModel: 'A100',
        useDriveCache: true,
      }),
    );
    expect(prepRes.status).toBe(202);

    const tunnelRes = await postTunnelRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/tunnel', 'POST', {
        sessionName: 'mock-a100',
      }),
    );
    expect(tunnelRes.status).toBe(200);
    expect((await tunnelRes.json()).data.comfyReady).toBe(true);

    const runtimeRes = await getRuntimeRoute(
      new Request('http://127.0.0.1:3000/api/studio/runtime?sessionName=mock-a100'),
    );
    expect(runtimeRes.status).toBe(200);

    const form = new FormData();
    form.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'hero.png');
    const uploadRes = await postUploadRoute(
      new Request('http://127.0.0.1:3000/api/studio/uploads', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'http://127.0.0.1:3000',
        },
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploadedAsset = (await uploadRes.json()).data;

    const jobCreateRes = await postJobsRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/jobs', 'POST', {
        sessionName: 'mock-a100',
        gpuModel: 'A100',
        modality: 'video',
        params: {
          modelId: 'minimax-h3',
          mode: 'ref2va',
          prompt: '<Picture 1> walking in ancient Chinese town',
          width: 896,
          height: 512,
          length: 124,
          turboMode: 'turbo-4step',
          attentionMode: 'sdpa-flash',
          refImageSize: 'match',
          refAssetIds: [uploadedAsset.id],
        },
      }),
    );
    expect(jobCreateRes.status).toBe(201);
    const createdJob = (await jobCreateRes.json()).data;

    let finalJob = createdJob;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const detailRes = await getJobDetailRoute(
        new Request(`http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}`),
        { params: Promise.resolve({ id: createdJob.id }) },
      );
      finalJob = (await detailRes.json()).data;
      if (finalJob.status === 'succeeded') {
        break;
      }
    }

    expect(finalJob.status).toBe('succeeded');
    expect(finalJob.outputAssets).toHaveLength(1);
    const outputId = finalJob.outputAssets[0].id;

    // Verify full GET & HTTP Range 206 streaming for <video>
    const rangeRes = await getAssetRoute(
      new Request(`http://127.0.0.1:3000/api/studio/assets/${outputId}`, {
        headers: { range: 'bytes=0-63' },
      }),
      { params: Promise.resolve({ id: outputId }) },
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(rangeRes.headers.get('content-range')).toMatch(/^bytes 0-63\/\d+$/);
    const partialBuf = Buffer.from(await rangeRes.arrayBuffer());
    expect(partialBuf.length).toBe(64);

    const listRes = await getJobsRoute(
      new Request('http://127.0.0.1:3000/api/studio/jobs?modality=video'),
    );
    expect((await listRes.json()).data).toHaveLength(1);

    const delJobRes = await deleteJobRoute(
      sameOriginJson(
        `http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}?mode=remove`,
        'DELETE',
      ),
      { params: Promise.resolve({ id: createdJob.id }) },
    );
    expect(delJobRes.status).toBe(200);

    const closeTunRes = await deleteTunnelRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/tunnel', 'DELETE', {
        sessionName: 'mock-a100',
      }),
    );
    expect(closeTunRes.status).toBe(200);
  });

  it('runs end-to-end MiniMax-H3-Image prepare, edit job, PNG output asset retrieval, and cleanup', async () => {
    const prepRes = await postPrepareRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/prepare', 'POST', {
        sessionName: 'mock-img-a100',
        modelId: 'minimax-h3-image',
        gpuModel: 'A100',
        quantPreset: 'auto',
      }),
    );
    expect(prepRes.status).toBe(202);
    const prepData = (await prepRes.json()).data;
    expect(prepData.preparedModelId).toBe('minimax-h3-image');

    const form = new FormData();
    form.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'subject.png');
    const uploadRes = await postUploadRoute(
      new Request('http://127.0.0.1:3000/api/studio/uploads', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'http://127.0.0.1:3000',
        },
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploadedAsset = (await uploadRes.json()).data;

    const jobCreateRes = await postJobsRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/jobs', 'POST', {
        sessionName: 'mock-img-a100',
        gpuModel: 'A100',
        modality: 'image',
        params: {
          modelId: 'minimax-h3-image',
          mode: 'edit',
          prompt: 'Keep <Picture 1> portrait in 4K watercolor poster style',
          width: 2048,
          height: 2048,
          steps: 6,
          shift: 6,
          attentionMode: 'sdpa-flash',
          refAssetIds: [uploadedAsset.id],
        },
      }),
    );
    expect(jobCreateRes.status).toBe(201);
    const createdJob = (await jobCreateRes.json()).data;

    let finalJob = createdJob;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const detailRes = await getJobDetailRoute(
        new Request(`http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}`),
        { params: Promise.resolve({ id: createdJob.id }) },
      );
      finalJob = (await detailRes.json()).data;
      if (finalJob.status === 'succeeded') {
        break;
      }
    }

    expect(finalJob.status).toBe('succeeded');
    expect(finalJob.modality).toBe('image');
    expect(finalJob.outputAssets).toHaveLength(1);
    expect(finalJob.outputAssets[0].kind).toBe('image');
    expect(finalJob.outputAssets[0].mimeType).toBe('image/png');

    const imgRes = await getAssetRoute(
      new Request(
        `http://127.0.0.1:3000/api/studio/assets/${finalJob.outputAssets[0].id}`,
      ),
      { params: Promise.resolve({ id: finalJob.outputAssets[0].id }) },
    );
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get('content-type')).toBe('image/png');
    expect(imgRes.headers.get('x-content-type-options')).toBe('nosniff');

    const emptyForm = new FormData();
    emptyForm.append('file', new Blob([], { type: 'image/png' }), 'empty.png');
    const emptyUploadRes = await postUploadRoute(
      new Request('http://127.0.0.1:3000/api/studio/uploads', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'http://127.0.0.1:3000',
        },
        body: emptyForm,
      }),
    );
    expect(emptyUploadRes.status).toBe(400);

    const listImageRes = await getJobsRoute(
      new Request('http://127.0.0.1:3000/api/studio/jobs?modality=image'),
    );
    expect((await listImageRes.json()).data).toHaveLength(1);

    const delJobRes = await deleteJobRoute(
      sameOriginJson(
        `http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}?mode=remove`,
        'DELETE',
      ),
      { params: Promise.resolve({ id: createdJob.id }) },
    );
    expect(delJobRes.status).toBe(200);
  });

  it('runs end-to-end Qwen-Image-Edit-2511 character/outfit-swap job in character modality', async () => {
    const prepRes = await postPrepareRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/prepare', 'POST', {
        sessionName: 'mock-qwen-l4',
        modelId: 'qwen-image-edit-2511',
        gpuModel: 'L4',
      }),
    );
    expect(prepRes.status).toBe(202);
    expect((await prepRes.json()).data.preparedModelId).toBe(
      'qwen-image-edit-2511',
    );

    const makeUpload = async (name: string) => {
      const form = new FormData();
      form.append('file', new Blob([TINY_PNG], { type: 'image/png' }), name);
      const res = await postUploadRoute(
        new Request('http://127.0.0.1:3000/api/studio/uploads', {
          method: 'POST',
          headers: {
            host: '127.0.0.1:3000',
            origin: 'http://127.0.0.1:3000',
          },
          body: form,
        }),
      );
      expect(res.status).toBe(201);
      return (await res.json()).data;
    };

    const personAsset = await makeUpload('person.png');
    const outfitAsset = await makeUpload('outfit.png');

    const jobCreateRes = await postJobsRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/jobs', 'POST', {
        sessionName: 'mock-qwen-l4',
        gpuModel: 'L4',
        modality: 'character',
        params: {
          modelId: 'qwen-image-edit-2511',
          mode: 'outfit-swap',
          prompt: 'Dress the person in image1 with the outfit from image2',
          width: 0,
          height: 0,
          steps: 4,
          cfg: 1.0,
          shift: 3.1,
          attentionMode: 'sdpa-flash',
          refAssetIds: [personAsset.id, outfitAsset.id],
          loras: [
            {
              name: 'Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors',
              strength: 1.0,
              enabled: true,
            },
          ],
        },
      }),
    );
    expect(jobCreateRes.status).toBe(201);
    const createdJob = (await jobCreateRes.json()).data;

    let finalJob = createdJob;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 140));
      const detailRes = await getJobDetailRoute(
        new Request(`http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}`),
        { params: Promise.resolve({ id: createdJob.id }) },
      );
      finalJob = (await detailRes.json()).data;
      if (finalJob.status === 'succeeded') {
        break;
      }
    }

    expect(finalJob.status).toBe('succeeded');
    expect(finalJob.modality).toBe('character');
    expect(finalJob.outputAssets).toHaveLength(1);
    expect(finalJob.outputAssets[0].mimeType).toBe('image/png');

    const listCharRes = await getJobsRoute(
      new Request('http://127.0.0.1:3000/api/studio/jobs?modality=character'),
    );
    expect((await listCharRes.json()).data).toHaveLength(1);

    const delJobRes = await deleteJobRoute(
      sameOriginJson(
        `http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}?mode=remove`,
        'DELETE',
      ),
      { params: Promise.resolve({ id: createdJob.id }) },
    );
    expect(delJobRes.status).toBe(200);
  });

  it('supports uploading MP4 reference video, Ref2VA swap job with Character Swap LoRA, and Range 206 streaming on input video', async () => {
    const prepRes = await postPrepareRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/prepare', 'POST', {
        sessionName: 'mock-a100',
        gpuModel: 'A100',
        enableCharacterSwapLora: true,
      }),
    );
    expect(prepRes.status).toBe(202);

    const tunRes = await postTunnelRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/runtime/tunnel', 'POST', {
        sessionName: 'mock-a100',
      }),
    );
    expect(tunRes.status).toBe(200);

    const rtRes = await getRuntimeRoute(
      new Request('http://127.0.0.1:3000/api/studio/runtime?sessionName=mock-a100'),
    );
    const rtData = (await rtRes.json()).data;
    expect(rtData.availableModels.loras).toContain(
      'h3_character_swap_v1.5.safetensors',
    );

    const imgForm = new FormData();
    imgForm.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'actor.png');
    const imgUpload = await postUploadRoute(
      new Request('http://127.0.0.1:3000/api/studio/uploads', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'http://127.0.0.1:3000',
        },
        body: imgForm,
      }),
    );
    expect(imgUpload.status).toBe(201);
    const actorAsset = (await imgUpload.json()).data;

    const vidForm = new FormData();
    vidForm.append(
      'file',
      new Blob([new Uint8Array(getMockSampleMp4Buffer())], {
        type: 'video/mp4',
      }),
      'ref-action.mp4',
    );
    const vidUpload = await postUploadRoute(
      new Request('http://127.0.0.1:3000/api/studio/uploads', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'http://127.0.0.1:3000',
        },
        body: vidForm,
      }),
    );
    expect(vidUpload.status).toBe(201);
    const refVideoAsset = (await vidUpload.json()).data;
    expect(refVideoAsset.kind).toBe('video');
    expect(refVideoAsset.mimeType).toBe('video/mp4');

    const inputRangeRes = await getAssetRoute(
      new Request(`http://127.0.0.1:3000/api/studio/assets/${refVideoAsset.id}`, {
        headers: { range: 'bytes=0-15' },
      }),
      { params: Promise.resolve({ id: refVideoAsset.id }) },
    );
    expect(inputRangeRes.status).toBe(206);
    expect((await inputRangeRes.arrayBuffer()).byteLength).toBe(16);

    // Reject video asset in image slot and image asset in video slot
    const wrongImageSlot = await postJobsRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/jobs', 'POST', {
        sessionName: 'mock-a100',
        gpuModel: 'A100',
        modality: 'video',
        params: {
          modelId: 'minimax-h3',
          mode: 'ref2va',
          prompt: 'bad asset slot',
          refAssetIds: [refVideoAsset.id],
          refVideoAssetIds: [],
        },
      }),
    );
    expect(wrongImageSlot.status).toBe(400);

    const wrongVideoSlot = await postJobsRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/jobs', 'POST', {
        sessionName: 'mock-a100',
        gpuModel: 'A100',
        modality: 'video',
        params: {
          modelId: 'minimax-h3',
          mode: 'ref2va',
          prompt: 'bad asset slot',
          refAssetIds: [],
          refVideoAssetIds: [actorAsset.id],
        },
      }),
    );
    expect(wrongVideoSlot.status).toBe(400);

    const jobCreateRes = await postJobsRoute(
      sameOriginJson('http://127.0.0.1:3000/api/studio/jobs', 'POST', {
        sessionName: 'mock-a100',
        gpuModel: 'A100',
        modality: 'video',
        params: {
          modelId: 'minimax-h3',
          mode: 'ref2va',
          prompt:
            'Replace character in <Video 1> with <Picture 1> keeping motion',
          width: 896,
          height: 512,
          length: 124,
          turboMode: 'turbo-4step',
          attentionMode: 'sdpa-flash',
          refImageSize: 'match',
          refAssetIds: [actorAsset.id],
          refVideoAssetIds: [refVideoAsset.id],
          keepRefVideoAudio: true,
          enableCharacterSwapLora: true,
          characterSwapLoraStrength: 1.0,
        },
      }),
    );
    expect(jobCreateRes.status).toBe(201);
    const createdJob = (await jobCreateRes.json()).data;

    let finalJob = createdJob;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const detailRes = await getJobDetailRoute(
        new Request(`http://127.0.0.1:3000/api/studio/jobs/${createdJob.id}`),
        { params: Promise.resolve({ id: createdJob.id }) },
      );
      finalJob = (await detailRes.json()).data;
      if (finalJob.status === 'succeeded') {
        break;
      }
    }

    expect(finalJob.status).toBe('succeeded');
    expect(finalJob.inputAssets.map((a: { id: string }) => a.id)).toEqual([
      actorAsset.id,
      refVideoAsset.id,
    ]);
    expect(
      finalJob.inputAssets.some((a: { kind: string }) => a.kind === 'video'),
    ).toBe(true);
  });
});
