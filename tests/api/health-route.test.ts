import { afterEach, describe, expect, it } from 'vitest';
import { GET } from '@/app/api/health/route';

const prevCliMode = process.env.COLAB_CLI_MODE;
const prevAppMode = process.env.COLAB_DASHBOARD_APP_MODE;
const prevInstanceToken = process.env.COLAB_DESKTOP_INSTANCE_TOKEN;

afterEach(() => {
  if (prevCliMode === undefined) {
    delete process.env.COLAB_CLI_MODE;
  } else {
    process.env.COLAB_CLI_MODE = prevCliMode;
  }
  if (prevAppMode === undefined) {
    delete process.env.COLAB_DASHBOARD_APP_MODE;
  } else {
    process.env.COLAB_DASHBOARD_APP_MODE = prevAppMode;
  }
  if (prevInstanceToken === undefined) {
    delete process.env.COLAB_DESKTOP_INSTANCE_TOKEN;
  } else {
    process.env.COLAB_DESKTOP_INSTANCE_TOKEN = prevInstanceToken;
  }
});

describe('GET /api/health', () => {
  it('returns 200 with runtime status metadata without touching CLI', async () => {
    process.env.COLAB_CLI_MODE = 'mock';
    process.env.COLAB_DASHBOARD_APP_MODE = 'desktop';

    const resp = await GET();
    expect(resp.status).toBe(200);
    const json = (await resp.json()) as {
      ok: boolean;
      data: {
        status: string;
        pid: number;
        uptimeSec: number;
        mode: string;
        appMode: string;
      };
    };

    expect(json.ok).toBe(true);
    expect(json.data.status).toBe('ok');
    expect(typeof json.data.pid).toBe('number');
    expect(json.data.pid).toBeGreaterThan(0);
    expect(typeof json.data.uptimeSec).toBe('number');
    expect(json.data.mode).toBe('mock');
    expect(json.data.appMode).toBe('desktop');
    expect(resp.headers.get('cache-control')).toBe('no-store');
  });

  it('echoes X-Colab-Instance-Token when COLAB_DESKTOP_INSTANCE_TOKEN is set', async () => {
    process.env.COLAB_DESKTOP_INSTANCE_TOKEN = 'test-instance-token-123';
    const resp = await GET();
    expect(resp.status).toBe(200);
    expect(resp.headers.get('x-colab-instance-token')).toBe('test-instance-token-123');
    expect(resp.headers.get('cache-control')).toBe('no-store');
  });
});
