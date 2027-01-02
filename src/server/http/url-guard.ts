import 'server-only';
import dns from 'node:dns/promises';
import net from 'node:net';
import { ColabAdapterError } from '@/server/colab/errors';

export interface LoopbackUrlOptions {
  allowLocalhost?: boolean;
}

export interface OutboundUrlOptions {
  allowLoopback?: boolean;
}

function isIpv4PrivateOrSpecial(ip: string, allowLoopback: boolean): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return !allowLoopback; // Loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isIpv6PrivateOrSpecial(rawIp: string, allowLoopback: boolean): boolean {
  const ip = rawIp.toLowerCase().split('%')[0] ?? rawIp.toLowerCase();
  if (ip === '::') return true;
  if (ip === '::1') return !allowLoopback;

  // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice('::ffff:'.length);
    if (net.isIPv4(rest)) {
      return isIpv4PrivateOrSpecial(rest, allowLoopback);
    }
    const hexParts = rest.split(':');
    if (hexParts.length === 2) {
      const high = Number.parseInt(hexParts[0], 16);
      const low = Number.parseInt(hexParts[1], 16);
      if (Number.isFinite(high) && Number.isFinite(low)) {
        const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
        return isIpv4PrivateOrSpecial(ipv4, allowLoopback);
      }
    }
    return true;
  }

  // Unique local fc00::/7 (fc.. / fd..)
  if (/^f[cd][0-9a-f]{2}:/.test(ip) || /^f[cd]:/.test(ip)) return true;
  // Link-local fe80::/10
  if (/^fe[89ab][0-9a-f]:/.test(ip) || /^fe[89ab]:/.test(ip)) return true;
  // Multicast ff00::/8
  if (ip.startsWith('ff')) return true;
  // NAT64 well-known prefix 64:ff9b::/96
  if (/^64:ff9b:/.test(ip)) return true;
  // 6to4 2002::/16 and Teredo 2001:0000::/32 transition prefixes
  if (ip.startsWith('2002:')) return true;
  if (/^2001:0{0,4}:/.test(ip)) return true;
  // Deprecated IPv4-compatible IPv6 ::a.b.c.d or ::xxxx:xxxx
  if (ip.startsWith('::') && ip !== '::' && ip !== '::1') {
    const rest = ip.slice(2);
    if (net.isIPv4(rest)) return isIpv4PrivateOrSpecial(rest, allowLoopback);
    if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(rest)) return true;
  }

  return false;
}

export function isBlockedIpAddress(ip: string, allowLoopback = false): boolean {
  const normalized = ip.replace(/^\[|\]$/g, '').trim();
  const kind = net.isIP(normalized);
  if (kind === 4) {
    return isIpv4PrivateOrSpecial(normalized, allowLoopback);
  }
  if (kind === 6) {
    return isIpv6PrivateOrSpecial(normalized, allowLoopback);
  }
  return true;
}

/**
 * Ensures a URL points strictly to an HTTP loopback endpoint (`127.0.0.1`,
 * optionally `localhost`) without embedded credentials.
 */
export function assertLoopbackHttpUrl(
  rawUrl: string,
  options: LoopbackUrlOptions = {},
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ColabAdapterError('INVALID_INPUT', '无效的本地回环服务地址');
  }

  if (parsed.protocol !== 'http:') {
    throw new ColabAdapterError('INVALID_INPUT', '本地回环服务仅允许 HTTP 协议');
  }
  if (parsed.username || parsed.password) {
    throw new ColabAdapterError('INVALID_INPUT', '本地回环服务地址禁止包含凭据');
  }

  const host = parsed.hostname.toLowerCase();
  const allowedHosts = options.allowLocalhost
    ? ['127.0.0.1', 'localhost']
    : ['127.0.0.1'];
  if (!allowedHosts.includes(host)) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      `本地服务地址仅允许 ${allowedHosts.join(' / ')}`,
    );
  }

  const portNum = parsed.port ? Number(parsed.port) : 80;
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new ColabAdapterError('INVALID_INPUT', '本地回环服务端口无效');
  }

  return parsed;
}

function isLocalhostName(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  return lower === 'localhost' || lower.endsWith('.localhost');
}

/**
 * Validates an outbound HTTP(S) URL against SSRF by blocking private,
 * link-local, metadata, multicast, and (unless opted in) loopback addresses.
 */
export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: OutboundUrlOptions = {},
): Promise<URL> {
  const allowLoopback = options.allowLoopback ?? false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ColabAdapterError('INVALID_INPUT', '无效的目标 URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ColabAdapterError('INVALID_INPUT', '仅允许 http:// 或 https:// 协议');
  }
  if (parsed.username || parsed.password) {
    throw new ColabAdapterError('INVALID_INPUT', '目标 URL 禁止包含内嵌凭据');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').trim();
  if (!hostname) {
    throw new ColabAdapterError('INVALID_INPUT', '目标 URL 缺少主机名');
  }

  if (isLocalhostName(hostname)) {
    if (!allowLoopback) {
      throw new ColabAdapterError('INVALID_INPUT', '禁止访问本机回环地址');
    }
    return parsed;
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIpAddress(hostname, allowLoopback)) {
      throw new ColabAdapterError('INVALID_INPUT', '禁止访问内网或受保留的 IP 地址');
    }
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new ColabAdapterError('CLI_EXEC_ERROR', `无法解析目标主机名：${hostname}`);
  }

  if (resolved.length === 0) {
    throw new ColabAdapterError('CLI_EXEC_ERROR', `目标主机名未解析到任何 IP：${hostname}`);
  }

  for (const record of resolved) {
    if (isBlockedIpAddress(record.address, allowLoopback)) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        '目标主机解析到内网或受保留的 IP 地址，已拒绝访问',
      );
    }
  }

  return parsed;
}

const MAX_REDIRECT_HOPS = 3;

/**
 * Performs fetch with manual redirect handling, validating each hop via
 * `assertSafeOutboundUrl` to prevent redirect-based SSRF bypasses.
 */
export async function fetchWithSafeRedirects(
  initialUrl: string,
  init: RequestInit = {},
  options: OutboundUrlOptions & { maxRedirects?: number } = {},
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECT_HOPS;
  let currentUrl = (await assertSafeOutboundUrl(initialUrl, options)).toString();
  let currentInit: RequestInit = init;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetch(currentUrl, {
      ...currentInit,
      redirect: 'manual',
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return response;
      }
      if (hop >= maxRedirects) {
        await response.body?.cancel().catch(() => undefined);
        throw new ColabAdapterError('INVALID_INPUT', '目标 URL 重定向次数过多');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const validatedNext = await assertSafeOutboundUrl(nextUrl, options);
      await response.body?.cancel().catch(() => undefined);

      // Never forward sensitive auth/cookie headers across origins on redirect.
      if (validatedNext.origin !== new URL(currentUrl).origin && currentInit.headers) {
        const nextHeaders = new Headers(currentInit.headers);
        nextHeaders.delete('authorization');
        nextHeaders.delete('cookie');
        currentInit = { ...currentInit, headers: nextHeaders };
      }
      currentUrl = validatedNext.toString();
      continue;
    }

    return response;
  }

  throw new ColabAdapterError('INVALID_INPUT', '目标 URL 重定向次数过多');
}
