import 'server-only';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function stripDefaultPort(host: string, protocol: string): string {
  const lower = host.toLowerCase();
  if (protocol === 'http:' && lower.endsWith(':80')) {
    return lower.slice(0, -3);
  }
  if (protocol === 'https:' && lower.endsWith(':443')) {
    return lower.slice(0, -4);
  }
  return lower;
}

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const endIdx = trimmed.indexOf(']');
    if (endIdx !== -1) {
      return trimmed.slice(0, endIdx + 1);
    }
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx === -1 ? trimmed : trimmed.slice(0, colonIdx);
}

export function isLoopbackHost(hostOrHostname: string): boolean {
  const hostname = extractHostname(hostOrHostname);
  return LOOPBACK_HOSTS.has(hostname);
}

export type OriginCheckResult =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Enforces same-origin & loopback verification on mutating Route Handlers
 * to prevent cross-site requests from triggering local Colab CLI actions.
 */
export function assertSameOrigin(request: Request): OriginCheckResult {
  const hostHeader =
    request.headers.get('host') ??
    (() => {
      try {
        return new URL(request.url).host;
      } catch {
        return '';
      }
    })();

  if (!hostHeader) {
    return { ok: false, reason: '请求缺少 Host 头' };
  }

  if (!isLoopbackHost(hostHeader)) {
    return { ok: false, reason: '仅允许来自本机回环地址的变更请求' };
  }

  const originHeader = request.headers.get('origin');
  const refererHeader = request.headers.get('referer');
  const sourceHeader = originHeader || refererHeader;

  if (!sourceHeader) {
    return { ok: false, reason: '缺少 Origin 或 Referer 同源校验头' };
  }

  let parsedSource: URL;
  try {
    parsedSource = new URL(sourceHeader);
  } catch {
    return { ok: false, reason: 'Origin 或 Referer 格式非法' };
  }

  if (parsedSource.protocol !== 'http:' && parsedSource.protocol !== 'https:') {
    return { ok: false, reason: '不允许的请求来源协议' };
  }

  if (!isLoopbackHost(parsedSource.hostname)) {
    return { ok: false, reason: '请求来源不是本机回环地址' };
  }

  const normalizedSourceHost = stripDefaultPort(
    parsedSource.host,
    parsedSource.protocol,
  );
  const normalizedTargetHost = stripDefaultPort(
    hostHeader,
    parsedSource.protocol,
  );

  if (normalizedSourceHost !== normalizedTargetHost) {
    return { ok: false, reason: '请求 Origin 与服务 Host 不一致' };
  }

  return { ok: true };
}
