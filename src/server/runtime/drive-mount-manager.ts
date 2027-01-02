import 'server-only';
import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import type { StudioDriveMountResponse } from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { locateColabBinary } from '@/server/colab/locator';
import { extractOAuthUrl } from '@/server/colab/parsers';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';
import {
  registerProcessCleanup,
  terminateChildProcess,
} from '@/server/process/cleanup';

const MOUNT_TTL_MS = 5 * 60 * 1000;
const START_WAIT_MS = 12_000;
const CONFIRM_WAIT_MS = 30_000;

interface ActiveDriveMountSession {
  mountId: string;
  sessionName: string;
  child: ChildProcess;
  stdoutBuffer: string;
  stderrBuffer: string;
  closed: boolean;
  cancelled?: boolean;
  exitCode: number | null;
  ttlTimer: NodeJS.Timeout;
  onDataListeners: Set<() => void>;
  onCloseListeners: Set<() => void>;
}

interface DriveMountGlobalStore {
  activeSessions: Map<string, ActiveDriveMountSession>;
  mountedSessions: Set<string>;
}

const MAX_TAIL_BUFFER_CHARS = 16_384;

function appendTailBuffer(current: string, chunkText: string): string {
  const combined = current + chunkText;
  if (combined.length <= MAX_TAIL_BUFFER_CHARS) {
    return combined;
  }
  return combined.slice(-MAX_TAIL_BUFFER_CHARS);
}

const globalForDriveMount = globalThis as typeof globalThis & {
  __colabDashboardDriveMountState?: DriveMountGlobalStore;
};

function getDriveMountStore(): DriveMountGlobalStore {
  if (!globalForDriveMount.__colabDashboardDriveMountState) {
    globalForDriveMount.__colabDashboardDriveMountState = {
      activeSessions: new Map(),
      mountedSessions: new Set(),
    };
    registerProcessCleanup('runtime-drive-mount', () => {
      cleanupAllActiveMounts();
    });
  }
  return globalForDriveMount.__colabDashboardDriveMountState;
}

function cleanupAllActiveMounts(): void {
  const store = getDriveMountStore();
  for (const session of store.activeSessions.values()) {
    session.cancelled = true;
    clearTimeout(session.ttlTimer);
    terminateChildProcess(session.child);
  }
  store.activeSessions.clear();
}

function cleanupActiveMount(expectedId?: string): boolean {
  const store = getDriveMountStore();
  if (!expectedId) {
    const hadAny = store.activeSessions.size > 0;
    cleanupAllActiveMounts();
    return hadAny;
  }
  for (const [sessName, active] of store.activeSessions.entries()) {
    if (active.mountId === expectedId) {
      active.cancelled = true;
      clearTimeout(active.ttlTimer);
      terminateChildProcess(active.child);
      store.activeSessions.delete(sessName);
      return true;
    }
  }
  return false;
}

export function markSessionDriveMounted(
  sessionName: string,
  mounted: boolean,
): void {
  const store = getDriveMountStore();
  if (mounted) {
    store.mountedSessions.add(sessionName);
  } else {
    store.mountedSessions.delete(sessionName);
  }
}

export function isSessionDriveMounted(sessionName?: string | null): boolean | null {
  if (!sessionName) return null;
  return getDriveMountStore().mountedSessions.has(sessionName) ? true : null;
}

export function cleanupDriveMountForSession(sessionName: string): void {
  const store = getDriveMountStore();
  store.mountedSessions.delete(sessionName);
  const existing = store.activeSessions.get(sessionName);
  if (existing) {
    cleanupActiveMount(existing.mountId);
  }
}

export async function startDriveMount(
  sessionName: string,
): Promise<StudioDriveMountResponse> {
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }

  const envCfg = getServerEnv();
  if (envCfg.cliMode === 'mock') {
    markSessionDriveMounted(sessionName, true);
    return {
      state: 'mounted',
      sessionName,
      message: 'Mock 模式已模拟挂载 Google Drive 到 /content/drive',
    };
  }

  const existingForSession = getDriveMountStore().activeSessions.get(sessionName);
  if (existingForSession) {
    cleanupActiveMount(existingForSession.mountId);
  }

  const settings = await readSettings();
  const located = await locateColabBinary({
    customCliPath: settings.customCliPath,
    envCliPath: envCfg.colabCliPath,
  });

  if (!located.found || !located.binaryPath) {
    throw new ColabAdapterError(
      'CLI_NOT_FOUND',
      located.error ?? '未找到可用的 colab CLI 可执行文件',
    );
  }

  const mountId = randomUUID();
  const child = spawn(
    located.binaryPath,
    ['drivemount', '-s', sessionName, '/content/drive'],
    {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        NO_COLOR: '1',
        TERM: 'dumb',
        COLUMNS: '500',
      },
    },
  );
  child.stdin?.on('error', () => undefined);

  const session: ActiveDriveMountSession = {
    mountId,
    sessionName,
    child,
    stdoutBuffer: '',
    stderrBuffer: '',
    closed: false,
    exitCode: null,
    onDataListeners: new Set(),
    onCloseListeners: new Set(),
    ttlTimer: setTimeout(() => {
      cleanupActiveMount(mountId);
    }, MOUNT_TTL_MS),
  };
  session.ttlTimer.unref();

  getDriveMountStore().activeSessions.set(sessionName, session);

  child.stdout?.on('data', (chunk: Buffer) => {
    session.stdoutBuffer = appendTailBuffer(
      session.stdoutBuffer,
      chunk.toString('utf8'),
    );
    for (const cb of session.onDataListeners) cb();
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    session.stderrBuffer = appendTailBuffer(
      session.stderrBuffer,
      chunk.toString('utf8'),
    );
    for (const cb of session.onDataListeners) cb();
  });

  child.on('error', () => {
    if (session.closed) return;
    session.closed = true;
    session.exitCode = 1;
    clearTimeout(session.ttlTimer);
    if (getDriveMountStore().activeSessions.get(sessionName)?.mountId === mountId) {
      getDriveMountStore().activeSessions.delete(sessionName);
    }
    for (const cb of session.onCloseListeners) cb();
  });

  child.on('close', (code) => {
    if (session.closed) return;
    session.closed = true;
    session.exitCode = code;
    clearTimeout(session.ttlTimer);
    if (getDriveMountStore().activeSessions.get(sessionName)?.mountId === mountId) {
      getDriveMountStore().activeSessions.delete(sessionName);
    }
    for (const cb of session.onCloseListeners) cb();
  });

  return new Promise<StudioDriveMountResponse>((resolve, reject) => {
    let settled = false;

    const checkState = () => {
      if (settled) return;
      const combined = `${session.stderrBuffer}\n${session.stdoutBuffer}`;
      const authUrl = extractOAuthUrl(combined) ?? undefined;

      if (
        authUrl ||
        /Opened the authorization page|Press Enter after you have granted access/i.test(
          combined,
        )
      ) {
        settled = true;
        cleanupListeners();
        resolve({
          state: 'awaiting_confirm',
          mountId,
          sessionName,
          ...(authUrl ? { authUrl } : {}),
          message:
            '请在系统自动打开的浏览器页面（或上方链接）中完成 Google Drive 访问授权，然后点击「我已完成授权」继续挂载。',
        });
        return;
      }

      if (session.closed) {
        settled = true;
        cleanupListeners();
        if (session.exitCode === 0) {
          markSessionDriveMounted(sessionName, true);
          resolve({
            state: 'mounted',
            sessionName,
            message: '已成功将 Google Drive 挂载至实例 /content/drive',
          });
          return;
        }
        reject(
          new ColabAdapterError(
            'CLI_EXEC_ERROR',
            '执行 colab drivemount 失败',
            { details: redactSensitiveText(combined).trim() || undefined },
          ),
        );
      }
    };

    const timeoutHandle = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      cleanupActiveMount(mountId);
      reject(
        new ColabAdapterError(
          'TIMEOUT',
          '等待 colab drivemount 响应超时，请检查实例状态或稍后重试。',
          {
            details:
              redactSensitiveText(
                `${session.stderrBuffer}\n${session.stdoutBuffer}`,
              ).trim() || undefined,
          },
        ),
      );
    }, START_WAIT_MS);
    timeoutHandle.unref();

    const cleanupListeners = () => {
      clearTimeout(timeoutHandle);
      session.onDataListeners.delete(checkState);
      session.onCloseListeners.delete(checkState);
    };

    session.onDataListeners.add(checkState);
    session.onCloseListeners.add(checkState);
    checkState();
  });
}

export async function confirmDriveMount(
  mountId: string,
): Promise<StudioDriveMountResponse> {
  const store = getDriveMountStore();
  let session: ActiveDriveMountSession | undefined;
  for (const candidate of store.activeSessions.values()) {
    if (candidate.mountId === mountId) {
      session = candidate;
      break;
    }
  }

  if (!session || session.closed) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      'Drive 挂载会话不存在或已过期，请重新点击「挂载 Google Drive」。',
    );
  }

  if (!session.child.stdin || session.child.stdin.destroyed) {
    cleanupActiveMount(mountId);
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      'Drive 挂载进程标准输入流不可用，请重新发起挂载。',
    );
  }

  session.child.stdin.write('\n', () => undefined);
  session.child.stdin.end();

  return new Promise<StudioDriveMountResponse>((resolve, reject) => {
    let settled = false;

    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanupListeners();

      if (session.cancelled) {
        reject(
          new ColabAdapterError(
            'INVALID_INPUT',
            '已取消 Google Drive 挂载操作。',
          ),
        );
        return;
      }

      if (session.exitCode === 0) {
        markSessionDriveMounted(session.sessionName, true);
        resolve({
          state: 'mounted',
          sessionName: session.sessionName,
          message: 'Google Drive 已成功挂载到实例 /content/drive',
        });
        return;
      }

      const tail = `${session.stderrBuffer}\n${session.stdoutBuffer}`;
      reject(
        new ColabAdapterError(
          'CLI_EXEC_ERROR',
          'Google Drive 授权确认后挂载失败，请确认已完成同意步骤并重试。',
          { details: redactSensitiveText(tail).trim() || undefined },
        ),
      );
    };

    const timeoutHandle = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      cleanupActiveMount(mountId);
      reject(
        new ColabAdapterError(
          'TIMEOUT',
          '确认 Google Drive 挂载超时，请重试。',
        ),
      );
    }, CONFIRM_WAIT_MS);
    timeoutHandle.unref();

    const cleanupListeners = () => {
      clearTimeout(timeoutHandle);
      session.onCloseListeners.delete(onClose);
    };

    session.onCloseListeners.add(onClose);
    if (session.closed) {
      onClose();
    }
  });
}

export async function cancelDriveMount(
  mountId?: string,
): Promise<StudioDriveMountResponse> {
  cleanupActiveMount(mountId);
  return {
    state: 'cancelled',
    message: '已取消 Google Drive 挂载流程。',
  };
}
