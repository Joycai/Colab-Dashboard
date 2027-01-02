import 'server-only';
import { spawn } from 'node:child_process';
import { getServerEnv } from '@/server/config/env';
import { ColabAdapterError } from './errors';

export interface ColabCommandOutput {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024; // 1 MiB per stream

/**
 * Executes `colab` with explicit argv (`shell: false`) and closed stdin
 * so read-only commands never block waiting for interactive OAuth input.
 */
export async function runColabCommand(
  binaryPath: string,
  args: string[],
  options: {
    timeoutMs?: number;
    maxOutputBytes?: number;
  } = {},
): Promise<ColabCommandOutput> {
  const envCfg = getServerEnv();
  const timeoutMs = options.timeoutMs ?? envCfg.colabCliTimeoutMs;
  const maxBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;

  return new Promise<ColabCommandOutput>((resolve, reject) => {
    let stdoutBytes = 0;
    let stderrBytes = 0;
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let timedOut = false;
    let settled = false;
    let killTimer: NodeJS.Timeout | undefined;

    const child = spawn(binaryPath, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NO_COLOR: '1',
        TERM: 'dumb',
        COLUMNS: '120',
        PYTHONUNBUFFERED: '1',
      },
    });

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore if process already exited
          }
        }
      }, 2_000);
      killTimer.unref();
    }, timeoutMs);
    timeoutHandle.unref();

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdoutBytes < maxBytes) {
        const remaining = maxBytes - stdoutBytes;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        stdoutChunks.push(slice);
        stdoutBytes += slice.length;
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrBytes < maxBytes) {
        const remaining = maxBytes - stderrBytes;
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        stderrChunks.push(slice);
        stderrBytes += slice.length;
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      if (killTimer) clearTimeout(killTimer);

      const errCode = (err as NodeJS.ErrnoException).code;
      if (errCode === 'ENOENT') {
        reject(
          new ColabAdapterError(
            'CLI_NOT_FOUND',
            `找不到 colab 可执行文件：${binaryPath}`,
            { cause: err },
          ),
        );
        return;
      }
      reject(
        new ColabAdapterError(
          'CLI_EXEC_ERROR',
          `启动 colab 子进程失败：${err.message}`,
          { cause: err },
        ),
      );
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      if (killTimer) clearTimeout(killTimer);

      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');

      if (timedOut) {
        reject(
          new ColabAdapterError(
            'TIMEOUT',
            `执行 colab ${args[0] ?? ''} 超时（${timeoutMs}ms）`,
            { details: stderr || stdout },
          ),
        );
        return;
      }

      resolve({
        exitCode: code,
        stdout,
        stderr,
        timedOut: false,
      });
    });
  });
}
