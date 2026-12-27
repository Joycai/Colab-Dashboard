import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/system/open-url/route';
import {
  openExternalUrlInDesktop,
  validateClientExternalUrl,
} from '@/lib/desktop-external-link';
import {
  openExternalUrlOnHost,
  parseSafeExternalUrl,
  resolveOsBrowserCommand,
} from '@/server/system/open-external-url';

describe('parseSafeExternalUrl', () => {
  it('allows valid http and https URLs', () => {
    expect(parseSafeExternalUrl('https://colab.research.google.com/')).toBe(
      'https://colab.research.google.com/',
    );
    expect(parseSafeExternalUrl('https://labs.google/fx/tools/flow')).toBe(
      'https://labs.google/fx/tools/flow',
    );
    expect(parseSafeExternalUrl('http://127.0.0.1:18188/')).toBe(
      'http://127.0.0.1:18188/',
    );
  });

  it('rejects non-http(s) protocols and unsafe inputs', () => {
    expect(() => parseSafeExternalUrl('file:///etc/passwd')).toThrow();
    expect(() => parseSafeExternalUrl('javascript:alert(1)')).toThrow();
    expect(() => parseSafeExternalUrl('data:text/html,hi')).toThrow();
    expect(() => parseSafeExternalUrl('mailto:a@b.com')).toThrow();
    expect(() => parseSafeExternalUrl('')).toThrow();
    expect(() =>
      parseSafeExternalUrl('https://example.com/\nfoo'),
    ).toThrow();
    expect(() =>
      parseSafeExternalUrl('https://example.com/with space'),
    ).toThrow();
    expect(() =>
      parseSafeExternalUrl(`https://example.com/${'a'.repeat(2048)}`),
    ).toThrow();
  });
});

describe('resolveOsBrowserCommand', () => {
  const url = 'https://colab.research.google.com/';

  it('maps darwin, linux, and win32 correctly', () => {
    expect(resolveOsBrowserCommand(url, 'darwin')).toEqual({
      command: '/usr/bin/open',
      args: [url],
    });
    expect(resolveOsBrowserCommand(url, 'linux')).toEqual({
      command: 'xdg-open',
      args: [url],
    });
    expect(resolveOsBrowserCommand(url, 'win32')).toEqual({
      command: 'rundll32.exe',
      args: ['url.dll,FileProtocolHandler', url],
    });
  });

  it('throws on unsupported platform', () => {
    expect(() =>
      resolveOsBrowserCommand(url, 'freebsd' as NodeJS.Platform),
    ).toThrow();
  });
});

describe('openExternalUrlOnHost', () => {
  it('invokes execFile with shell: false and exact arguments', async () => {
    const execFileFn = vi.fn().mockResolvedValue({ stdout: '', stderr: '' });
    const result = await openExternalUrlOnHost(
      'https://colab.research.google.com/',
      {
        execFileFn,
        platform: 'darwin',
      },
    );

    expect(result).toEqual({
      url: 'https://colab.research.google.com/',
      opened: true,
    });
    expect(execFileFn).toHaveBeenCalledTimes(1);
    expect(execFileFn).toHaveBeenCalledWith(
      '/usr/bin/open',
      ['https://colab.research.google.com/'],
      { shell: false, timeout: 10_000 },
    );
  });
});

describe('POST /api/system/open-url', () => {
  it('rejects cross-origin requests with 403', async () => {
    const req = new Request('http://127.0.0.1:3000/api/system/open-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Host: '127.0.0.1:3000',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ url: 'https://colab.research.google.com/' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('rejects disallowed schemes like file:// with 400', async () => {
    const req = new Request('http://127.0.0.1:3000/api/system/open-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Host: '127.0.0.1:3000',
        Origin: 'http://127.0.0.1:3000',
      },
      body: JSON.stringify({ url: 'file:///etc/passwd' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error?: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error?.code).toBe('INVALID_INPUT');
  });
});

describe('desktop external link client helper', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates allowed client URLs and rejects unsafe schemes', () => {
    expect(
      validateClientExternalUrl('https://colab.research.google.com/'),
    ).toBe('https://colab.research.google.com/');
    expect(validateClientExternalUrl('http://127.0.0.1:8080/')).toBe(
      'http://127.0.0.1:8080/',
    );
    expect(() => validateClientExternalUrl('javascript:alert(1)')).toThrow();
    expect(() => validateClientExternalUrl('file:///etc/passwd')).toThrow();
  });

  it('falls back to Tauri opener IPC when /api/system/open-url fails', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('window', {
      location: { href: 'http://127.0.0.1:3000/instances' },
      __TAURI_INTERNALS__: { invoke },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: '无法打开系统浏览器：boom' },
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await openExternalUrlInDesktop('https://colab.research.google.com/');
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('plugin:opener|open_url', {
      url: 'https://colab.research.google.com/',
    });
  });

  it('throws when both host API and Tauri IPC fallback fail', async () => {
    const invoke = vi.fn().mockRejectedValue(new Error('ipc denied'));
    vi.stubGlobal('window', {
      location: { href: 'http://127.0.0.1:3000/instances' },
      __TAURI_INTERNALS__: { invoke },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: '无法打开系统浏览器：boom' },
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(
      openExternalUrlInDesktop('https://colab.research.google.com/'),
    ).rejects.toThrow('ipc denied');
  });
});
