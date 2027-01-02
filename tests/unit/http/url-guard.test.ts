import { describe, expect, it } from 'vitest';
import {
  assertLoopbackHttpUrl,
  assertSafeOutboundUrl,
  isBlockedIpAddress,
} from '@/server/http/url-guard';

describe('url-guard SSRF & loopback protections', () => {
  it('allows valid 127.0.0.1 HTTP loopback URLs and rejects remote/credentialed URLs', () => {
    expect(assertLoopbackHttpUrl('http://127.0.0.1:8188/system_stats').port).toBe('8188');
    expect(() => assertLoopbackHttpUrl('https://127.0.0.1:8188')).toThrow();
    expect(() => assertLoopbackHttpUrl('http://127.0.0.1:8188', { allowLocalhost: false })).not.toThrow();
    expect(() => assertLoopbackHttpUrl('http://localhost:8188')).toThrow();
    expect(assertLoopbackHttpUrl('http://localhost:8188', { allowLocalhost: true }).hostname).toBe('localhost');
    expect(() => assertLoopbackHttpUrl('http://user:pass@127.0.0.1:8188')).toThrow();
    expect(() => assertLoopbackHttpUrl('http://example.com:8188')).toThrow();
  });

  it('blocks private, metadata, link-local, CGNAT, and transition IPv6 addresses', () => {
    const blocked = [
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.5',
      '192.168.1.1',
      '224.0.0.1',
      '::',
      '::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::127.0.0.1',
      'fc00::1',
      'fd12::1',
      'fe80::1',
      'ff02::1',
      '64:ff9b::1',
      '2002:7f00:1::',
      '2001:0000::1',
    ];
    for (const ip of blocked) {
      expect(isBlockedIpAddress(ip, false), `expected ${ip} to be blocked`).toBe(true);
    }

    expect(isBlockedIpAddress('127.0.0.1', true)).toBe(false);
    expect(isBlockedIpAddress('::1', true)).toBe(false);
    expect(isBlockedIpAddress('8.8.8.8', false)).toBe(false);
  });

  it('blocks loopback/metadata outbound URLs unless allowLoopback is enabled', async () => {
    await expect(assertSafeOutboundUrl('http://127.0.0.1:8080/health')).rejects.toThrow();
    await expect(assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow();
    await expect(assertSafeOutboundUrl('http://localhost:18080/v1')).rejects.toThrow();
    await expect(assertSafeOutboundUrl('ftp://example.com/file')).rejects.toThrow();
    await expect(assertSafeOutboundUrl('https://user:pass@example.com/')).rejects.toThrow();
    await expect(
      assertSafeOutboundUrl('http://127.0.0.1:18080/v1', { allowLoopback: true }),
    ).resolves.toBeInstanceOf(URL);
  });
});
