import 'server-only';
import { type ChildProcess, spawn } from 'node:child_process';
import type { ColabInstance, CreateInstanceInput } from '@/lib/schemas/instance';
import { ColabAdapterError } from './errors';
import { runColabCommand } from './exec';
import { isExpiredAuthOutput, isUnauthenticatedOutput } from './parsers';
import { redactSensitiveText } from './redactor';

export const DEFAULT_ASYNC_CREATE_TIMEOUT_MS = 10 * 60 * 1000;
const POST_EXIT_SYNC_GRACE_MS = 15_000;
const FAILED_RECORD_TTL_MS = 30 * 60 * 1000;
const DEFAULT_MOCK_ASYNC_CREATE_DELAY_MS = 1_800;
const MAX_CAPTURE_BYTES = 256 * 1024;
const CLEANUP_STOP_THRESHOLD_MS = 1_500;

interface CreationTaskRecord {
  sessionName: string;
  input: CreateInstanceInput;
  presetId?: string;
  status: 'provisioning' | 'failed';
  startedAt: string;
  startedAtMs: number;
  message: string;
  error?: string;
  rawDetails?: string;
  finishedAtMs?: number;
  processExitedOkAtMs?: number;
  cancelled: boolean;
  child?: ChildProcess;
  timeoutHandle?: NodeJS.Timeout;
  mockTimer?: NodeJS.Timeout;
  binaryPath?: string;
}

interface CreationGlobalStore {
  tasks: Map<string, CreationTaskRecord>;
  mockDelayMs: number;
}

const globalForCreation = globalThis as typeof globalThis & {
  __colabDashboardCreationState?: CreationGlobalStore;
};

function getCreationStore(): CreationGlobalStore {
  if (!globalForCreation.__colabDashboardCreationState) {
    globalForCreation.__colabDashboardCreationState = {
      tasks: new Map<string, CreationTaskRecord>(),
      mockDelayMs: DEFAULT_MOCK_ASYNC_CREATE_DELAY_MS,
    };
  }
  return globalForCreation.__colabDashboardCreationState;
}

export function setMockAsyncCreateDelayMs(ms: number): void {
  getCreationStore().mockDelayMs = Math.max(0, ms);
}

export function getMockAsyncCreateDelayMs(): number {
  return getCreationStore().mockDelayMs;
}

function terminateChildProcess(child: ChildProcess): void {
  if (child.killed || child.exitCode !== null) {
    return;
  }
  try {
    child.kill('SIGTERM');
    const forceTimer = setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 2_000);
    forceTimer.unref();
  } catch {
    // ignore
  }
}

export function resetCreationManagerState(): void {
  const store = getCreationStore();
  for (const task of store.tasks.values()) {
    task.cancelled = true;
    if (task.timeoutHandle) {
      clearTimeout(task.timeoutHandle);
    }
    if (task.mockTimer) {
      clearTimeout(task.mockTimer);
    }
    if (task.child) {
      terminateChildProcess(task.child);
    }
  }
  store.tasks.clear();
  store.mockDelayMs = DEFAULT_MOCK_ASYNC_CREATE_DELAY_MS;
}

export function buildColabNewArgs(input: CreateInstanceInput): string[] {
  const args = ['new'];
  if (input.sessionName) {
    args.push('-s', input.sessionName);
  }
  if (input.acceleratorType === 'gpu' && input.acceleratorModel) {
    args.push('--gpu', input.acceleratorModel.toUpperCase());
  } else if (input.acceleratorType === 'tpu' && input.acceleratorModel) {
    args.push('--tpu', input.acceleratorModel.toUpperCase());
  }
  if (input.highMem) {
    args.push('--high-mem');
  }
  return args;
}

function formatHardwareSummary(input: CreateInstanceInput): string {
  const base =
    input.acceleratorType === 'cpu'
      ? 'CPU'
      : `${input.acceleratorType.toUpperCase()} · ${input.acceleratorModel ?? ''}`;
  return input.highMem ? `${base} · High-RAM` : base;
}

function extractLastMeaningfulLine(
  text: string,
  options: { ignoreCreatingBanner?: boolean } = {},
): string | null {
  const lines = redactSensitiveText(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (line.length === 0) return false;
      if (
        options.ignoreCreatingBanner &&
        /^\[colab\]\s+Creating session\b/i.test(line)
      ) {
        return false;
      }
      return true;
    });
  if (lines.length === 0) return null;
  const last = lines[lines.length - 1];
  return last.length > 180 ? `${last.slice(0, 177)}...` : last;
}

function formatRawCliDetails(stdout: string, stderr: string): string | undefined {
  const cleanStderr = redactSensitiveText(stderr).trim();
  const cleanStdout = redactSensitiveText(stdout).trim();
  const parts: string[] = [];
  if (cleanStderr) parts.push(`[stderr]\n${cleanStderr}`);
  if (cleanStdout) parts.push(`[stdout]\n${cleanStdout}`);
  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

export function classifyCreateFailure(params: {
  stdout: string;
  stderr: string;
  timedOut: boolean;
  timeoutMs: number;
  input: CreateInstanceInput;
}): string {
  const { stdout, stderr, timedOut, timeoutMs, input } = params;
  const combined = `${stdout}\n${stderr}`;
  const hw = formatHardwareSummary(input);

  if (timedOut) {
    return `创建实例超时（已等待 ${Math.round(timeoutMs / 1000)} 秒），Colab 后端暂未分配到可用算力。`;
  }
  if (isUnauthenticatedOutput(combined) || isExpiredAuthOutput(combined)) {
    return '当前未登录或凭据已过期，无法创建实例。';
  }

  const httpMatch = combined.match(
    /backend returned http\s*(502|503|504)|service unavailable/i,
  );
  if (httpMatch) {
    const code = httpMatch[1] ?? '503';
    if (input.highMem) {
      return `Colab 后端返回 HTTP ${code}（${hw} 当前无可用资源或暂不支持该 High-RAM 规格），建议点击「去 High-RAM 重试」或切换其他显卡。`;
    }
    return `Colab 后端返回 HTTP ${code}（${hw} 当前算力紧张，CLI 自动重试后仍未分配到资源），建议稍后重试或切换其他显卡。`;
  }

  if (/allocation request for .* timed out|readtimeout/i.test(combined)) {
    return `Colab 分配请求超时（${hw}），请先刷新实例确认服务端是否已分配成功，或稍后重试。`;
  }

  if (/backend rejected accelerator/i.test(combined)) {
    return `Colab 后端拒绝了加速器 ${hw}（当前账号套餐或配额暂不支持该显卡），请切换其他显卡或 CPU。`;
  }

  if (
    /precondition failed|too many active sessions|quota|entitlement/i.test(
      combined,
    )
  ) {
    return '创建实例被 Colab 后端拒绝（配额、套餐权限或并发会话数上限）。';
  }

  const stderrLine = extractLastMeaningfulLine(stderr);
  const stdoutLine = extractLastMeaningfulLine(stdout, {
    ignoreCreatingBanner: true,
  });
  const summaryLine = stderrLine ?? stdoutLine;
  return summaryLine ? `创建 Colab 实例失败：${summaryLine}` : '创建 Colab 实例失败';
}

function toColabInstance(task: CreationTaskRecord): ColabInstance {
  return {
    sessionName: task.sessionName,
    endpoint: task.status === 'failed' ? 'failed' : 'provisioning',
    status: task.status,
    acceleratorType: task.input.acceleratorType,
    acceleratorModel: task.input.acceleratorModel ?? null,
    highMem: task.input.highMem,
    machineShape: task.input.highMem ? 'High-RAM' : 'Standard',
    variant:
      task.input.acceleratorType === 'cpu'
        ? 'DEFAULT'
        : task.input.acceleratorType.toUpperCase(),
    creationStartedAt: task.startedAt,
    creationMessage: task.message,
    ...(task.rawDetails ? { rawDetails: task.rawDetails } : {}),
    ...(task.error ? { creationError: task.error } : {}),
    ...(task.presetId ? { presetId: task.presetId } : {}),
  };
}

function triggerBestEffortStop(binaryPath: string, sessionName: string): void {
  void runColabCommand(binaryPath, ['stop', '-s', sessionName], {
    timeoutMs: 20_000,
  }).catch(() => undefined);
}

export function startAsyncInstanceCreation(options: {
  mode: 'real' | 'mock';
  input: CreateInstanceInput;
  presetId?: string;
  binaryPath?: string;
  timeoutMs?: number;
  onMockComplete?: (input: CreateInstanceInput) => Promise<void>;
}): ColabInstance {
  const sessionName = options.input.sessionName?.trim();
  if (!sessionName) {
    throw new ColabAdapterError('INVALID_INPUT', '异步创建实例必须提供会话名称');
  }

  const store = getCreationStore();
  const existing = store.tasks.get(sessionName);
  if (existing && existing.status === 'provisioning') {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      `会话 '${sessionName}' 正在创建中，请勿重复提交`,
    );
  }
  if (existing) {
    store.tasks.delete(sessionName);
  }

  const nowMs = Date.now();
  const task: CreationTaskRecord = {
    sessionName,
    input: {
      ...options.input,
      sessionName,
    },
    presetId: options.presetId,
    status: 'provisioning',
    startedAt: new Date(nowMs).toISOString(),
    startedAtMs: nowMs,
    message: `正在向 Colab 申请 ${formatHardwareSummary(options.input)} 运行时…`,
    cancelled: false,
    binaryPath: options.binaryPath,
  };

  store.tasks.set(sessionName, task);

  if (options.mode === 'mock') {
    const delayMs = getMockAsyncCreateDelayMs();
    task.mockTimer = setTimeout(() => {
      task.mockTimer = undefined;
      if (task.cancelled) {
        store.tasks.delete(sessionName);
        return;
      }

      const finishPromise = options.onMockComplete
        ? options.onMockComplete(task.input)
        : Promise.resolve();

      void finishPromise
        .then(() => {
          if (task.cancelled) {
            store.tasks.delete(sessionName);
            return;
          }
          // Mock adapter updates its store synchronously once this resolves
          if (store.tasks.get(sessionName) === task) {
            store.tasks.delete(sessionName);
          }
        })
        .catch((err: unknown) => {
          if (task.cancelled) {
            store.tasks.delete(sessionName);
            return;
          }
          task.status = 'failed';
          task.finishedAtMs = Date.now();
          task.error = redactSensitiveText(
            err instanceof Error ? err.message : 'Mock 创建实例失败',
          );
          task.message = '创建失败';
        });
    }, delayMs);
    task.mockTimer.unref();

    return toColabInstance(task);
  }

  const binaryPath = options.binaryPath;
  if (!binaryPath) {
    store.tasks.delete(sessionName);
    throw new ColabAdapterError('CLI_NOT_FOUND', '未找到可用的 colab CLI 可执行文件');
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_ASYNC_CREATE_TIMEOUT_MS;
  const args = buildColabNewArgs(task.input);

  const child = spawn(binaryPath, args, {
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NO_COLOR: '1',
      TERM: 'dumb',
      COLUMNS: '120',
      PYTHONUNBUFFERED: '1',
      COLAB_CLI_REQUEST_TIMEOUT:
        process.env.COLAB_CLI_REQUEST_TIMEOUT ?? '180',
    },
  });
  task.child = child;

  let stdoutBytes = 0;
  let stderrBytes = 0;
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  let timedOut = false;

  const appendChunk = (
    chunk: Buffer,
    chunks: Buffer[],
    currentBytes: number,
    isStderr: boolean,
  ): number => {
    let nextBytes = currentBytes;
    if (nextBytes < MAX_CAPTURE_BYTES) {
      const remaining = MAX_CAPTURE_BYTES - nextBytes;
      const slice =
        chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      chunks.push(slice);
      nextBytes += slice.length;
    }
    const line = extractLastMeaningfulLine(chunk.toString('utf8'), {
      ignoreCreatingBanner: !isStderr,
    });
    if (line && !task.cancelled && task.status === 'provisioning') {
      task.message = line;
    }
    return nextBytes;
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBytes = appendChunk(chunk, stdoutChunks, stdoutBytes, false);
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    stderrBytes = appendChunk(chunk, stderrChunks, stderrBytes, true);
  });

  task.timeoutHandle = setTimeout(() => {
    timedOut = true;
    terminateChildProcess(child);
  }, timeoutMs);
  task.timeoutHandle.unref();

  child.on('error', (err) => {
    if (task.timeoutHandle) {
      clearTimeout(task.timeoutHandle);
      task.timeoutHandle = undefined;
    }
    if (task.cancelled) {
      if (store.tasks.get(sessionName) === task) {
        store.tasks.delete(sessionName);
      }
      return;
    }
    const errCode = (err as NodeJS.ErrnoException).code;
    task.status = 'failed';
    task.finishedAtMs = Date.now();
    task.error =
      errCode === 'ENOENT'
        ? `找不到 colab 可执行文件：${binaryPath}`
        : redactSensitiveText(`启动 colab 子进程失败：${err.message}`);
    task.message = '创建失败';
  });

  child.on('close', (code) => {
    if (task.timeoutHandle) {
      clearTimeout(task.timeoutHandle);
      task.timeoutHandle = undefined;
    }
    task.child = undefined;

    if (task.cancelled) {
      if (store.tasks.get(sessionName) === task) {
        store.tasks.delete(sessionName);
      }
      if (Date.now() - task.startedAtMs > CLEANUP_STOP_THRESHOLD_MS || code === 0) {
        triggerBestEffortStop(binaryPath, sessionName);
      }
      return;
    }

    if (code === 0 && !timedOut) {
      task.processExitedOkAtMs = Date.now();
      task.message = '实例已分配，正在同步运行时状态…';
      return;
    }

    const stdout = Buffer.concat(stdoutChunks).toString('utf8');
    const stderr = Buffer.concat(stderrChunks).toString('utf8');

    task.status = 'failed';
    task.finishedAtMs = Date.now();
    task.rawDetails = formatRawCliDetails(stdout, stderr);
    task.error = classifyCreateFailure({
      stdout,
      stderr,
      timedOut,
      timeoutMs,
      input: task.input,
    });
    task.message = '创建失败';
  });

  return toColabInstance(task);
}

export function cancelOrDismissCreationTask(sessionName: string): {
  cancelled: boolean;
  dismissed: boolean;
  previousStatus: 'provisioning' | 'failed';
} | null {
  const store = getCreationStore();
  const task = store.tasks.get(sessionName);
  if (!task) {
    return null;
  }

  if (task.status === 'failed') {
    store.tasks.delete(sessionName);
    return {
      cancelled: false,
      dismissed: true,
      previousStatus: 'failed',
    };
  }

  task.cancelled = true;
  if (task.timeoutHandle) {
    clearTimeout(task.timeoutHandle);
    task.timeoutHandle = undefined;
  }
  if (task.mockTimer) {
    clearTimeout(task.mockTimer);
    task.mockTimer = undefined;
  }

  store.tasks.delete(sessionName);

  if (task.child) {
    terminateChildProcess(task.child);
  }

  if (
    task.binaryPath &&
    (Date.now() - task.startedAtMs > CLEANUP_STOP_THRESHOLD_MS ||
      task.processExitedOkAtMs !== undefined)
  ) {
    triggerBestEffortStop(task.binaryPath, sessionName);
  }

  return {
    cancelled: true,
    dismissed: false,
    previousStatus: 'provisioning',
  };
}

export function reconcileAndMergeCreationTasks(
  liveInstances: ColabInstance[],
): ColabInstance[] {
  const store = getCreationStore();
  const now = Date.now();
  const liveNames = new Set(liveInstances.map((item) => item.sessionName));

  for (const [name, task] of store.tasks.entries()) {
    if (task.cancelled) {
      store.tasks.delete(name);
      continue;
    }
    if (liveNames.has(name)) {
      store.tasks.delete(name);
      continue;
    }
    if (
      task.status === 'failed' &&
      task.finishedAtMs !== undefined &&
      now - task.finishedAtMs > FAILED_RECORD_TTL_MS
    ) {
      store.tasks.delete(name);
      continue;
    }
    if (
      task.status === 'provisioning' &&
      task.processExitedOkAtMs !== undefined &&
      now - task.processExitedOkAtMs > POST_EXIT_SYNC_GRACE_MS
    ) {
      store.tasks.delete(name);
    }
  }

  const synthetic = Array.from(store.tasks.values())
    .sort((a, b) => b.startedAtMs - a.startedAtMs)
    .map(toColabInstance);

  return [...synthetic, ...liveInstances];
}

export function getCreationTaskAsInstance(
  sessionName: string,
): ColabInstance | null {
  const task = getCreationStore().tasks.get(sessionName);
  if (!task || task.cancelled) {
    return null;
  }
  return toColabInstance(task);
}
