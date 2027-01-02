import 'server-only';
import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { generateHfGgufLlmPythonScript } from '@/lib/deployments/hf-gguf-llm';
import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  type HfGgufLlmDeploymentConfig,
} from '@/lib/schemas/deployment';
import type {
  LlmChatRequest,
  LlmChatResponse,
  LlmRuntimePrepareRequest,
  LlmRuntimeSnapshot,
  LlmTunnelRequest,
} from '@/lib/schemas/llm';
import { ColabAdapterError } from '@/server/colab/errors';
import { locateColabBinary } from '@/server/colab/locator';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';
import { assertLoopbackHttpUrl } from '@/server/http/url-guard';
import { registerProcessCleanup } from '@/server/process/cleanup';
import {
  cancelOtherDeploymentsForSession,
  registerDeploymentCancelHandler,
} from '@/server/runtime/session-deployment-coordinator';
import {
  isSessionDriveMounted,
  markSessionDriveMounted,
} from '@/server/runtime/drive-mount-manager';
import {
  closeLlmTunnel,
  ensureLlmTunnel,
  getLlmTunnelStatus,
} from './tunnel-manager';

interface PrepareLlmJobState {
  sessionName: string;
  gpuModel: string | null;
  useDriveCache: boolean;
  config: HfGgufLlmDeploymentConfig;
  apiKey: string | null;
  prepareState: 'idle' | 'preparing' | 'ready' | 'error';
  stageText: string;
  progressPercent: number;
  logLines: string[];
  child: ChildProcess | null;
  mockTimer: NodeJS.Timeout | null;
  killTimer: NodeJS.Timeout | null;
  exitSettleTimer: NodeJS.Timeout | null;
  connectionLostTimer: NodeJS.Timeout | null;
  settled: boolean;
  tempScriptPath: string | null;
  updatedAt: string;
}

const FATAL_CONNECTION_LOST_RE =
  /RuntimeError:\s*Connection was lost|WebSocketConnectionClosedException/i;

interface LlmRuntimeGlobalStore {
  prepares: Map<string, PrepareLlmJobState>;
}

const globalForLlmRuntime = globalThis as typeof globalThis & {
  __colabDashboardLlmRuntime?: LlmRuntimeGlobalStore;
};

function getLlmRuntimeStore(): LlmRuntimeGlobalStore {
  if (!globalForLlmRuntime.__colabDashboardLlmRuntime) {
    globalForLlmRuntime.__colabDashboardLlmRuntime = {
      prepares: new Map(),
    };
    registerProcessCleanup('llm-prepares', () => {
      const store = globalForLlmRuntime.__colabDashboardLlmRuntime;
      if (!store) return;
      for (const prep of store.prepares.values()) {
        prep.settled = true;
        terminatePrepareState(prep);
      }
      store.prepares.clear();
    });
  }
  return globalForLlmRuntime.__colabDashboardLlmRuntime;
}

// Register immediately at module load so cross-domain switches can tear down
// an active LLM tunnel even if no prepare job ran in this domain yet.
registerDeploymentCancelHandler('llm', (sessionName, options) => {
  cancelPrepareLlmRuntimeInternal(sessionName, options);
});

function appendLogLines(state: PrepareLlmJobState, chunkText: string): void {
  const lines = chunkText
    .split(/\r?\n/)
    .map((line) => redactSensitiveText(line).trim())
    .filter(Boolean);

  if (lines.length === 0) return;

  for (const line of lines) {
    state.logLines.push(line);
    if (line.includes('==> 1/5')) {
      state.stageText = '1/5 检查 GPU 显存与本地磁盘';
      state.progressPercent = 15;
    } else if (line.includes('==> 2/5')) {
      state.stageText = '2/5 校验权重缓存目录（Drive / NVMe）';
      state.progressPercent = 30;
    } else if (line.includes('==> 3/5')) {
      state.stageText = '3/5 安装或校验最新 llama.cpp CUDA 引擎';
      state.progressPercent = 52;
    } else if (line.includes('==> 4/5')) {
      state.stageText = '4/5 拉取或同步 Hugging Face GGUF 权重';
      state.progressPercent = 74;
    } else if (line.includes('==> 5/5')) {
      state.stageText = '5/5 启动 llama-server OpenAI API 并等待 /health 就绪';
      state.progressPercent = 90;
    } else if (line.includes('[DRIVE_MOUNTED_OK]')) {
      markSessionDriveMounted(state.sessionName, true);
    }

    if (
      state.prepareState === 'preparing' &&
      !state.connectionLostTimer &&
      FATAL_CONNECTION_LOST_RE.test(line)
    ) {
      state.connectionLostTimer = setTimeout(() => {
        state.connectionLostTimer = null;
        if (state.settled || state.prepareState !== 'preparing') return;
        const active = getLlmRuntimeStore().prepares.get(state.sessionName);
        if (active !== state) return;
        state.settled = true;
        terminatePrepareState(state);
        state.prepareState = 'error';
        state.stageText =
          'Colab 远端连接中断（Connection was lost），请点击「重新初始化」重试';
        state.logLines.push('[WATCHDOG] 检测到连接中断且进程未退出，已强制中止并释放状态');
        if (state.logLines.length > 80) {
          state.logLines = state.logLines.slice(-80);
        }
        state.updatedAt = new Date().toISOString();
      }, 6_000);
      state.connectionLostTimer.unref();
    }
  }

  if (state.logLines.length > 80) {
    state.logLines = state.logLines.slice(-80);
  }
  state.updatedAt = new Date().toISOString();
}

function terminatePrepareState(state: PrepareLlmJobState): void {
  if (state.mockTimer) {
    clearInterval(state.mockTimer);
    state.mockTimer = null;
  }
  if (state.exitSettleTimer) {
    clearTimeout(state.exitSettleTimer);
    state.exitSettleTimer = null;
  }
  if (state.connectionLostTimer) {
    clearTimeout(state.connectionLostTimer);
    state.connectionLostTimer = null;
  }
  if (state.killTimer) {
    clearTimeout(state.killTimer);
    state.killTimer = null;
  }
  const child = state.child;
  if (child && child.exitCode === null && child.signalCode === null) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    state.killTimer = setTimeout(() => {
      state.killTimer = null;
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 2_000);
    state.killTimer.unref();
  }
  if (state.tempScriptPath) {
    void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
    state.tempScriptPath = null;
  }
}

function isSameLlmTarget(
  a: HfGgufLlmDeploymentConfig,
  b: HfGgufLlmDeploymentConfig,
): boolean {
  return (
    a.hfRepoId === b.hfRepoId &&
    a.modelAlias === b.modelAlias &&
    a.quantPreference === b.quantPreference &&
    (a.customGgufFile ?? '') === (b.customGgufFile ?? '')
  );
}

function cancelPrepareLlmRuntimeInternal(
  sessionName: string,
  options?: { closeTunnel?: boolean },
): void {
  const store = getLlmRuntimeStore();
  const existing = store.prepares.get(sessionName);
  if (existing) {
    existing.settled = true;
    terminatePrepareState(existing);
    existing.prepareState = 'idle';
    existing.progressPercent = 0;
    existing.stageText = '已中止部署，可重新初始化或切换其他服务';
    existing.logLines.push('[CANCEL] 已中止当前 LLM 部署任务');
    if (existing.logLines.length > 80) {
      existing.logLines = existing.logLines.slice(-80);
    }
    existing.updatedAt = new Date().toISOString();
  }
  if (options?.closeTunnel) {
    closeLlmTunnel(sessionName);
  }
}

export async function cancelPrepareLlmRuntime(
  sessionName: string,
  options?: { closeTunnel?: boolean },
): Promise<LlmRuntimeSnapshot> {
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }
  cancelPrepareLlmRuntimeInternal(sessionName, options);
  return getLlmRuntimeSnapshot(sessionName);
}

export async function startPrepareLlmRuntime(
  input: LlmRuntimePrepareRequest,
): Promise<LlmRuntimeSnapshot> {
  if (!SESSION_NAME_REGEX.test(input.sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }
  const envCfg = getServerEnv();
  const store = getLlmRuntimeStore();

  // Always cancel any conflicting deployment on other domains (e.g. Studio/ComfyUI)
  cancelOtherDeploymentsForSession('llm', input.sessionName);

  const existing = store.prepares.get(input.sessionName);
  if (
    existing &&
    existing.prepareState === 'preparing' &&
    !input.force &&
    isSameLlmTarget(existing.config, input.config)
  ) {
    return getLlmRuntimeSnapshot(input.sessionName);
  }
  if (existing) {
    existing.settled = true;
    terminatePrepareState(existing);
  }
  // Close any stale tunnel pointing at the previous/dying llama-server instance.
  closeLlmTunnel(input.sessionName);

  const ephemeralApiKey = input.config.requireApiKey
    ? `sk-colab-${randomBytes(16).toString('hex')}`
    : null;

  const state: PrepareLlmJobState = {
    sessionName: input.sessionName,
    gpuModel: input.gpuModel ?? null,
    useDriveCache: input.useDriveCache,
    config: input.config,
    apiKey: ephemeralApiKey,
    prepareState: 'preparing',
    stageText: '正在准备部署脚本与运行环境…',
    progressPercent: 5,
    logLines: [
      `[LLM-API] 启动实例 ${input.sessionName} 的 ${input.config.hfRepoId} 部署流程`,
    ],
    child: null,
    mockTimer: null,
    killTimer: null,
    exitSettleTimer: null,
    connectionLostTimer: null,
    settled: false,
    tempScriptPath: null,
    updatedAt: new Date().toISOString(),
  };
  store.prepares.set(input.sessionName, state);

  if (envCfg.cliMode === 'mock') {
    if (input.useDriveCache) {
      markSessionDriveMounted(input.sessionName, true);
    }
    const stages = [
      { pct: 20, msg: '==> 1/5 检查 GPU 与磁盘状态 (Mock A100 40GB)' },
      { pct: 35, msg: '==> 2/5 校验权重存储路径（Drive / NVMe）' },
      { pct: 55, msg: '==> 3/5 安装最新版 llama.cpp CUDA 预编译服务' },
      {
        pct: 78,
        msg: `==> 4/5 拉取并匹配 ${input.config.hfRepoId} (${input.config.quantPreference})`,
      },
      {
        pct: 100,
        msg: `==> 5/5 [LLAMA_SERVER_READY] http://127.0.0.1:${input.config.remotePort}/v1`,
      },
    ];

    let idx = 0;
    state.mockTimer = setInterval(() => {
      if (state.settled || store.prepares.get(input.sessionName) !== state) {
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
        return;
      }
      if (idx >= stages.length) {
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
        state.settled = true;
        state.prepareState = 'ready';
        state.stageText = 'llama-server 与本机 OpenAI API 隧道已就绪（Mock）';
        state.progressPercent = 100;
        state.updatedAt = new Date().toISOString();
        void ensureLlmTunnel({
          sessionName: input.sessionName,
          remotePort: input.config.remotePort,
          preferredLocalPort: input.config.localPort,
          apiKey: state.apiKey,
          mockModelAlias: input.config.modelAlias,
        }).catch(() => undefined);
        return;
      }

      const step = stages[idx++];
      appendLogLines(state, step.msg);
      state.progressPercent = step.pct;
      if (idx === stages.length) {
        state.settled = true;
        state.prepareState = 'ready';
        state.stageText = 'llama-server 与本机 OpenAI API 隧道已就绪（Mock）';
        void ensureLlmTunnel({
          sessionName: input.sessionName,
          remotePort: input.config.remotePort,
          preferredLocalPort: input.config.localPort,
          apiKey: state.apiKey,
          mockModelAlias: input.config.modelAlias,
        }).catch(() => undefined);
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
      }
    }, 200);
    state.mockTimer.unref();

    return getLlmRuntimeSnapshot(input.sessionName);
  }

  let child: ChildProcess;
  try {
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

    const tmpDir = path.join(envCfg.dataDir, 'llm', 'tmp');
    await fs.mkdir(tmpDir, { recursive: true });
    const scriptPath = path.join(
      tmpDir,
      `prepare-llm-${input.sessionName}-${randomUUID().slice(0, 8)}.py`,
    );
    const scriptContent = generateHfGgufLlmPythonScript(
      input.gpuModel ?? null,
      input.config,
      {
        useDriveCache: input.useDriveCache,
        apiKey: ephemeralApiKey,
      },
    );
    await fs.writeFile(scriptPath, scriptContent, {
      encoding: 'utf8',
      mode: 0o600,
    });
    state.tempScriptPath = scriptPath;

    child = spawn(
      located.binaryPath,
      ['exec', '-s', input.sessionName, '-f', scriptPath, '--timeout', '0'],
      {
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          NO_COLOR: '1',
          TERM: 'dumb',
          COLUMNS: '120',
          PYTHONUNBUFFERED: '1',
        },
      },
    );
    state.child = child;
  } catch (err) {
    state.prepareState = 'error';
    state.stageText =
      err instanceof Error ? redactSensitiveText(err.message) : '启动 LLM 环境部署失败';
    state.updatedAt = new Date().toISOString();
    if (state.tempScriptPath) {
      void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
      state.tempScriptPath = null;
    }
    throw err;
  }

  const isCurrent = () => store.prepares.get(input.sessionName) === state;

  const finalizeClose = (code: number | null) => {
    if (state.settled || !isCurrent()) return;
    state.settled = true;
    if (state.exitSettleTimer) {
      clearTimeout(state.exitSettleTimer);
      state.exitSettleTimer = null;
    }
    if (state.connectionLostTimer) {
      clearTimeout(state.connectionLostTimer);
      state.connectionLostTimer = null;
    }
    if (state.killTimer) {
      clearTimeout(state.killTimer);
      state.killTimer = null;
    }
    if (state.tempScriptPath) {
      void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
      state.tempScriptPath = null;
    }
    if (code === 0) {
      state.stageText = '远端模型服务就绪，正在建立本机 OpenAI API 隧道…';
      state.progressPercent = 95;
      state.updatedAt = new Date().toISOString();
      void ensureLlmTunnel({
        sessionName: input.sessionName,
        remotePort: input.config.remotePort,
        preferredLocalPort: input.config.localPort,
        apiKey: state.apiKey,
      })
        .then((tunnel) => {
          if (!isCurrent()) return;
          state.prepareState = tunnel.serverReady ? 'ready' : 'error';
          state.progressPercent = tunnel.serverReady ? 100 : 95;
          state.stageText = tunnel.serverReady
            ? 'llama-server 与本机 OpenAI API 隧道已就绪'
            : 'SSH 隧道已连通，但未检测到远端 llama-server /health';
          state.updatedAt = new Date().toISOString();
        })
        .catch((err) => {
          if (!isCurrent()) return;
          state.prepareState = 'error';
          if (err instanceof ColabAdapterError && err.details) {
            const redactedLines = redactSensitiveText(err.details)
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean);
            for (const line of redactedLines) {
              state.logLines.push(`[TUNNEL] ${line}`);
            }
            if (state.logLines.length > 80) {
              state.logLines = state.logLines.slice(-80);
            }
            const firstLine = redactedLines[0];
            state.stageText = firstLine
              ? `${redactSensitiveText(err.message)}：${firstLine}`
              : redactSensitiveText(err.message);
          } else {
            state.stageText =
              err instanceof Error
                ? redactSensitiveText(err.message)
                : '建立 LLM API 隧道失败';
          }
          state.updatedAt = new Date().toISOString();
        });
    } else {
      const fatalLine = [...state.logLines]
        .slice(-10)
        .reverse()
        .find((l) => /RuntimeError:|\[ERROR\]|Traceback|Connection was lost/i.test(l));
      state.prepareState = 'error';
      state.stageText = fatalLine
        ? `部署脚本退出异常（code=${code ?? 'unknown'}）：${fatalLine.slice(0, 140)}`
        : `部署脚本退出异常（code=${code ?? 'unknown'}）`;
      state.updatedAt = new Date().toISOString();
    }
  };

  const stdoutDecoder = new StringDecoder('utf8');
  const stderrDecoder = new StringDecoder('utf8');
  let stdoutLineBuf = '';
  let stderrLineBuf = '';

  const flushStream = (decoded: string, isStdout: boolean, flushAll = false) => {
    let buffer = (isStdout ? stdoutLineBuf : stderrLineBuf) + decoded;
    const parts = buffer.split(/\r?\n/);
    buffer = flushAll ? '' : (parts.pop() ?? '');
    if (isStdout) {
      stdoutLineBuf = buffer;
    } else {
      stderrLineBuf = buffer;
    }
    const complete = parts.filter(Boolean).join('\n');
    if (complete) {
      appendLogLines(state, complete);
    }
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    if (!isCurrent()) return;
    flushStream(stdoutDecoder.write(chunk), true);
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    if (!isCurrent()) return;
    flushStream(stderrDecoder.write(chunk), false);
  });

  child.on('error', (err) => {
    if (state.settled || !isCurrent()) return;
    state.settled = true;
    state.prepareState = 'error';
    state.stageText = redactSensitiveText(err.message);
    state.updatedAt = new Date().toISOString();
    terminatePrepareState(state);
  });

  child.on('exit', (code) => {
    if (state.settled || !isCurrent()) return;
    state.exitSettleTimer = setTimeout(() => {
      if (!isCurrent()) return;
      flushStream(stdoutDecoder.end(), true, true);
      flushStream(stderrDecoder.end(), false, true);
      finalizeClose(code);
    }, 1_500);
    state.exitSettleTimer.unref();
  });

  child.on('close', (code) => {
    flushStream(stdoutDecoder.end(), true, true);
    flushStream(stderrDecoder.end(), false, true);
    finalizeClose(code);
  });

  return getLlmRuntimeSnapshot(input.sessionName);
}

export async function handleLlmTunnelAction(
  input: LlmTunnelRequest,
): Promise<LlmRuntimeSnapshot> {
  if (input.action === 'disconnect') {
    closeLlmTunnel(input.sessionName);
    return getLlmRuntimeSnapshot(input.sessionName);
  }

  const prep = getLlmRuntimeStore().prepares.get(input.sessionName);
  const tunnel = await ensureLlmTunnel({
    sessionName: input.sessionName,
    remotePort: input.remotePort,
    preferredLocalPort: input.localPort,
    apiKey: prep?.apiKey ?? null,
    mockModelAlias: prep?.config.modelAlias,
  });
  if (prep && tunnel.serverReady && prep.prepareState === 'error') {
    prep.prepareState = 'ready';
    prep.progressPercent = 100;
    prep.stageText = '已手动重连并检测到远端 llama-server /health 就绪';
    prep.updatedAt = new Date().toISOString();
  }

  return getLlmRuntimeSnapshot(input.sessionName);
}

export async function getLlmRuntimeSnapshot(
  sessionName?: string | null,
): Promise<LlmRuntimeSnapshot> {
  const envCfg = getServerEnv();
  const normalized = sessionName?.trim() || null;
  const prep = normalized
    ? getLlmRuntimeStore().prepares.get(normalized)
    : undefined;
  const tunnel = normalized
    ? await getLlmTunnelStatus(normalized, prep?.apiKey ?? undefined)
    : null;

  const config = prep?.config ?? DEFAULT_HF_GGUF_LLM_DEPLOYMENT;
  const serverReady = Boolean(tunnel?.serverReady);
  const baseUrl =
    tunnel && tunnel.status === 'connected' ? tunnel.baseUrl : null;
  const loadedModels = tunnel?.loadedModels ?? [];

  let prepareState: LlmRuntimeSnapshot['prepareState'] =
    prep?.prepareState ?? 'idle';
  let stageText = prep?.stageText ?? '尚未部署或连接远端 llama-server';
  let progressPercent = prep?.progressPercent ?? 0;

  if (prepareState === 'idle' && serverReady) {
    prepareState = 'ready';
    stageText =
      envCfg.cliMode === 'mock'
        ? 'llama-server 与本机 OpenAI API 隧道已就绪（Mock）'
        : 'llama-server 与本机 OpenAI API 隧道已就绪';
    progressPercent = 100;
  }

  return {
    sessionName: normalized,
    mode: envCfg.cliMode,
    prepareState,
    stageText,
    progressPercent,
    logTail: prep ? prep.logLines.slice(-40) : [],
    driveMounted: Boolean(isSessionDriveMounted(normalized)),
    useDriveCache: prep?.useDriveCache ?? true,
    gpuModel: prep?.gpuModel ?? null,
    config,
    tunnel,
    serverReady,
    baseUrl,
    modelAlias: loadedModels[0] ?? config.modelAlias,
    apiKeyRequired: Boolean(prep?.apiKey),
    apiKey: prep?.apiKey ?? null,
    loadedModels,
    updatedAt: new Date().toISOString(),
  };
}

export async function runLlmChatCompletion(
  input: LlmChatRequest,
): Promise<LlmChatResponse> {
  const envCfg = getServerEnv();
  const prep = getLlmRuntimeStore().prepares.get(input.sessionName);
  const tunnel = await getLlmTunnelStatus(
    input.sessionName,
    prep?.apiKey ?? undefined,
  );

  if (!tunnel || tunnel.status !== 'connected' || !tunnel.serverReady) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '请先部署并打通本机 OpenAI API 隧道，确保 /health 就绪后再发送测试对话',
    );
  }

  const targetModel =
    input.model ??
    tunnel.loadedModels[0] ??
    prep?.config.modelAlias ??
    DEFAULT_HF_GGUF_LLM_DEPLOYMENT.modelAlias;

  if (envCfg.cliMode === 'mock') {
    const start = Date.now();
    await new Promise((r) => setTimeout(r, 120));
    const reply = `【Mock OpenAI API 响应】模型 ${targetModel} 已通过本机隧道 ${tunnel.baseUrl} 正常应答。你发送的提示词是：「${input.prompt.slice(0, 120)}」`;
    const latencyMs = Math.max(120, Date.now() - start);
    return {
      model: targetModel,
      content: reply,
      reasoningContent: null,
      finishReason: 'stop',
      latencyMs,
      usage: {
        promptTokens: Math.max(12, Math.ceil(input.prompt.length / 2)),
        completionTokens: 48,
        totalTokens: Math.max(12, Math.ceil(input.prompt.length / 2)) + 48,
      },
      tokensPerSecond: 64.5,
    };
  }

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (input.systemPrompt?.trim()) {
    messages.push({ role: 'system', content: input.systemPrompt.trim() });
  }
  messages.push({ role: 'user', content: input.prompt });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (prep?.apiKey) {
    headers.Authorization = `Bearer ${prep.apiKey}`;
  }

  const startedAt = Date.now();
  let resp: Response;
  try {
    const safeBase = assertLoopbackHttpUrl(tunnel.baseUrl).toString().replace(/\/+$/, '');
    resp = await fetch(`${safeBase}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: targetModel,
        messages,
        temperature: input.temperature,
        max_tokens: input.maxTokens,
        stream: false,
      }),
      signal: AbortSignal.timeout(120_000),
      cache: 'no-store',
    });
  } catch (err) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      '请求本地 OpenAI API 隧道失败',
      {
        details: err instanceof Error ? redactSensitiveText(err.message) : undefined,
      },
    );
  }

  const latencyMs = Date.now() - startedAt;

  if (!resp.ok) {
    const bodyText = redactSensitiveText(
      await resp.text().catch(() => ''),
    ).slice(0, 500);
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `llama-server 返回 HTTP ${resp.status}`,
      { details: bodyText || undefined },
    );
  }

  const data = (await resp.json()) as {
    model?: string;
    choices?: Array<{
      finish_reason?: string | null;
      message?: {
        content?: string | null;
        reasoning_content?: string | null;
      };
    }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
    timings?: {
      predicted_per_second?: number;
    };
  };

  const firstChoice = data.choices?.[0];
  const content = firstChoice?.message?.content ?? '';
  const completionTokens = data.usage?.completion_tokens ?? 0;
  const computedTps =
    typeof data.timings?.predicted_per_second === 'number'
      ? Number(data.timings.predicted_per_second.toFixed(1))
      : completionTokens > 0 && latencyMs > 0
        ? Number((completionTokens / (latencyMs / 1000)).toFixed(1))
        : null;

  return {
    model: data.model ?? targetModel,
    content,
    reasoningContent: firstChoice?.message?.reasoning_content ?? null,
    finishReason: firstChoice?.finish_reason ?? null,
    latencyMs,
    ...(data.usage
      ? {
          usage: {
            promptTokens: data.usage.prompt_tokens ?? 0,
            completionTokens: data.usage.completion_tokens ?? 0,
            totalTokens: data.usage.total_tokens ?? 0,
          },
        }
      : {}),
    tokensPerSecond: computedTps,
  };
}

export function cleanupSessionLlmResources(sessionName: string): void {
  closeLlmTunnel(sessionName);
  const store = getLlmRuntimeStore();
  const prep = store.prepares.get(sessionName);
  if (prep) {
    prep.settled = true;
    terminatePrepareState(prep);
    store.prepares.delete(sessionName);
  }
}
