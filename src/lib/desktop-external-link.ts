import { ApiClientError, apiRequest } from '@/lib/api-client';

interface TauriInternalsLike {
  invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export function isTauriDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function validateClientExternalUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`仅支持在系统浏览器中打开 http/https 链接（当前协议：${parsed.protocol}）`);
  }
  return parsed.toString();
}

export async function openExternalUrlInDesktop(rawUrl: string): Promise<void> {
  const safeUrl = validateClientExternalUrl(rawUrl);

  let hostError: unknown = null;
  try {
    await apiRequest<{ url: string; opened: boolean }>('/api/system/open-url', {
      method: 'POST',
      body: JSON.stringify({ url: safeUrl }),
    });
    return;
  } catch (err) {
    // Do not bypass intentional 400/403 server-side security rejections via IPC fallback.
    if (
      err instanceof ApiClientError &&
      err.status >= 400 &&
      err.status < 500 &&
      err.status !== 404
    ) {
      throw err;
    }
    hostError = err;
  }

  const internals =
    typeof window !== 'undefined'
      ? (window as Window & { __TAURI_INTERNALS__?: TauriInternalsLike })
          .__TAURI_INTERNALS__
      : undefined;

  if (typeof internals?.invoke === 'function') {
    await internals.invoke('plugin:opener|open_url', { url: safeUrl });
    return;
  }

  throw hostError instanceof Error
    ? hostError
    : new Error('无法唤起系统默认浏览器');
}
