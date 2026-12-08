import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as cancelInstanceRoute } from '@/app/api/instances/[name]/cancel/route';
import { GET as getInstanceDetail } from '@/app/api/instances/[name]/route';
import {
  GET as getInstances,
  POST as postInstances,
} from '@/app/api/instances/route';
import {
  cancelOrDismissCreationTask,
  reconcileAndMergeCreationTasks,
  resetCreationManagerState,
  setMockAsyncCreateDelayMs,
  startAsyncInstanceCreation,
} from '@/server/colab/creation-manager';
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

beforeEach(async () => {
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-async-create-'));
  process.env.COLAB_CLI_MODE = 'mock';
  process.env.COLAB_DASHBOARD_DATA_DIR = tempDataDir;
  resetMockAdapterState();
  setMockAsyncCreateDelayMs(80);
});

afterEach(async () => {
  resetCreationManagerState();
  process.env.COLAB_CLI_MODE = prevMode;
  process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
  await fs.rm(tempDataDir, { recursive: true, force: true });
});

describe('Async Colab instance creation & cancellation', () => {
  it('returns 202 provisioning immediately, shows in list & detail, and promotes cleanly once ready', async () => {
    const createRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          presetId: 'preset-minimax-h3-deploy',
          sessionName: 'h3-async-g4',
          acceleratorModel: 'A100',
          highMem: true,
          async: true,
        }),
      }),
    );

    expect(createRes.status).toBe(202);
    const created = (await createRes.json()).data;
    expect(created).toMatchObject({
      sessionName: 'h3-async-g4',
      endpoint: 'provisioning',
      status: 'provisioning',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
      presetId: 'preset-minimax-h3-deploy',
    });
    expect(created.creationStartedAt).toBeTruthy();

    // Immediately visible in GET /api/instances
    const listDuringRes = await getInstances();
    expect(listDuringRes.status).toBe(200);
    const listDuring = (await listDuringRes.json()).data as Array<{
      sessionName: string;
      status: string;
    }>;
    expect(listDuring.some((i) => i.sessionName === 'h3-async-g4' && i.status === 'provisioning')).toBe(true);

    // Visible in GET /api/instances/[name]
    const detailDuringRes = await getInstanceDetail(
      new Request('http://127.0.0.1:3000/api/instances/h3-async-g4'),
      { params: Promise.resolve({ name: 'h3-async-g4' }) },
    );
    expect(detailDuringRes.status).toBe(200);
    expect((await detailDuringRes.json()).data.status).toBe('provisioning');

    // Wait for mock async creation to complete
    await sleep(160);

    const listAfterRes = await getInstances();
    expect(listAfterRes.status).toBe(200);
    const listAfter = (await listAfterRes.json()).data as Array<{
      sessionName: string;
      status: string;
      endpoint: string;
    }>;
    const matches = listAfter.filter((i) => i.sessionName === 'h3-async-g4');
    expect(matches).toHaveLength(1);
    expect(matches[0].status).toBe('idle');
    expect(matches[0].endpoint).not.toBe('provisioning');
  });

  it('rejects duplicate async creation for the same provisioning sessionName', async () => {
    setMockAsyncCreateDelayMs(250);

    const firstRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'dup-check-01',
          acceleratorType: 'cpu',
          highMem: false,
          async: true,
        }),
      }),
    );
    expect(firstRes.status).toBe(202);

    const dupRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'dup-check-01',
          acceleratorType: 'cpu',
          highMem: false,
          async: true,
        }),
      }),
    );
    expect(dupRes.status).toBe(400);
    const dupBody = await dupRes.json();
    expect(dupBody.error.code).toBe('INVALID_INPUT');
  });

  it('cancels an active provisioning job so it never becomes a live instance', async () => {
    setMockAsyncCreateDelayMs(150);

    const createRes = await postInstances(
      sameOriginRequest('http://127.0.0.1:3000/api/instances', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: 'cancel-me-01',
          acceleratorType: 'gpu',
          acceleratorModel: 'T4',
          highMem: false,
          async: true,
        }),
      }),
    );
    expect(createRes.status).toBe(202);

    const cancelRes = await cancelInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/cancel-me-01/cancel', {
        method: 'POST',
      }),
      { params: Promise.resolve({ name: 'cancel-me-01' }) },
    );
    expect(cancelRes.status).toBe(200);
    const cancelBody = await cancelRes.json();
    expect(cancelBody.data).toMatchObject({
      target: 'cancel-me-01',
      cancelled: true,
      dismissed: false,
    });

    // Gone immediately
    const listImmediate = (await (await getInstances()).json()).data as Array<{
      sessionName: string;
    }>;
    expect(listImmediate.some((i) => i.sessionName === 'cancel-me-01')).toBe(false);

    // Still gone after original delay elapses
    await sleep(220);
    const listAfterDelay = (await (await getInstances()).json()).data as Array<{
      sessionName: string;
    }>;
    expect(listAfterDelay.some((i) => i.sessionName === 'cancel-me-01')).toBe(false);
  });

  it('enforces Origin guard, sessionName validation, and 404 on /api/instances/[name]/cancel', async () => {
    const crossOrigin = await cancelInstanceRoute(
      new Request('http://127.0.0.1:3000/api/instances/dev-t4/cancel', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://evil.example',
        },
      }),
      { params: Promise.resolve({ name: 'dev-t4' }) },
    );
    expect(crossOrigin.status).toBe(403);

    const badName = await cancelInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/--invalid/cancel', {
        method: 'POST',
      }),
      { params: Promise.resolve({ name: '--invalid' }) },
    );
    expect(badName.status).toBe(400);

    // Existing live mock instance 'dev-t4' is NOT a provisioning task -> 404
    const notProvisioning = await cancelInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/dev-t4/cancel', {
        method: 'POST',
      }),
      { params: Promise.resolve({ name: 'dev-t4' }) },
    );
    expect(notProvisioning.status).toBe(404);
  });

  it('tracks failed mock creation and allows dismissing the failed entry', async () => {
    setMockAsyncCreateDelayMs(30);

    startAsyncInstanceCreation({
      mode: 'mock',
      input: {
        sessionName: 'fail-me-01',
        acceleratorType: 'gpu',
        acceleratorModel: 'A100',
        highMem: true,
      },
      onMockComplete: async () => {
        throw new Error('backend quota exhausted token=ya29.secret-demo');
      },
    });

    await sleep(80);

    const merged = reconcileAndMergeCreationTasks([]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      sessionName: 'fail-me-01',
      status: 'failed',
    });
    expect(merged[0].creationError).not.toContain('ya29.secret-demo');

    const dismissed = cancelOrDismissCreationTask('fail-me-01');
    expect(dismissed).toEqual({
      cancelled: false,
      dismissed: true,
      previousStatus: 'failed',
    });
    expect(reconcileAndMergeCreationTasks([])).toHaveLength(0);
  });
});
