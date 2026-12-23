import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DELETE as deleteInstance,
  GET as getInstanceDetail,
} from '@/app/api/instances/[name]/route';
import {
  GET as getInstances,
  POST as postInstances,
} from '@/app/api/instances/route';
import {
  DELETE as deletePresetRoute,
  PATCH as patchPresetRoute,
} from '@/app/api/presets/[id]/route';
import {
  GET as getPresets,
  POST as postPresets,
} from '@/app/api/presets/route';
import { resetMockAdapterState } from '@/server/colab/mock-adapter';

let tempDataDir: string;
const prevMode = process.env.COLAB_CLI_MODE;
const prevDataDir = process.env.COLAB_DASHBOARD_DATA_DIR;

function sameOriginRequest(url: string, init: RequestInit = {}): Request {
  return new Request(url, {
    ...init,
    headers: {
      host: '127.0.0.1:3000',
      origin: 'http://127.0.0.1:3000',
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
}

beforeEach(async () => {
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-plan002-api-'));
  process.env.COLAB_CLI_MODE = 'mock';
  process.env.COLAB_DASHBOARD_DATA_DIR = tempDataDir;
  resetMockAdapterState();
});

afterEach(async () => {
  process.env.COLAB_CLI_MODE = prevMode;
  process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
  await fs.rm(tempDataDir, { recursive: true, force: true });
});

describe('Plan 002 API routes (presets & instances)', () => {
  it('supports full presets CRUD and enforces Origin & validation guards', async () => {
    const initialRes = await getPresets();
    expect(initialRes.status).toBe(200);
    const initialBody = await initialRes.json();
    expect(initialBody.data).toHaveLength(11);

    // Cross-origin POST blocked
    const forbiddenRes = await postPresets(
      new Request('http://127.0.0.1:3000/api/presets', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://evil.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Evil',
          acceleratorType: 'cpu',
        }),
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    // Create preset
    const createRes = await postPresets(
      sameOriginRequest('http://127.0.0.1:3000/api/presets', {
        method: 'POST',
        body: JSON.stringify({
          name: 'TPU v5e 测试',
          description: 'TPU 验证',
          sessionNamePrefix: 'tpu-v5',
          acceleratorType: 'tpu',
          acceleratorModel: 'V5E1',
          highMem: true,
          pinned: false,
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).data;
    expect(created.acceleratorModel).toBe('V5E1');
    expect(created.highMem).toBe(false); // single-shape normalized

    // Patch preset
    const patchRes = await patchPresetRoute(
      sameOriginRequest(`http://127.0.0.1:3000/api/presets/${created.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: 'TPU v5e 更新', pinned: true }),
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).data.name).toBe('TPU v5e 更新');

    // Delete preset
    const delRes = await deletePresetRoute(
      sameOriginRequest(`http://127.0.0.1:3000/api/presets/${created.id}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(delRes.status).toBe(200);

    // Deleting missing preset returns 404
    const missingDel = await deletePresetRoute(
      sameOriginRequest(`http://127.0.0.1:3000/api/presets/${created.id}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(missingDel.status).toBe(404);
  });

  it('rejects injection session names, unconfirmed stops, and cross-origin instance mutations', async () => {
    const badCreate = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'bad;rm -rf /',
          acceleratorType: 'cpu',
          highMem: false,
        }),
      }),
    );
    expect(badCreate.status).toBe(400);

    const badDeleteParam = await deleteInstance(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/--all', {
        method: 'DELETE',
        body: JSON.stringify({ confirm: true }),
      }),
      { params: Promise.resolve({ name: '--all' }) },
    );
    expect(badDeleteParam.status).toBe(400);

    const unconfirmedDelete = await deleteInstance(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/dev-t4', {
        method: 'DELETE',
        body: JSON.stringify({ confirm: false }),
      }),
      { params: Promise.resolve({ name: 'dev-t4' }) },
    );
    expect(unconfirmedDelete.status).toBe(400);

    const crossOriginDelete = await deleteInstance(
      new Request('http://127.0.0.1:3000/api/instances/dev-t4', {
        method: 'DELETE',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://attacker.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirm: true }),
      }),
      { params: Promise.resolve({ name: 'dev-t4' }) },
    );
    expect(crossOriginDelete.status).toBe(403);
  });

  it('supports create from preset -> list -> inspect detail -> confirmed stop lifecycle', async () => {
    const createRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          presetId: 'preset-a100-highmem',
          sessionName: 'train-job-1',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).data;
    expect(created).toMatchObject({
      sessionName: 'train-job-1',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
    });

    const listRes = await getInstances();
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(
      listBody.data.some((i: { sessionName: string }) => i.sessionName === 'train-job-1'),
    ).toBe(true);

    const detailRes = await getInstanceDetail(
      new Request('http://127.0.0.1:3000/api/instances/train-job-1'),
      { params: Promise.resolve({ name: 'train-job-1' }) },
    );
    expect(detailRes.status).toBe(200);
    const detailBody = await detailRes.json();
    expect(detailBody.data.connectUrl).toContain('train-job-1');

    const stopRes = await deleteInstance(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/train-job-1', {
        method: 'DELETE',
        body: JSON.stringify({ confirm: true }),
      }),
      { params: Promise.resolve({ name: 'train-job-1' }) },
    );
    expect(stopRes.status).toBe(200);

    const afterStopList = await (await getInstances()).json();
    expect(
      afterStopList.data.some(
        (i: { sessionName: string }) => i.sessionName === 'train-job-1',
      ),
    ).toBe(false);
  });

  it('supports preset GPU override for MiniMax-H3 and rejects invalid GPU override', async () => {
    const l4Res = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          presetId: 'preset-minimax-h3-deploy',
          sessionName: 'h3-l4-test',
          acceleratorModel: 'L4',
          highMem: true,
        }),
      }),
    );
    expect(l4Res.status).toBe(201);
    const l4Created = (await l4Res.json()).data;
    expect(l4Created).toMatchObject({
      sessionName: 'h3-l4-test',
      acceleratorType: 'gpu',
      acceleratorModel: 'L4',
      highMem: false,
    });

    const badOverrideRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          presetId: 'preset-minimax-h3-deploy',
          acceleratorModel: 'RTX9999',
        }),
      }),
    );
    expect(badOverrideRes.status).toBe(400);

    const llmL4Res = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          presetId: 'preset-hf-gguf-llm-deploy',
          sessionName: 'llm-l4-test',
          acceleratorModel: 'L4',
          highMem: true,
        }),
      }),
    );
    expect(llmL4Res.status).toBe(201);
    const llmL4Created = (await llmL4Res.json()).data;
    expect(llmL4Created).toMatchObject({
      sessionName: 'llm-l4-test',
      acceleratorType: 'gpu',
      acceleratorModel: 'L4',
      highMem: false,
    });
  });
});
