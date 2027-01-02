import 'server-only';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ColabAdapterError } from '@/server/colab/errors';

const execFileAsync = promisify(execFile);

export type PickFolderResult =
  | { cancelled: false; path: string }
  | { cancelled: true; path: null };

/**
 * Opens a native macOS folder picker dialog via `/usr/bin/osascript`,
 * distinguishing user cancellation (-128) from real execution errors.
 */
export async function pickLocalFolder(): Promise<PickFolderResult> {
  if (process.platform !== 'darwin') {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '当前平台暂不支持系统目录选择对话框，请直接粘贴项目路径。',
    );
  }

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/osascript',
      [
        '-e',
        'try',
        '-e',
        'POSIX path of (choose folder with prompt "请选择本地视频项目目录")',
        '-e',
        'on error number -128',
        '-e',
        'return ""',
        '-e',
        'end try',
      ],
      {
        shell: false,
        timeout: 60_000,
      },
    );
    const trimmed = stdout.trim().replace(/\/+$/, '');
    if (!trimmed) {
      return { cancelled: true, path: null };
    }
    return { cancelled: false, path: trimmed };
  } catch (err) {
    const stderr =
      err && typeof err === 'object' && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr ?? '')
        : '';
    if (stderr.includes('-128')) {
      return { cancelled: true, path: null };
    }
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '无法唤起系统目录选择对话框，请直接粘贴项目路径。',
      { details: stderr.slice(0, 300) || undefined },
    );
  }
}
