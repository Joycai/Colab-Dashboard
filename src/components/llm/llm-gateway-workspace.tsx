'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  HardDrive,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Unplug,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { DriveMountModal } from '@/components/studio/drive-mount-modal';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  generateOpenAiClientSnippets,
  getHfGgufLlmGpuProfile,
  resolveEffectiveQuant,
} from '@/lib/deployments/hf-gguf-llm';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  HF_GGUF_QUANT_PREFERENCES,
  type HfGgufLlmDeploymentConfig,
  LLM_KV_CACHE_TYPES,
  LLM_MOE_OFFLOAD_MODES,
  hfGgufLlmDeploymentConfigSchema,
} from '@/lib/schemas/deployment';
import type {
  LlmChatResponse,
  LlmRuntimeSnapshot,
} from '@/lib/schemas/llm';

type SnippetTab = 'python' | 'curl' | 'gui';

export const DEFAULT_LLM_TEMPERATURE = 0.7;
export const DEFAULT_LLM_MAX_TOKENS = 512;

export function parseLlmTemperature(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LLM_TEMPERATURE;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_TEMPERATURE;
  return Math.min(2, Math.max(0, parsed));
}

export function parseLlmMaxTokens(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LLM_MAX_TOKENS;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_MAX_TOKENS;
  return Math.min(4096, Math.max(16, Math.round(parsed)));
}

export function parseLlmSmokeTestParams(input: {
  temperatureText: string;
  maxTokensText: string;
}): { temperature: number; maxTokens: number } {
  return {
    temperature: parseLlmTemperature(input.temperatureText),
    maxTokens: parseLlmMaxTokens(input.maxTokensText),
  };
}

export function LlmGatewayWorkspace() {
  const searchParams = useSearchParams();
  const {
    cliStatus,
    authStatus,
    usage,
    instances,
    presets,
    openLaunchModal,
    notify,
  } = useConsole();

  const llmPresets = useMemo(
    () => presets.filter((p) => p.deployment?.templateId === 'hf-gguf-llm'),
    [presets],
  );

  const requestedPresetId = searchParams.get('presetId');
  const requestedSession = searchParams.get('session');

  const gpuInstances = useMemo(
    () =>
      instances.filter(
        (inst) =>
          inst.sessionName !== '?' &&
          inst.acceleratorType === 'gpu' &&
          inst.status !== 'provisioning' &&
          inst.status !== 'failed',
      ),
    [instances],
  );

  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    'preset-hf-gguf-llm-deploy',
  );
  const [useDriveCache, setUseDriveCache] = useState<boolean>(true);
  const [config, setConfig] = useState<HfGgufLlmDeploymentConfig>(
    DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  );
  const [snapshot, setSnapshot] = useState<LlmRuntimeSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [togglingTunnel, setTogglingTunnel] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [snippetTab, setSnippetTab] = useState<SnippetTab>('python');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Smoke chat tester state
  const [systemPrompt, setSystemPrompt] = useState('You are a helpful assistant.');
  const [prompt, setPrompt] = useState(
    '请用中文简短自我介绍，并确认当前 OpenAI API 通路工作正常。',
  );
  const [temperatureText, setTemperatureText] = useState(
    String(DEFAULT_LLM_TEMPERATURE),
  );
  const [maxTokensText, setMaxTokensText] = useState(
    String(DEFAULT_LLM_MAX_TOKENS),
  );
  const [chatting, setChatting] = useState(false);
  const [chatResult, setChatResult] = useState<LlmChatResponse | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const hydratedPresetRef = useRef<string | null>(null);

  // Initialize preset config from URL or default built-in preset once
  useEffect(() => {
    if (llmPresets.length === 0) return;
    const targetId = requestedPresetId || 'preset-hf-gguf-llm-deploy';
    if (hydratedPresetRef.current === targetId) return;
    const matched = llmPresets.find((p) => p.id === targetId) ?? llmPresets[0];
    if (matched?.deployment?.templateId === 'hf-gguf-llm') {
      setSelectedPresetId(matched.id);
      setConfig(matched.deployment);
      hydratedPresetRef.current = targetId;
    }
  }, [llmPresets, requestedPresetId]);

  // Keep selectedSession synced with active instances
  useEffect(() => {
    if (
      requestedSession &&
      gpuInstances.some((i) => i.sessionName === requestedSession)
    ) {
      setSelectedSession(requestedSession);
      return;
    }
    if (
      selectedSession &&
      gpuInstances.some((i) => i.sessionName === selectedSession)
    ) {
      return;
    }
    const llmFirst =
      gpuInstances.find((i) => i.sessionName.startsWith('llm')) ??
      gpuInstances[0];
    setSelectedSession(llmFirst?.sessionName ?? '');
  }, [gpuInstances, requestedSession, selectedSession]);

  const activeInstance = useMemo(
    () => gpuInstances.find((i) => i.sessionName === selectedSession) ?? null,
    [gpuInstances, selectedSession],
  );

  const activeGpuProfile = useMemo(
    () => getHfGgufLlmGpuProfile(activeInstance?.acceleratorModel ?? 'A100'),
    [activeInstance],
  );

  const validation = useMemo(
    () => hfGgufLlmDeploymentConfigSchema.safeParse(config),
    [config],
  );

  const fetchSeqRef = useRef(0);
  const fetchSnapshot = useCallback(async (session: string) => {
    const seq = ++fetchSeqRef.current;
    if (!session) {
      setSnapshot(null);
      return;
    }
    setLoadingSnapshot(true);
    try {
      const data = await apiRequest<LlmRuntimeSnapshot>(
        `/api/llm/runtime?sessionName=${encodeURIComponent(session)}`,
      );
      if (seq !== fetchSeqRef.current) return;
      setSnapshot(data);
    } catch {
      // ignore transient errors
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoadingSnapshot(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedSession) {
      setSnapshot(null);
      return;
    }
    void fetchSnapshot(selectedSession);
  }, [selectedSession, fetchSnapshot]);

  // Poll every 2s while preparing
  useEffect(() => {
    if (!selectedSession || snapshot?.prepareState !== 'preparing') {
      return;
    }
    const timer = setInterval(() => {
      if (document.hidden) return;
      void fetchSnapshot(selectedSession);
    }, 2_000);
    return () => clearInterval(timer);
  }, [selectedSession, snapshot?.prepareState, fetchSnapshot]);

  // Auto-expand logs whenever deployment enters error state
  useEffect(() => {
    if (snapshot?.prepareState === 'error' && snapshot.logTail.length > 0) {
      setShowLogs(true);
    }
  }, [snapshot?.prepareState, snapshot?.logTail.length]);

  const canInteract =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const handleApplyPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const matched = llmPresets.find((p) => p.id === presetId);
    if (matched?.deployment?.templateId === 'hf-gguf-llm') {
      setConfig(matched.deployment);
      notify({ type: 'success', message: `已载入模板「${matched.name}」参数` });
    }
  };

  const handlePrepare = async (options?: { force?: boolean }) => {
    if (!selectedSession || preparing) return;
    if (!validation.success) {
      notify({
        type: 'error',
        message: validation.error.issues[0]?.message ?? '部署参数格式无效',
      });
      return;
    }

    setPreparing(true);
    setShowLogs(true);
    try {
      const next = await apiRequest<LlmRuntimeSnapshot>(
        '/api/llm/runtime/prepare',
        {
          method: 'POST',
          body: JSON.stringify({
            sessionName: selectedSession,
            gpuModel: activeInstance?.acceleratorModel ?? null,
            useDriveCache,
            force: Boolean(options?.force),
            config: validation.data,
          }),
        },
      );
      setSnapshot(next);
      notify({
        type: 'success',
        message: options?.force
          ? '已终止旧任务并重新下发 Hugging Face GGUF 部署流程'
          : '已下发 Hugging Face GGUF 部署与 llama-server 启动任务',
      });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '启动 LLM 部署失败',
      });
    } finally {
      setPreparing(false);
    }
  };

  const handleCancelPrepare = async () => {
    if (!selectedSession || cancelling) return;
    setCancelling(true);
    try {
      const next = await apiRequest<LlmRuntimeSnapshot>(
        '/api/llm/runtime/prepare',
        {
          method: 'DELETE',
          body: JSON.stringify({ sessionName: selectedSession }),
        },
      );
      setSnapshot(next);
      notify({
        type: 'success',
        message: '已中止当前 LLM 部署，可重新初始化或切换其他服务。',
      });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '中止部署失败',
      });
    } finally {
      setCancelling(false);
    }
  };

  const handleTunnelAction = async (action: 'connect' | 'disconnect') => {
    if (!selectedSession || togglingTunnel) return;
    setTogglingTunnel(true);
    try {
      const next = await apiRequest<LlmRuntimeSnapshot>('/api/llm/tunnel', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: selectedSession,
          action,
          remotePort: validation.success ? validation.data.remotePort : 18080,
          localPort: validation.success ? validation.data.localPort : 8080,
        }),
      });
      setSnapshot(next);
      notify({
        type: 'success',
        message:
          action === 'connect'
            ? next.serverReady
              ? `OpenAI API 隧道已就绪：${next.baseUrl}`
              : `SSH 隧道已连通 (${next.baseUrl})，等待远端 llama-server /health`
            : '已断开本机 OpenAI API 隧道',
      });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '操作本机隧道失败',
      });
    } finally {
      setTogglingTunnel(false);
    }
  };

  const handleSendTestChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || chatting || !prompt.trim()) return;
    const { temperature, maxTokens } = parseLlmSmokeTestParams({
      temperatureText,
      maxTokensText,
    });
    setTemperatureText(String(temperature));
    setMaxTokensText(String(maxTokens));
    setChatting(true);
    setChatError(null);
    try {
      const result = await apiRequest<LlmChatResponse>('/api/llm/chat', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: selectedSession,
          model: snapshot?.modelAlias || config.modelAlias,
          systemPrompt: systemPrompt.trim() || undefined,
          prompt: prompt.trim(),
          temperature,
          maxTokens,
        }),
      });
      setChatResult(result);
    } catch (err) {
      setChatError(
        err instanceof ApiClientError ? err.message : '发送测试对话失败',
      );
    } finally {
      setChatting(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const displayBaseUrl =
    snapshot?.baseUrl ?? `http://127.0.0.1:${config.localPort}/v1`;
  const displayModelId = snapshot?.modelAlias ?? config.modelAlias;
  const displayApiKey = snapshot?.apiKey ?? null;

  const clientSnippets = useMemo(
    () =>
      generateOpenAiClientSnippets({
        baseUrl: displayBaseUrl,
        modelAlias: displayModelId,
        apiKey: displayApiKey,
      }),
    [displayBaseUrl, displayModelId, displayApiKey],
  );

  const isPreparing = snapshot?.prepareState === 'preparing';
  const tunnelConnected = snapshot?.tunnel?.status === 'connected';
  const serverReady = Boolean(snapshot?.serverReady);

  const launchDefaultPreset =
    llmPresets.find((p) => p.id === selectedPresetId) ?? llmPresets[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Top Instance & Control Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <Bot className="h-4.5 w-4.5 text-slate-800" />
              <span className="text-xs font-semibold text-slate-800">
                目标 GPU 实例
              </span>
            </div>

            {gpuInstances.length > 0 ? (
              <select
                aria-label="选择目标 Colab GPU 实例"
                value={selectedSession}
                onChange={(e) => setSelectedSession(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                {gpuInstances.map((inst) => (
                  <option key={inst.sessionName} value={inst.sessionName}>
                    {inst.sessionName} · {inst.acceleratorModel ?? 'GPU'}
                    {inst.highMem ? ' (High-RAM)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                暂无运行中的 GPU 实例
              </span>
            )}

            <button
              type="button"
              disabled={!canInteract}
              onClick={() => openLaunchModal(launchDefaultPreset)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新建 GPU 实例</span>
            </button>

            {selectedSession && (
              <button
                type="button"
                disabled={!canInteract}
                onClick={() => setDriveModalOpen(true)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  snapshot?.driveMounted
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <HardDrive className="h-3.5 w-3.5" />
                <span>
                  {snapshot?.driveMounted
                    ? 'Drive 已挂载（防重复下载）'
                    : '挂载 Google Drive'}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {llmPresets.length > 0 && (
              <select
                aria-label="快速套用 LLM 模板预设"
                value={selectedPresetId}
                onChange={(e) => handleApplyPreset(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
              >
                {llmPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    模板：{p.name}
                  </option>
                ))}
              </select>
            )}

            {usage?.remainingUnits !== null && usage?.remainingUnits !== undefined && (
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
                剩余 {usage.remainingUnits.toFixed(1)} CU
                {usage.burnRatePerHour ? ` · ${usage.burnRatePerHour.toFixed(2)}/hr` : ''}
              </span>
            )}

            {selectedSession && (
              <button
                type="button"
                disabled={loadingSnapshot}
                onClick={() => void fetchSnapshot(selectedSession)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingSnapshot ? 'animate-spin' : ''}`}
                />
                <span>刷新状态</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Config + One-Click Deploy */}
        <div className="space-y-5 lg:col-span-6">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  1. Hugging Face 模型与量化部署参数
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  当前实例显卡：{activeInstance?.acceleratorModel ?? 'A100（未选中实例按 A100 预览）'} · 自动匹配量化：
                  <span className="font-mono font-semibold text-slate-700">
                    {resolveEffectiveQuant(activeInstance?.acceleratorModel, config)}
                  </span>
                </p>
              </div>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                {activeGpuProfile.vramLabel}
              </span>
            </div>

            {activeGpuProfile.warning && activeInstance && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{activeGpuProfile.warning}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label
                  htmlFor="llm-hf-repo"
                  className="block font-medium text-slate-700"
                >
                  Hugging Face GGUF 仓库 ID
                </label>
                <input
                  id="llm-hf-repo"
                  type="text"
                  value={config.hfRepoId}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, hfRepoId: e.target.value }))
                  }
                  placeholder="AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500">
                  支持任意公开 GGUF 仓库；若需拉取私有/受限仓库，可在 Colab 实例内执行一次{' '}
                  <code className="rounded bg-slate-100 px-1 font-mono">hf auth login</code>（Token 不经过或落盘本工具）。
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="llm-quant-pref"
                    className="block font-medium text-slate-700"
                  >
                    量化档位匹配
                  </label>
                  <select
                    id="llm-quant-pref"
                    value={config.quantPreference}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        quantPreference: e.target
                          .value as HfGgufLlmDeploymentConfig['quantPreference'],
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                  >
                    {HF_GGUF_QUANT_PREFERENCES.map((q) => (
                      <option key={q} value={q}>
                        {q === 'auto'
                          ? `auto (当前卡推荐 ${activeGpuProfile.recommendedQuant})`
                          : q}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="llm-model-alias"
                    className="block font-medium text-slate-700"
                  >
                    OpenAI Model ID 别名
                  </label>
                  <input
                    id="llm-model-alias"
                    type="text"
                    value={config.modelAlias}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        modelAlias: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="llm-ctx-size"
                    className="block font-medium text-slate-700"
                  >
                    上下文 (-c)
                  </label>
                  <input
                    id="llm-ctx-size"
                    type="number"
                    min={2048}
                    max={131072}
                    step={1}
                    value={config.ctxSize}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        ctxSize: Number(e.target.value) || 16384,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="llm-local-port"
                    className="block font-medium text-slate-700"
                  >
                    本地映射端口
                  </label>
                  <input
                    id="llm-local-port"
                    type="number"
                    min={1024}
                    max={65535}
                    value={config.localPort}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        localPort: Number(e.target.value) || 8080,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="llm-kv-type"
                    className="block font-medium text-slate-700"
                  >
                    KV Cache 精度
                  </label>
                  <select
                    id="llm-kv-type"
                    value={config.kvCacheType}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        kvCacheType: e.target
                          .value as HfGgufLlmDeploymentConfig['kvCacheType'],
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
                  >
                    {LLM_KV_CACHE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Drive Cache Controls */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={useDriveCache}
                      onChange={(e) => setUseDriveCache(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>持久化权重到 Google Drive（防重复下载）</span>
                  </label>
                  {useDriveCache && (
                    <select
                      aria-label="Google Drive 缓存读取策略"
                      value={config.driveCacheMode}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          driveCacheMode: e.target
                            .value as HfGgufLlmDeploymentConfig['driveCacheMode'],
                        }))
                      }
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                    >
                      <option value="nvme-sync">NVMe 暂存（rsync 后高速加载）</option>
                      <option value="drive-symlink">Drive 直连加载（免复制秒启）</option>
                    </select>
                  )}
                </div>

                {useDriveCache && (
                  <input
                    aria-label="Google Drive LLM 缓存根目录"
                    type="text"
                    value={config.driveModelDir}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        driveModelDir: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
                  />
                )}
              </div>

              {/* Collapsible Advanced Options */}
              <div>
                <button
                  type="button"
                  aria-expanded={showAdvanced}
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                >
                  <ChevronDown
                    data-open={showAdvanced ? 'true' : 'false'}
                    className="disclosure-chevron h-3.5 w-3.5"
                  />
                  <span>高级引擎选项（精确文件 / MoE 卸载 / Bearer Key）</span>
                </button>

                {showAdvanced && (
                  <div className="disclosure-panel mt-2.5 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="llm-custom-file"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          指定精确 .gguf 文件（可选）
                        </label>
                        <input
                          id="llm-custom-file"
                          type="text"
                          value={config.customGgufFile ?? ''}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              customGgufFile: e.target.value || undefined,
                            }))
                          }
                          placeholder="留空则按量化档位自动选择"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="llm-mmproj-file"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          多模态 mmproj 文件（可选）
                        </label>
                        <input
                          id="llm-mmproj-file"
                          type="text"
                          value={config.mmprojFile ?? ''}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              mmprojFile: e.target.value || undefined,
                            }))
                          }
                          placeholder="如 mmproj-F16.gguf"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="llm-moe-offload"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          MoE 专家层策略
                        </label>
                        <select
                          id="llm-moe-offload"
                          value={config.moeOffloadMode}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              moeOffloadMode: e.target
                                .value as HfGgufLlmDeploymentConfig['moeOffloadMode'],
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px]"
                        >
                          {LLM_MOE_OFFLOAD_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m === 'auto'
                                ? 'auto (T4 自动启用 CPU 专家卸载)'
                                : m === 'cpu-experts'
                                  ? 'cpu-experts (-ot .ffn_.*_exps.=CPU)'
                                  : 'none (全层常驻 GPU)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="llm-remote-port"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          远端 llama-server 端口
                        </label>
                        <input
                          id="llm-remote-port"
                          type="number"
                          min={1024}
                          max={65535}
                          value={config.remotePort}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              remotePort: Number(e.target.value) || 18080,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1 text-[11px] text-slate-700">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={config.enableFlashAttention}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              enableFlashAttention: e.target.checked,
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300"
                        />
                        <span>FlashAttention (-fa on)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={config.enableJinja}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              enableJinja: e.target.checked,
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300"
                        />
                        <span>Jinja Tool Calling (--jinja)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={config.requireApiKey}
                          onChange={(e) =>
                            setConfig((prev) => ({
                              ...prev,
                              requireApiKey: e.target.checked,
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300"
                        />
                        <span>生成会话随机 Bearer API Key（不落盘）</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {!validation.success && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                  {validation.error.issues[0]?.message}
                </div>
              )}
            </div>

            {/* Action Buttons + Progress */}
            <div className="space-y-3 border-t border-slate-100 pt-3">
              {snapshot?.prepareState === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span className="truncate font-medium">{snapshot.stageText}</span>
                  </div>
                  <button
                    type="button"
                    disabled={!canInteract || !selectedSession || preparing || !validation.success}
                    onClick={() => void handlePrepare({ force: true })}
                    className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    重试初始化
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isPreparing ? (
                  <>
                    <button
                      type="button"
                      disabled={cancelling || !selectedSession}
                      onClick={() => void handleCancelPrepare()}
                      className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>中止部署</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canInteract ||
                        !selectedSession ||
                        preparing ||
                        !validation.success
                      }
                      onClick={() => void handlePrepare({ force: true })}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${preparing ? 'animate-spin' : ''}`} />
                      <span>强制重新初始化</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={
                      !canInteract ||
                      !selectedSession ||
                      preparing ||
                      !validation.success
                    }
                    onClick={() =>
                      void handlePrepare({
                        force:
                          snapshot?.prepareState === 'error' || serverReady,
                      })
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {preparing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>正在部署并拉起 OpenAI API…</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>
                          {snapshot?.prepareState === 'error'
                            ? '重新初始化并启动 OpenAI API'
                            : serverReady &&
                                (config.hfRepoId !== snapshot?.config.hfRepoId ||
                                  config.modelAlias !== snapshot?.config.modelAlias)
                              ? '切换部署该模型'
                              : serverReady
                                ? '重新初始化 / 重启服务'
                                : '一键部署并启动 OpenAI API'}
                        </span>
                      </>
                    )}
                  </button>
                )}

                {tunnelConnected ? (
                  <button
                    type="button"
                    disabled={togglingTunnel || !selectedSession}
                    onClick={() => void handleTunnelAction('disconnect')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    <span>断开隧道</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canInteract || togglingTunnel || !selectedSession}
                    onClick={() => void handleTunnelAction('connect')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>仅连本机隧道</span>
                  </button>
                )}
              </div>

              {snapshot && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800">
                      {snapshot.stageText}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-slate-600">
                      {snapshot.progressPercent}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full transition-all duration-300 ${
                        snapshot.prepareState === 'error'
                          ? 'bg-rose-500'
                          : serverReady
                            ? 'bg-emerald-500'
                            : 'bg-slate-900'
                      }`}
                      style={{ width: `${snapshot.progressPercent}%` }}
                    />
                  </div>
                  {snapshot.logTail.length > 0 && (
                    <div>
                      <button
                        type="button"
                        aria-expanded={showLogs}
                        onClick={() => setShowLogs((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        <Terminal className="h-3 w-3" />
                        <span>
                          {showLogs ? '隐藏远端部署日志' : `查看远端部署日志 (${snapshot.logTail.length} 行)`}
                        </span>
                        <ChevronDown
                          data-open={showLogs ? 'true' : 'false'}
                          className="disclosure-chevron h-3.5 w-3.5"
                        />
                      </button>
                      {showLogs && (
                        <pre className="disclosure-panel mt-2 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100">
                          {snapshot.logTail.join('\n')}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Local Endpoint + Smoke Chat Tester */}
        <div className="space-y-5 lg:col-span-6">
          {/* OpenAI Endpoint Card */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4.5 w-4.5 text-slate-800" />
                <h2 className="text-sm font-semibold text-slate-900">
                  2. 本地 OpenAI API 接入端点
                </h2>
              </div>

              {serverReady ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>/health 与 /v1/models 就绪</span>
                </span>
              ) : tunnelConnected ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                  <span>隧道已通，等待远端服务</span>
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                  未连接隧道
                </span>
              )}
            </div>

            {snapshot?.tunnel?.portFallback && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                首选本地端口 {config.localPort} 已被占用，已自动改用空闲回环端口{' '}
                <span className="font-mono font-semibold">
                  {snapshot.tunnel.localPort}
                </span>
                。
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    API Base URL（仅供本机回环调用）
                  </p>
                  <p className="truncate font-mono text-xs font-semibold text-slate-900">
                    {displayBaseUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy('base-url', displayBaseUrl)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedKey === 'base-url' ? (
                    <>
                      <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                      <span>复制</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-slate-500">
                      Model ID
                    </p>
                    <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                      {displayModelId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy('model-id', displayModelId)}
                    className="rounded border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
                    title="复制 Model ID"
                  >
                    {copiedKey === 'model-id' ? (
                      <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-slate-500">
                      API Key
                    </p>
                    <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                      {displayApiKey ? displayApiKey : '无需校验（可填 sk-colab-local）'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        'api-key',
                        displayApiKey ?? 'sk-colab-local',
                      )
                    }
                    className="rounded border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
                    title="复制 API Key"
                  >
                    {copiedKey === 'api-key' ? (
                      <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>

              {snapshot && snapshot.loadedModels.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                  <span>已探测 /v1/models：</span>
                  {snapshot.loadedModels.map((m) => (
                    <span
                      key={m}
                      className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              )}

              {/* Quick Snippets */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-medium">
                    {(
                      [
                        { id: 'python', label: 'Python SDK' },
                        { id: 'curl', label: 'cURL' },
                        { id: 'gui', label: '客户端配置' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSnippetTab(t.id)}
                        className={`rounded-md px-2 py-1 ${
                          snippetTab === t.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        `snippet-${snippetTab}`,
                        snippetTab === 'python'
                          ? clientSnippets.pythonSdk
                          : snippetTab === 'curl'
                            ? clientSnippets.curl
                            : clientSnippets.guiConfigSummary,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    <span>
                      {copiedKey === `snippet-${snippetTab}` ? '已复制' : '复制代码'}
                    </span>
                  </button>
                </div>

                <pre className="max-h-44 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                  {snippetTab === 'python'
                    ? clientSnippets.pythonSdk
                    : snippetTab === 'curl'
                      ? clientSnippets.curl
                      : clientSnippets.guiConfigSummary}
                </pre>
              </div>
            </div>
          </section>

          {/* Smoke Test Chat Box */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4.5 w-4.5 text-slate-800" />
                <h2 className="text-sm font-semibold text-slate-900">
                  3. OpenAI API 对话冒烟测试台
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">
                验证 /v1/chat/completions 连通性与吐字速度
              </span>
            </div>

            <form onSubmit={handleSendTestChat} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <div className="space-y-1 sm:col-span-6">
                  <label
                    htmlFor="llm-chat-system"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    System Prompt（可选）
                  </label>
                  <input
                    id="llm-chat-system"
                    type="text"
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <label
                    htmlFor="llm-chat-temp"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    Temperature
                  </label>
                  <input
                    id="llm-chat-temp"
                    type="number"
                    min={0}
                    max={2}
                    step="any"
                    value={temperatureText}
                    onChange={(e) => setTemperatureText(e.target.value)}
                    onBlur={() =>
                      setTemperatureText(
                        String(parseLlmTemperature(temperatureText)),
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <label
                    htmlFor="llm-chat-max-tokens"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    Max Tokens
                  </label>
                  <input
                    id="llm-chat-max-tokens"
                    type="number"
                    min={16}
                    max={4096}
                    step={1}
                    value={maxTokensText}
                    onChange={(e) => setMaxTokensText(e.target.value)}
                    onBlur={() =>
                      setMaxTokensText(String(parseLlmMaxTokens(maxTokensText)))
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="llm-chat-prompt"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  测试提示词
                </label>
                <textarea
                  id="llm-chat-prompt"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPrompt(
                      '请使用 Python 实现一个支持自定义比较键的快速排序函数，并给出时间复杂度分析。',
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                >
                  填入代码测试题
                </button>
                <button
                  type="submit"
                  disabled={!serverReady || chatting || !prompt.trim()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {chatting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>等待模型响应…</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>发送测试请求</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {chatError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {chatError}
              </div>
            )}

            {chatResult && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-mono font-semibold text-slate-800">
                    model: {chatResult.model}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <span>{chatResult.latencyMs} ms</span>
                    {chatResult.tokensPerSecond ? (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
                        {chatResult.tokensPerSecond} tok/s
                      </span>
                    ) : null}
                    {chatResult.usage ? (
                      <span>
                        tokens: {chatResult.usage.promptTokens}+
                        {chatResult.usage.completionTokens}
                      </span>
                    ) : null}
                  </div>
                </div>

                {chatResult.reasoningContent && (
                  <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-700">
                      模型思考过程（reasoning_content）
                    </summary>
                    <pre className="mt-1.5 whitespace-pre-wrap font-mono leading-relaxed">
                      {chatResult.reasoningContent}
                    </pre>
                  </details>
                )}

                <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 leading-relaxed text-slate-900">
                  {chatResult.content}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <DriveMountModal
        open={driveModalOpen}
        sessionName={selectedSession || null}
        onClose={() => setDriveModalOpen(false)}
        onMounted={() => {
          if (selectedSession) {
            void fetchSnapshot(selectedSession);
          }
        }}
      />
    </div>
  );
}
