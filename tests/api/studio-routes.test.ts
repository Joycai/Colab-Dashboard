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
    expect(catBody.data.workspaces).toHaveLength(2);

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
});
