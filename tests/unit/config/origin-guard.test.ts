import { describe, expect, it } from 'vitest';
import { assertSameOrigin } from '@/server/config/origin-guard';

describe('origin-guard', () => {
  it('allows same-origin loopback Origin header', () => {
    const req = new Request('http://127.0.0.1:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
      },
    });
    expect(assertSameOrigin(req)).toEqual({ ok: true });
  });

  it('allows localhost Referer when Origin is absent', () => {
    const req = new Request('http://localhost:3000/api/cli/config', {
      method: 'PATCH',
      headers: {
        host: 'localhost:3000',
        referer: 'http://localhost:3000/',
      },
    });
    expect(assertSameOrigin(req)).toEqual({ ok: true });
  });

  it('rejects missing Origin and Referer headers', () => {
    const req = new Request('http://127.0.0.1:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
      },
    });
    expect(assertSameOrigin(req).ok).toBe(false);
  });

  it('rejects cross-origin external Origin header (CSRF protection)', () => {
    const req = new Request('http://127.0.0.1:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://evil.example.com',
      },
    });
    expect(assertSameOrigin(req).ok).toBe(false);
  });

  it('rejects mismatched loopback port', () => {
    const req = new Request('http://127.0.0.1:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:9999',
      },
    });
    expect(assertSameOrigin(req).ok).toBe(false);
  });

  it('rejects non-loopback Host header', () => {
    const req = new Request('http://192.168.1.10:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        host: '192.168.1.10:3000',
        origin: 'http://192.168.1.10:3000',
      },
    });
    expect(assertSameOrigin(req).ok).toBe(false);
  });
});
