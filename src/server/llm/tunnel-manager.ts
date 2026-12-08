import 'server-only';
import { type ChildProcess, spawn } from 'node:child_process';
import net from 'node:net';
import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import type { LlmTunnelStatus } from '@/lib/schemas/llm';
import { ColabAdapterError } from '@/server/colab/errors';
import { locateColabBinary } from '@/server/colab/locator';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';
import { buildSafeColabProxyCommand } from '@/server/studio/tunnel-manager';

interface ManagedLlmTunnel {
  sessionName: string;
  mode: 'real' | 'mock';
  localPort: number;
  remotePort: number;
  localUrl: string;
  baseUrl: string;
  portFallback: boolean;
  child: ChildProcess | null;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  serverReady: boolean;
  loadedModels: string[];
  apiKey?: string | null;
  error?: string;
  updatedAt: string;
}

interface LlmTunnelGlobalStore {
  tunnels: Map<string, ManagedLlmTunnel>;
}

const globalForLlmTunnels = globalThis as typeof globalThis & {
  __colabDashboardLlmTunnels?: LlmTunnelGlobalStore;
};

function getLlmTunnelStore(): LlmTunnelGlobalStore {
  if (!globalForLlmTunnels.__colabDashboardLlmTunnels) {
    globalForLlmTunnels.__colabDashboardLlmTunnels = {
      tunnels: new Map(),
    };
  }
  return globalForLlmTunnels.__colabDashboardLlmTunnels;
}

async function isTcpPortOpen(port: number, timeoutMs = 800): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function tryBindLoopbackPort(port: number): Promise<number | null> {
  return new Promise<number | null>((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(null));
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => resolve(null));
        return;
      }
      const boundPort = addr.port;
      server.close((err) => {
        resolve(err ? null : boundPort);
      });
    });
  });
}

async function allocatePreferredOrEphemeralPort(
  preferredPort: number,
): Promise<{ port: number; portFallback: boolean }> {
  const preferred = await tryBindLoopbackPort(preferredPort);
  if (preferred !== null) {
    return { port: preferred, portFallback: false };
  }
  const fallback = await tryBindLoopbackPort(0);
  if (fallback === null) {
    throw new ColabAdapterError('CLI_EXEC_ERROR', '无法分配本地回环转发端口');
  }
  return { port: fallback, portFallback: true };
}

function terminateProcess(child: ChildProcess | null): void {
  if (!child || child.killed || child.exitCode !== null) {
    return;
  }
  try {
    child.kill('SIGTERM');
    const timer = setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 2_000);
    timer.unref();
  } catch {
    // ignore
  }
}

export async function probeLlmServer(
  localUrl: string,
  apiKey?: string | null,
  timeoutMs = 2_000,
): Promise<{ serverReady: boolean; loadedModels: string[] }> {
  let serverReady = false;
  try {
    const healthResp = await fetch(`${localUrl}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    serverReady = healthResp.ok;
  } catch {
    serverReady = false;
  }

  let loadedModels: string[] = [];
  if (serverReady) {
    try {
      const headers: Record<string, string> = {};
      if (apiKey?.trim()) {
        headers.Authorization = `Bearer ${apiKey.trim()}`;
      }
      const modelsResp = await fetch(`${localUrl}/v1/models`, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
      if (modelsResp.ok) {
        const json = (await modelsResp.json()) as {
          data?: Array<{ id?: unknown }>;
        };
        if (Array.isArray(json.data)) {
          loadedModels = json.data
            .map((item) => (typeof item?.id === 'string' ? item.id : null))
            .filter((item): item is string => Boolean(item));
        }
      }
    } catch {
      loadedModels = [];
    }
  }

  return { serverReady, loadedModels };
}

function toPublicTunnelStatus(entry: ManagedLlmTunnel): LlmTunnelStatus {
  return {
    sessionName: entry.sessionName,
    status: entry.status,
    localPort: entry.localPort,
    remotePort: entry.remotePort,
    localUrl: entry.localUrl,
    baseUrl: entry.baseUrl,
    portFallback: entry.portFallback,
    serverReady: entry.serverReady,
    loadedModels: entry.loadedModels,
    mode: entry.mode,
    ...(entry.error ? { error: entry.error } : {}),
    updatedAt: entry.updatedAt,
  };
}

export async function getLlmTunnelStatus(
  sessionName?: string | null,
  apiKeyOverride?: string | null,
): Promise<LlmTunnelStatus | null> {
  if (!sessionName || !SESSION_NAME_REGEX.test(sessionName)) {
    return null;
  }
  const entry = getLlmTunnelStore().tunnels.get(sessionName);
  if (!entry) {
    return null;
  }

  if (apiKeyOverride !== undefined) {
    entry.apiKey = apiKeyOverride;
  }

  if (entry.mode === 'real') {
    if (entry.child && entry.child.exitCode !== null) {
      entry.status = 'error';
      entry.serverReady = false;
      entry.loadedModels = [];
      entry.updatedAt = new Date().toISOString();
    } else if (entry.status === 'connected') {
      const probe = await probeLlmServer(entry.localUrl, entry.apiKey, 1_500);
      entry.serverReady = probe.serverReady;
      entry.loadedModels = probe.loadedModels;
      entry.updatedAt = new Date().toISOString();
    }
  }

  return toPublicTunnelStatus(entry);
}

export async function ensureLlmTunnel(options: {
  sessionName: string;
  remotePort: number;
  preferredLocalPort: number;
  apiKey?: string | null;
  mockModelAlias?: string;
}): Promise<LlmTunnelStatus> {
  const { sessionName, remotePort, preferredLocalPort, apiKey } = options;
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }

  const envCfg = getServerEnv();
  const store = getLlmTunnelStore();
  const existing = store.tunnels.get(sessionName);

  if (envCfg.cliMode === 'mock') {
    if (
      existing &&
      existing.mode === 'mock' &&
      existing.status === 'connected' &&
      existing.remotePort === remotePort
    ) {
      existing.apiKey = apiKey ?? existing.apiKey;
      if (options.mockModelAlias) {
        existing.loadedModels = [options.mockModelAlias];
      }
      existing.serverReady = true;
      existing.updatedAt = new Date().toISOString();
      return toPublicTunnelStatus(existing);
    }

    const localUrl = `http://127.0.0.1:${preferredLocalPort}`;
    const mockEntry: ManagedLlmTunnel = {
      sessionName,
      mode: 'mock',
      localPort: preferredLocalPort,
      remotePort,
      localUrl,
      baseUrl: `${localUrl}/v1`,
      portFallback: false,
      child: null,
      status: 'connected',
      serverReady: true,
      loadedModels: [options.mockModelAlias ?? 'qwen4-35b-a3b-uncensored'],
      apiKey,
      updatedAt: new Date().toISOString(),
    };
    store.tunnels.set(sessionName, mockEntry);
    return toPublicTunnelStatus(mockEntry);
  }

  if (
    existing &&
    existing.mode === 'real' &&
    existing.child &&
    existing.child.exitCode === null &&
    existing.remotePort === remotePort &&
    (existing.localPort === preferredLocalPort || existing.portFallback)
  ) {
    const portOpen = await isTcpPortOpen(existing.localPort);
    if (portOpen) {
      existing.apiKey = apiKey ?? existing.apiKey;
      const probe = await probeLlmServer(existing.localUrl, existing.apiKey, 2_000);
      existing.status = 'connected';
      existing.serverReady = probe.serverReady;
      existing.loadedModels = probe.loadedModels;
      existing.error = undefined;
      existing.updatedAt = new Date().toISOString();
      return toPublicTunnelStatus(existing);
    }
    terminateProcess(existing.child);
    store.tunnels.delete(sessionName);
  } else if (existing) {
    terminateProcess(existing.child);
    store.tunnels.delete(sessionName);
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

  const proxyCommand = buildSafeColabProxyCommand(
    located.binaryPath,
    sessionName,
  );
  const { port: localPort, portFallback } =
    await allocatePreferredOrEphemeralPort(preferredLocalPort);
  const localUrl = `http://127.0.0.1:${localPort}`;

  let stderrTail = '';
  const child = spawn(
    'ssh',
    [
      '-N',
      '-T',
      '-L',
      `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`,
      '-o',
      `ProxyCommand=${proxyCommand}`,
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ServerAliveInterval=30',
      '-o',
      'ServerAliveCountMax=3',
      '-o',
      'StrictHostKeyChecking=no',
      '-o',
      'UserKnownHostsFile=/dev/null',
      'root@colab',
    ],
    {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NO_COLOR: '1',
      },
    },
  );

  const entry: ManagedLlmTunnel = {
    sessionName,
    mode: 'real',
    localPort,
    remotePort,
    localUrl,
    baseUrl: `${localUrl}/v1`,
    portFallback,
    child,
    status: 'connecting',
    serverReady: false,
    loadedModels: [],
    apiKey,
    updatedAt: new Date().toISOString(),
  };
  store.tunnels.set(sessionName, entry);

  child.stderr?.on('data', (chunk: Buffer) => {
    const next = `${stderrTail}${chunk.toString('utf8')}`;
    stderrTail = next.slice(-4096);
  });

  child.on('error', (err) => {
    entry.status = 'error';
    entry.serverReady = false;
    entry.loadedModels = [];
    entry.error = redactSensitiveText(err.message);
    entry.updatedAt = new Date().toISOString();
  });

  child.on('close', (code) => {
    if (entry.status !== 'error') {
      entry.status = 'error';
    }
    entry.serverReady = false;
    entry.loadedModels = [];
    entry.error =
      entry.error ??
      (redactSensitiveText(stderrTail).trim() ||
        `LLM API SSH 隧道已关闭（exit ${code ?? 'unknown'}）`);
    entry.updatedAt = new Date().toISOString();
  });

  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      const msg =
        redactSensitiveText(stderrTail).trim() ||
        `SSH 隧道启动失败（exit ${child.exitCode}）`;
      entry.status = 'error';
      entry.error = msg;
      entry.updatedAt = new Date().toISOString();
      throw new ColabAdapterError('CLI_EXEC_ERROR', '建立 LLM API 本地隧道失败', {
        details: msg,
      });
    }

    const open = await isTcpPortOpen(localPort, 600);
    if (open) {
      const probe = await probeLlmServer(localUrl, apiKey, 1_500);
      entry.status = 'connected';
      entry.serverReady = probe.serverReady;
      entry.loadedModels = probe.loadedModels;
      entry.error = undefined;
      entry.updatedAt = new Date().toISOString();
      return toPublicTunnelStatus(entry);
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  terminateProcess(child);
  store.tunnels.delete(sessionName);
  throw new ColabAdapterError(
    'TIMEOUT',
    '建立到 Colab 实例的 LLM API 端口转发超时',
    {
      details: redactSensitiveText(stderrTail).trim() || undefined,
    },
  );
}

export function closeLlmTunnel(sessionName: string): boolean {
  const store = getLlmTunnelStore();
  const entry = store.tunnels.get(sessionName);
  if (!entry) {
    return false;
  }
  terminateProcess(entry.child);
  store.tunnels.delete(sessionName);
  return true;
}

export function closeAllLlmTunnels(): void {
  const store = getLlmTunnelStore();
  for (const entry of store.tunnels.values()) {
    terminateProcess(entry.child);
  }
  store.tunnels.clear();
}
