import 'server-only';
import { type ChildProcess } from 'node:child_process';
import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import type { StudioTunnelStatus } from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import { assertLoopbackHttpUrl } from '@/server/http/url-guard';
import {
  registerProcessCleanup,
  terminateChildProcess,
} from '@/server/process/cleanup';
import {
  allocateLoopbackPort,
  isTcpPortOpen,
} from '@/server/runtime/loopback';
import { registerDomainTunnelCloser } from '@/server/runtime/session-deployment-coordinator';
import {
  buildSafeColabProxyCommand,
  findColabSshPublicKey,
  resolveColabSshPreflight,
  shellEscapeSingleQuote,
  spawnColabSshForward,
} from '@/server/runtime/ssh-tunnel';

export {
  buildSafeColabProxyCommand,
  findColabSshPublicKey,
  shellEscapeSingleQuote,
};

interface ManagedTunnel {
  sessionName: string;
  mode: 'real' | 'mock';
  localPort: number;
  localUrl: string;
  child: ChildProcess | null;
  status: 'connecting' | 'connected' | 'error';
  comfyReady: boolean;
  error?: string;
  updatedAt: string;
}

interface TunnelGlobalStore {
  tunnels: Map<string, ManagedTunnel>;
  inFlight: Map<string, Promise<StudioTunnelStatus>>;
  generations: Map<string, number>;
}

const globalForTunnels = globalThis as typeof globalThis & {
  __colabDashboardStudioTunnels?: TunnelGlobalStore;
};

function getTunnelStore(): TunnelGlobalStore {
  if (!globalForTunnels.__colabDashboardStudioTunnels) {
    globalForTunnels.__colabDashboardStudioTunnels = {
      tunnels: new Map(),
      inFlight: new Map(),
      generations: new Map(),
    };
    registerProcessCleanup('studio-tunnels', closeAllStudioTunnels);
    registerDomainTunnelCloser('studio', (sessionName) => {
      closeStudioTunnel(sessionName);
    });
  }
  return globalForTunnels.__colabDashboardStudioTunnels;
}

export async function probeComfyHttp(
  localUrl: string,
  timeoutMs = 2_000,
): Promise<boolean> {
  try {
    const safeBase = assertLoopbackHttpUrl(localUrl).origin;
    const resp = await fetch(`${safeBase}/system_stats`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    return resp.ok;
  } catch {
    return false;
  }
}

function toPublicTunnelStatus(entry: ManagedTunnel): StudioTunnelStatus {
  return {
    sessionName: entry.sessionName,
    status: entry.status,
    localPort: entry.localPort,
    localUrl: entry.localUrl,
    comfyReady: entry.comfyReady,
    mode: entry.mode,
    ...(entry.error ? { error: entry.error } : {}),
    updatedAt: entry.updatedAt,
  };
}

export async function getTunnelStatus(
  sessionName?: string,
): Promise<StudioTunnelStatus | null> {
  if (!sessionName) {
    return null;
  }
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    return null;
  }
  const entry = getTunnelStore().tunnels.get(sessionName);
  if (!entry) {
    return null;
  }

  if (entry.mode === 'real') {
    if (entry.child && entry.child.exitCode !== null) {
      entry.status = 'error';
      entry.comfyReady = false;
      entry.updatedAt = new Date().toISOString();
    } else if (entry.status === 'connected') {
      entry.comfyReady = await probeComfyHttp(entry.localUrl, 1_500);
      entry.updatedAt = new Date().toISOString();
    }
  }

  return toPublicTunnelStatus(entry);
}

export async function ensureStudioTunnel(
  sessionName: string,
): Promise<StudioTunnelStatus> {
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }

  const envCfg = getServerEnv();
  const store = getTunnelStore();
  const existing = store.tunnels.get(sessionName);

  if (envCfg.cliMode === 'mock') {
    if (existing && existing.mode === 'mock' && existing.status === 'connected') {
      existing.comfyReady = true;
      existing.updatedAt = new Date().toISOString();
      return toPublicTunnelStatus(existing);
    }

    const mockEntry: ManagedTunnel = {
      sessionName,
      mode: 'mock',
      localPort: 18188,
      localUrl: 'http://127.0.0.1:18188',
      child: null,
      status: 'connected',
      comfyReady: true,
      updatedAt: new Date().toISOString(),
    };
    store.tunnels.set(sessionName, mockEntry);
    return toPublicTunnelStatus(mockEntry);
  }

  const pending = store.inFlight.get(sessionName);
  if (pending) {
    return pending;
  }

  const startGen = store.generations.get(sessionName) ?? 0;
  const connectPromise = (async (): Promise<StudioTunnelStatus> => {
    const currentExisting = store.tunnels.get(sessionName);
    if (
      currentExisting &&
      currentExisting.mode === 'real' &&
      currentExisting.child &&
      currentExisting.child.exitCode === null
    ) {
      const portOpen = await isTcpPortOpen(currentExisting.localPort);
      if (portOpen) {
        currentExisting.status = 'connected';
        currentExisting.comfyReady = await probeComfyHttp(
          currentExisting.localUrl,
          2_000,
        );
        currentExisting.error = undefined;
        currentExisting.updatedAt = new Date().toISOString();
        return toPublicTunnelStatus(currentExisting);
      }
      terminateChildProcess(currentExisting.child);
      store.tunnels.delete(sessionName);
    }

    const { sshBinary, proxyCommand } = await resolveColabSshPreflight(
      sessionName,
      '未找到 SSH 公钥，无法建立到 Colab 的隧道',
    );
    const { port: localPort } = await allocateLoopbackPort();
    const localUrl = `http://127.0.0.1:${localPort}`;

    if ((store.generations.get(sessionName) ?? 0) !== startGen) {
      throw new ColabAdapterError('CLI_EXEC_ERROR', 'SSH 隧道在建立过程中已被关闭');
    }

    let stderrTail = '';
    const child = spawnColabSshForward({
      sshBinary,
      proxyCommand,
      localPort,
      remotePort: 8188,
    });

    const entry: ManagedTunnel = {
      sessionName,
      mode: 'real',
      localPort,
      localUrl,
      child,
      status: 'connecting',
      comfyReady: false,
      updatedAt: new Date().toISOString(),
    };
    store.tunnels.set(sessionName, entry);

    child.stderr?.on('data', (chunk: Buffer) => {
      const next = `${stderrTail}${chunk.toString('utf8')}`;
      stderrTail = next.slice(-4096);
    });

    child.on('error', (err) => {
      entry.status = 'error';
      entry.comfyReady = false;
      entry.error = redactSensitiveText(err.message);
      entry.updatedAt = new Date().toISOString();
    });

    child.on('close', (code) => {
      if (entry.status !== 'error') {
        entry.status = 'error';
      }
      entry.comfyReady = false;
      entry.error =
        entry.error ??
        (redactSensitiveText(stderrTail).trim() ||
          `SSH 隧道已关闭（exit ${code ?? 'unknown'}）`);
      entry.updatedAt = new Date().toISOString();
    });

    // Wait up to 12s for local SSH forward listener to open
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      if (store.tunnels.get(sessionName) !== entry) {
        terminateChildProcess(child);
        throw new ColabAdapterError('CLI_EXEC_ERROR', 'SSH 隧道在建立过程中已被关闭');
      }

      if (child.exitCode !== null) {
        const msg =
          redactSensitiveText(stderrTail).trim() ||
          `SSH 隧道启动失败（exit ${child.exitCode}）`;
        entry.status = 'error';
        entry.error = msg;
        entry.updatedAt = new Date().toISOString();
        terminateChildProcess(child);
        if (store.tunnels.get(sessionName) === entry) {
          store.tunnels.delete(sessionName);
        }
        throw new ColabAdapterError('CLI_EXEC_ERROR', '建立 SSH 本地隧道失败', {
          details: msg,
        });
      }

      const open = await isTcpPortOpen(localPort, 600);
      if (open) {
        entry.status = 'connected';
        entry.comfyReady = await probeComfyHttp(localUrl, 1_500);
        entry.error = undefined;
        entry.updatedAt = new Date().toISOString();
        return toPublicTunnelStatus(entry);
      }
      await new Promise((r) => setTimeout(r, 350));
    }

    terminateChildProcess(child);
    if (store.tunnels.get(sessionName) === entry) {
      store.tunnels.delete(sessionName);
    }
    throw new ColabAdapterError(
      'TIMEOUT',
      '建立到 Colab 实例的 SSH 端口转发隧道超时',
      {
        details: redactSensitiveText(stderrTail).trim() || undefined,
      },
    );
  })();

  store.inFlight.set(sessionName, connectPromise);
  try {
    return await connectPromise;
  } finally {
    if (store.inFlight.get(sessionName) === connectPromise) {
      store.inFlight.delete(sessionName);
    }
  }
}

export function closeStudioTunnel(sessionName: string): boolean {
  const store = getTunnelStore();
  store.generations.set(sessionName, (store.generations.get(sessionName) ?? 0) + 1);
  store.inFlight.delete(sessionName);
  const entry = store.tunnels.get(sessionName);
  if (!entry) {
    return false;
  }
  terminateChildProcess(entry.child);
  store.tunnels.delete(sessionName);
  return true;
}

export function closeAllStudioTunnels(): void {
  const store = getTunnelStore();
  for (const sessionName of store.inFlight.keys()) {
    store.generations.set(sessionName, (store.generations.get(sessionName) ?? 0) + 1);
  }
  for (const sessionName of store.tunnels.keys()) {
    store.generations.set(sessionName, (store.generations.get(sessionName) ?? 0) + 1);
  }
  store.inFlight.clear();
  for (const entry of store.tunnels.values()) {
    terminateChildProcess(entry.child);
  }
  store.tunnels.clear();
}
