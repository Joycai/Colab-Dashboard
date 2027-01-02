import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadComfyOutputFile,
  getComfyHistory,
  getComfyQueue,
} from '@/server/studio/comfy-client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('comfy-client hardening', () => {
  it('rejects non-loopback URLs via shared assertLoopbackHttpUrl', async () => {
    await expect(getComfyQueue('http://example.com:8188')).rejects.toThrow();
    await expect(getComfyHistory('https://127.0.0.1:8188', 'p1')).rejects.toThrow();
    await expect(
      downloadComfyOutputFile('http://169.254.169.254:8188', {
        filename: 'a.png',
        subfolder: '',
        type: 'output',
      }),
    ).rejects.toThrow();
  });

  it('throws on non-2xx responses from getComfyQueue and non-404 getComfyHistory', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('boom', { status: 502 })),
    );

    await expect(getComfyQueue('http://127.0.0.1:8188')).rejects.toThrow(/502/);
    await expect(getComfyHistory('http://127.0.0.1:8188', 'p1')).rejects.toThrow(/502/);
  });

  it('treats 404 from getComfyHistory as not yet available (null)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 })),
    );

    await expect(getComfyHistory('http://127.0.0.1:8188', 'p1')).resolves.toBeNull();
  });

  it('aborts downloadComfyOutputFile when caller signal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    let sawAbortedSignal = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.signal?.aborted) {
          sawAbortedSignal = true;
          throw new DOMException('Aborted', 'AbortError');
        }
        return new Response(Buffer.from('ok'), { status: 200 });
      }),
    );

    await expect(
      downloadComfyOutputFile(
        'http://127.0.0.1:8188',
        { filename: 'out.mp4', subfolder: '', type: 'output' },
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(sawAbortedSignal).toBe(true);
  });
});
