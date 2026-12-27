import 'server-only';
import { execFile as execFileCb, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';

const execFileAsync = promisify(execFileCb);

const UNSAFE_URL_CHARS = /[\u0000-\u001f\u007f\s]/;

export const externalUrlRequestSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, '请提供链接地址')
    .max(2048, '链接长度不能超过 2048 个字符'),
});

export function parseSafeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('链接地址无效或长度超出限制');
  }
  if (UNSAFE_URL_CHARS.test(trimmed)) {
    throw new Error('链接地址包含非法空白或控制字符');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('链接地址格式无效');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`仅允许打开 http/https 链接，已拒绝协议：${parsed.protocol}`);
  }

  return parsed.toString();
}

export function resolveOsBrowserCommand(
  url: string,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform === 'darwin') {
    return { command: '/usr/bin/open', args: [url] };
  }
  if (platform === 'linux') {
    return { command: 'xdg-open', args: [url] };
  }
  if (platform === 'win32') {
    return { command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] };
  }
  throw new Error(`当前操作系统（${platform}）暂不支持拉起默认浏览器`);
}

export type ExecFileLike = (
  file: string,
  args: string[],
  options: { shell: false; timeout: number },
) => Promise<unknown>;

export async function openExternalUrlOnHost(
  rawUrl: string,
  deps?: {
    execFileFn?: ExecFileLike;
    platform?: NodeJS.Platform;
  },
): Promise<{ url: string; opened: true }> {
  const safeUrl = parseSafeExternalUrl(rawUrl);
  const platform = deps?.platform ?? process.platform;
  const { command, args } = resolveOsBrowserCommand(safeUrl, platform);

  if (platform === 'linux' && !deps?.execFileFn) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(command, args, {
        shell: false,
        detached: true,
        stdio: 'ignore',
      });
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve();
      });
    });
    return { url: safeUrl, opened: true };
  }

  const run = deps?.execFileFn ?? execFileAsync;

  await run(command, args, {
    shell: false,
    timeout: 10_000,
  });

  return { url: safeUrl, opened: true };
}
