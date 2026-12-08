import 'server-only';
import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { AuthLoginResponse } from '@/lib/schemas/auth';
import { ColabAdapterError } from './errors';
import { extractOAuthUrl } from './parsers';
import { redactSensitiveText } from './redactor';

const LOGIN_SESSION_TTL_MS = 5 * 60 * 1000;
const START_WAIT_MS = 10_000;
const SUBMIT_WAIT_MS = 20_000;

interface ActiveLoginSession {
  loginId: string;
  child: ChildProcess;
  stdoutBuffer: string;
  stderrBuffer: string;
  closed: boolean;
  exitCode: number | null;
  ttlTimer: NodeJS.Timeout;
  expiresAt: string;
  onDataListeners: Set<() => void>;
  onCloseListeners: Set<() => void>;
}

interface LoginGlobalStore {
  activeSession: ActiveLoginSession | null;
}

const globalForLogin = globalThis as typeof globalThis & {
  __colabDashboardLoginState?: LoginGlobalStore;
};

function getLoginStore(): LoginGlobalStore {
  if (!globalForLogin.__colabDashboardLoginState) {
    globalForLogin.__colabDashboardLoginState = { activeSession: null };
  }
  return globalForLogin.__colabDashboardLoginState;
}

function terminateChild(child: ChildProcess): void {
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

function cleanupActiveSession(expectedId?: string): boolean {
  const store = getLoginStore();
  const active = store.activeSession;
  if (!active) {
    return false;
  }
  if (expectedId && active.loginId !== expectedId) {
    return false;
  }
  clearTimeout(active.ttlTimer);
  terminateChild(active.child);
  store.activeSession = null;
  return true;
}

export async function startLoginSession(
  binaryPath: string,
): Promise<AuthLoginResponse> {
  // Ensure at most one pending interactive login process exists
  cleanupActiveSession();

  const loginId = randomUUID();
  const expiresAt = new Date(Date.now() + LOGIN_SESSION_TTL_MS).toISOString();

  const child = spawn(binaryPath, ['whoami'], {
    shell: false,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      NO_COLOR: '1',
      TERM: 'dumb',
      COLUMNS: '120',
    },
  });

  const session: ActiveLoginSession = {
    loginId,
    child,
    stdoutBuffer: '',
    stderrBuffer: '',
    closed: false,
    exitCode: null,
    expiresAt,
    onDataListeners: new Set(),
    onCloseListeners: new Set(),
    ttlTimer: setTimeout(() => {
      cleanupActiveSession(loginId);
    }, LOGIN_SESSION_TTL_MS),
  };
  session.ttlTimer.unref();

  getLoginStore().activeSession = session;

  child.stdout?.on('data', (chunk: Buffer) => {
    if (session.stdoutBuffer.length < 16_384) {
      session.stdoutBuffer += chunk.toString('utf8');
    }
    for (const cb of session.onDataListeners) cb();
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    if (session.stderrBuffer.length < 16_384) {
      session.stderrBuffer += chunk.toString('utf8');
    }
    for (const cb of session.onDataListeners) cb();
  });

  child.on('error', () => {
    session.closed = true;
    session.exitCode = 1;
    for (const cb of session.onCloseListeners) cb();
  });

  child.on('close', (code) => {
    session.closed = true;
    session.exitCode = code;
    clearTimeout(session.ttlTimer);
    if (getLoginStore().activeSession?.loginId === loginId) {
      getLoginStore().activeSession = null;
    }
    for (const cb of session.onCloseListeners) cb();
  });

  return new Promise<AuthLoginResponse>((resolve, reject) => {
    let settled = false;

    const checkState = () => {
      if (settled) return;
      const combined = `${session.stderrBuffer}\n${session.stdoutBuffer}`;
      const authUrl = extractOAuthUrl(combined);

      if (authUrl) {
        settled = true;
        cleanupListeners();
        resolve({
          state: 'awaiting_code',
          loginId,
          authUrl,
          expiresAt,
          cliCommand: 'colab usage',
          message:
            '请在浏览器中打开授权链接完成 Google 登录，并将页面显示的授权码粘贴回下方输入框。',
        });
        return;
      }

      if (session.closed) {
        settled = true;
        cleanupListeners();
        if (session.exitCode === 0) {
          resolve({
            state: 'already_authenticated',
            cliCommand: 'colab usage',
            message: '当前本地 Colab CLI 已处于登录状态。',
          });
          return;
        }
        reject(
          new ColabAdapterError(
            'CLI_EXEC_ERROR',
            '启动 Colab OAuth 登录流程失败',
            { details: redactSensitiveText(combined) },
          ),
        );
      }
    };

    const startTimeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      cleanupActiveSession(loginId);
      reject(
        new ColabAdapterError(
          'TIMEOUT',
          '等待 colab CLI 生成授权链接超时，可在终端手动运行 colab usage 完成登录。',
        ),
      );
    }, START_WAIT_MS);
    startTimeout.unref();

    const cleanupListeners = () => {
      clearTimeout(startTimeout);
      session.onDataListeners.delete(checkState);
      session.onCloseListeners.delete(checkState);
    };

    session.onDataListeners.add(checkState);
    session.onCloseListeners.add(checkState);
    checkState();
  });
}

export async function submitLoginCode(
  loginId: string,
  code: string,
): Promise<AuthLoginResponse> {
  const store = getLoginStore();
  const session = store.activeSession;

  if (!session || session.loginId !== loginId || session.closed) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '登录会话不存在或已过期，请重新点击「开始登录」获取新的授权链接。',
    );
  }

  // Write the authorization code to stdin once and close stdin; NEVER log `code`.
  if (!session.child.stdin || session.child.stdin.destroyed) {
    cleanupActiveSession(loginId);
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '登录进程标准输入流不可用，请重新发起登录。',
    );
  }

  const prevStdoutLen = session.stdoutBuffer.length;
  const prevStderrLen = session.stderrBuffer.length;

  session.child.stdin.write(`${code}\n`);
  session.child.stdin.end();

  return new Promise<AuthLoginResponse>((resolve, reject) => {
    let settled = false;

    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanupListeners();

      if (session.exitCode === 0) {
        resolve({
          state: 'completed',
          cliCommand: 'colab usage',
          message: 'Colab OAuth 登录已完成，凭据已保存至系统密钥环。',
        });
        return;
      }

      const tail = `${session.stderrBuffer.slice(prevStderrLen)}\n${session.stdoutBuffer.slice(prevStdoutLen)}`;
      reject(
        new ColabAdapterError(
          'UNAUTHENTICATED',
          '授权码验证失败或已失效，请重新发起登录。',
          { details: redactSensitiveText(tail) || undefined },
        ),
      );
    };

    const submitTimeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      cleanupActiveSession(loginId);
      reject(
        new ColabAdapterError(
          'TIMEOUT',
          '交换 Google OAuth 令牌超时，请重新发起登录。',
        ),
      );
    }, SUBMIT_WAIT_MS);
    submitTimeout.unref();

    const cleanupListeners = () => {
      clearTimeout(submitTimeout);
      session.onCloseListeners.delete(onClose);
    };

    session.onCloseListeners.add(onClose);
    if (session.closed) {
      onClose();
    }
  });
}

export async function cancelLoginSession(
  loginId?: string,
): Promise<AuthLoginResponse> {
  cleanupActiveSession(loginId);
  return {
    state: 'cancelled',
    cliCommand: 'colab usage',
    message: '已取消当前登录流程并清理后台进程。',
  };
}
