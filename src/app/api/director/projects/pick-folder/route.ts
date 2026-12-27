import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  errorJson,
  guardSameOrigin,
  okJson,
} from '@/server/http/response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);

export async function POST(request: Request) {
  const originError = guardSameOrigin(request);
  if (originError) return originError;

  if (process.platform !== 'darwin') {
    return errorJson(
      'INVALID_INPUT',
      '当前系统暂不支持原生文件夹选择器，请直接粘贴项目目录的绝对路径。',
      400,
    );
  }

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/osascript',
      ['-e', 'POSIX path of (choose folder with prompt "选择视频项目工作目录")'],
      {
        shell: false,
        timeout: 60_000,
      },
    );
    const picked = stdout.trim().replace(/\/+$/, '');
    if (!picked) {
      return errorJson('INVALID_INPUT', '未选择任何目录', 400);
    }
    return okJson({ path: picked });
  } catch {
    return errorJson('INVALID_INPUT', '已取消选择目录', 400);
  }
}
