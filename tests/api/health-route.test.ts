import { afterEach, describe, expect, it } from 'vitest';
import { GET } from '@/app/api/health/route';

const prevCliMode = process.env.COLAB_CLI_MODE;
const prevAppMode = process.env.COLAB_DASHBOARD_APP_MODE;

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
  });
});
