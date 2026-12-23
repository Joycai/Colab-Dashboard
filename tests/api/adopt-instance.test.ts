import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as adoptInstanceRoute } from '@/app/api/instances/adopt/route';
import { GET as getInstances } from '@/app/api/instances/route';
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
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-adopt-api-'));
  process.env.COLAB_CLI_MODE = 'mock';
  process.env.COLAB_DASHBOARD_DATA_DIR = tempDataDir;
  resetMockAdapterState({
    instances: [
      {
        sessionName: 'dev-t4',
        endpoint: 'm-s-mock-t4-01',
        status: 'idle',
        acceleratorType: 'gpu',
        acceleratorModel: 'T4',
        highMem: false,
        machineShape: 'Standard',
        variant: 'GPU',
        rawDetails:
          '[dev-t4] m-s-mock-t4-01 | Hardware: T4 | Shape: Standard | Variant: GPU | Status: IDLE',
      },
      {
        sessionName: '?',
        endpoint: 'gpu-a100-s-usc1f0-web99',
        status: 'running',
        acceleratorType: 'gpu',
        acceleratorModel: 'A100',
        highMem: true,
        machineShape: 'High-RAM',
        variant: 'GPU',
        rawDetails:
          '[?] gpu-a100-s-usc1f0-web99 | Hardware: A100 | Shape: High-RAM | Variant: GPU',
      },
    ],
  });
});

afterEach(async () => {
  process.env.COLAB_CLI_MODE = prevMode;
  process.env.COLAB_DASHBOARD_DATA_DIR = prevDataDir;
  await fs.rm(tempDataDir, { recursive: true, force: true });
});

describe('POST /api/instances/adopt', () => {
  it('rejects cross-origin requests with 403', async () => {
    const res = await adoptInstanceRoute(
      new Request('http://127.0.0.1:3000/api/instances/adopt', {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3000',
          origin: 'https://evil.example.com',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          endpoint: 'gpu-a100-s-usc1f0-web99',
          sessionName: 'web-a100',
        }),
      }),
    );

    expect(res.status).toBe(403);
  });

  it('validates endpoint and sessionName with 400 on invalid input', async () => {
    const res = await adoptInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/adopt', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'bad endpoint with spaces',
          sessionName: 'invalid name!',
        }),
      }),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('returns 404 when endpoint does not exist on server', async () => {
    const res = await adoptInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/adopt', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'gpu-a100-missing',
          sessionName: 'web-a100',
        }),
      }),
    );

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('SESSION_NOT_FOUND');
  });

  it('returns 400 when sessionName collides with another active instance', async () => {
    const res = await adoptInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/adopt', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'gpu-a100-s-usc1f0-web99',
          sessionName: 'dev-t4',
        }),
      }),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('adopts a web-created (?) instance and reflects the new name in GET /api/instances', async () => {
    const res = await adoptInstanceRoute(
      sameOriginRequest('http://127.0.0.1:3000/api/instances/adopt', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: 'gpu-a100-s-usc1f0-web99',
          sessionName: 'gemma4-write-eb99',
        }),
      }),
    );

    expect(res.status).toBe(200);
    const adopted = (await res.json()).data;
    expect(adopted).toMatchObject({
      sessionName: 'gemma4-write-eb99',
      endpoint: 'gpu-a100-s-usc1f0-web99',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
    });
    expect(adopted.rawDetails).toContain('[gemma4-write-eb99]');

    const listRes = await getInstances();
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()).data as Array<{
      sessionName: string;
      endpoint: string;
    }>;
    expect(
      list.some(
        (i) =>
          i.endpoint === 'gpu-a100-s-usc1f0-web99' &&
          i.sessionName === 'gemma4-write-eb99',
      ),
    ).toBe(true);
    expect(list.some((i) => i.sessionName === '?')).toBe(false);
  });
});
