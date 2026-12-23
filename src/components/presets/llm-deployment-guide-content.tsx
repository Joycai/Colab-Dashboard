'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Play,
  Save,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import {
  type DeploymentGuideTarget,
  useConsole,
} from '@/components/console-provider';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  HF_GGUF_LLM_COMMUNITY_REFS,
  HF_GGUF_LLM_GPU_PROFILES,
  generateHfGgufLlmCliSteps,
  generateHfGgufLlmNotebook,
  generateHfGgufLlmPythonScript,
  generateOpenAiClientSnippets,
  getHfGgufLlmGpuProfile,
  getHfGgufLlmOptimizationAdvice,
  resolveEffectiveQuant,
} from '@/lib/deployments/hf-gguf-llm';
import type { GpuModel } from '@/lib/schemas/common';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  HF_GGUF_QUANT_PREFERENCES,
  type HfGgufLlmDeploymentConfig,
  hfGgufLlmDeploymentConfigSchema,
} from '@/lib/schemas/deployment';
import type { InstancePreset } from '@/lib/schemas/preset';

type OutputTab = 'cli' | 'python' | 'notebook' | 'client';

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string,
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

interface LlmDeploymentGuideContentProps {
  target: DeploymentGuideTarget;
}

export function LlmDeploymentGuideContent({
  target,
}: LlmDeploymentGuideContentProps) {
  const router = useRouter();
  const {
    cliStatus,
    authStatus,
    closeDeploymentGuide,
    openLaunchModal,
    refreshPresets,
    notify,
  } = useConsole();

  const initialDeployment =
    target.preset.deployment?.templateId === 'hf-gguf-llm'
      ? target.preset.deployment
      : DEFAULT_HF_GGUF_LLM_DEPLOYMENT;
  const initialProfile = getHfGgufLlmGpuProfile(
    target.gpuModel ?? target.preset.acceleratorModel ?? 'A100',
  );

  const [selectedGpu, setSelectedGpu] = useState<GpuModel>(
    initialProfile.gpuModel,
  );
  const [highMem, setHighMem] = useState<boolean>(
    initialProfile.supportsHighMem
      ? (target.highMem ?? target.preset.highMem)
      : false,
  );
  const [config, setConfig] = useState<HfGgufLlmDeploymentConfig>(
    initialDeployment,
  );
  const [outputTab, setOutputTab] = useState<OutputTab>('cli');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeProfile = useMemo(
    () => getHfGgufLlmGpuProfile(selectedGpu),
    [selectedGpu],
  );

  const validation = useMemo(
    () => hfGgufLlmDeploymentConfigSchema.safeParse(config),
    [config],
  );

  const safeConfig = useMemo<HfGgufLlmDeploymentConfig>(
    () =>
      validation.success
        ? validation.data
        : {
            ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
            ...config,
            hfRepoId: DEFAULT_HF_GGUF_LLM_DEPLOYMENT.hfRepoId,
            driveModelDir: DEFAULT_HF_GGUF_LLM_DEPLOYMENT.driveModelDir,
          },
    [config, validation],
  );

  const adviceList = useMemo(
    () => getHfGgufLlmOptimizationAdvice(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );

  const cliSteps = useMemo(
    () =>
      generateHfGgufLlmCliSteps({
        sessionName: target.sessionName,
        gpuModel: selectedGpu,
        highMem,
        config: safeConfig,
      }),
    [target.sessionName, selectedGpu, highMem, safeConfig],
  );

  const pythonScript = useMemo(
    () => generateHfGgufLlmPythonScript(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );

  const notebookJson = useMemo(
    () => generateHfGgufLlmNotebook(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );

  const clientSnippets = useMemo(
    () =>
      generateOpenAiClientSnippets({
        baseUrl: `http://127.0.0.1:${safeConfig.localPort}/v1`,
        modelAlias: safeConfig.modelAlias,
      }),
    [safeConfig.localPort, safeConfig.modelAlias],
  );

  const canLaunch =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const handleSelectGpu = (gpu: GpuModel) => {
    const profile = getHfGgufLlmGpuProfile(gpu);
    setSelectedGpu(gpu);
    setHighMem(profile.recommendedHighMem);
    setConfig((prev) => ({
      ...prev,
      driveCacheMode: profile.recommendedDriveMode,
      ctxSize: profile.recommendedCtxSize,
    }));
  };

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSavePreset = async () => {
    if (saving) return;
    if (!validation.success) {
      setErrorMsg(validation.error.issues[0]?.message ?? '部署参数校验失败');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await apiRequest<InstancePreset>(
        `/api/presets/${encodeURIComponent(target.preset.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            acceleratorType: 'gpu',
            acceleratorModel: selectedGpu,
            highMem: activeProfile.supportsHighMem ? highMem : false,
            deployment: validation.data,
          }),
        },
      );
      await refreshPresets();
      notify({
        type: 'success',
        message: `已保存「${updated.name}」（${updated.acceleratorModel} · ${validation.data.hfRepoId}）`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '保存部署模板配置失败',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLaunchWithSelection = () => {
    if (!canLaunch) return;
    closeDeploymentGuide();
    openLaunchModal(target.preset, {
      gpuModel: selectedGpu,
      highMem: activeProfile.supportsHighMem ? highMem : false,
    });
  };

  const handleOpenLlmConsole = () => {
    const params = new URLSearchParams();
    params.set('presetId', target.preset.id);
    if (target.sessionName) {
      params.set('session', target.sessionName);
    }
    closeDeploymentGuide();
    router.push(`/llm?${params.toString()}`);
  };

  return (
    <div className="flex max-h-[86vh] flex-col">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="h-4.5 w-4.5 shrink-0 text-slate-800" />
            <h1
              id="deployment-guide-title"
              className="text-base font-semibold text-slate-900"
            >
              {target.preset.name || 'Hugging Face GGUF LLM · OpenAI API 部署工作台'}
            </h1>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
              llama-server CUDA
            </span>
            {target.sessionName && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
                已绑定会话: {target.sessionName}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            从 Hugging Face 拉取 <span className="font-mono">{safeConfig.hfRepoId}</span>，缓存至 Google Drive 并通过本机 SSH 隧道提供 OpenAI API。
          </p>
        </div>
        <button
          type="button"
          onClick={closeDeploymentGuide}
          disabled={saving}
          aria-label="关闭 LLM 部署工作台"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs">
        {/* 1. GPU Match */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              1. 显卡档位与量化自动匹配
            </h2>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={activeProfile.supportsHighMem ? highMem : false}
                disabled={!activeProfile.supportsHighMem}
                onChange={(e) => setHighMem(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              <span
                className={
                  activeProfile.supportsHighMem
                    ? 'font-medium text-slate-800'
                    : 'text-slate-400'
                }
              >
                启用 High-RAM（
                {activeProfile.supportsHighMem
                  ? 'T4 MoE 卸载与大内存缓存建议开启'
                  : 'L4 单内存规格不支持'}
                ）
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {HF_GGUF_LLM_GPU_PROFILES.map((profile) => {
              const isSelected = profile.gpuModel === selectedGpu;
              const isWarn = profile.tier === 'experimental';
              return (
                <button
                  key={profile.gpuModel}
                  type="button"
                  onClick={() => handleSelectGpu(profile.gpuModel)}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                    isSelected
                      ? isWarn
                        ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-500'
                        : 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : isWarn
                        ? 'border-amber-200 bg-amber-50/40 text-slate-700 hover:border-amber-300'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-sm font-semibold">
                        {profile.gpuModel}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          isSelected && !isWarn
                            ? 'bg-white/15 text-white'
                            : isWarn
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {profile.vramLabel}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isSelected && !isWarn
                          ? 'text-emerald-300'
                          : isWarn
                            ? 'text-amber-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {profile.badge}
                    </p>
                  </div>
                  <p
                    className={`mt-2 truncate font-mono text-[10px] ${
                      isSelected && !isWarn
                        ? 'text-slate-300'
                        : 'text-slate-500'
                    }`}
                  >
                    {profile.recommendedQuant} · {profile.recommendedCtxSize}
                  </p>
                </button>
              );
            })}
          </div>

          {activeProfile.warning && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p className="leading-relaxed">{activeProfile.warning}</p>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <p className="font-semibold text-slate-900">
              {activeProfile.label}（{activeProfile.architecture}）·{' '}
              {activeProfile.estimatedVramNote}
            </p>
            <p className="mt-1 text-[11px] text-slate-600">
              {activeProfile.notes}
            </p>
          </div>
        </section>

        {/* 2. HF Model & Server Parameters */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              2. Hugging Face 模型、缓存与 OpenAI API 参数
            </h2>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="space-y-1 md:col-span-6">
                <label
                  htmlFor="guide-llm-repo"
                  className="block font-medium text-slate-700"
                >
                  Hugging Face GGUF 仓库 ID
                </label>
                <input
                  id="guide-llm-repo"
                  type="text"
                  value={config.hfRepoId}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      hfRepoId: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1 md:col-span-3">
                <label
                  htmlFor="guide-llm-quant"
                  className="block font-medium text-slate-700"
                >
                  量化档位
                </label>
                <select
                  id="guide-llm-quant"
                  value={config.quantPreference}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      quantPreference: e.target
                        .value as HfGgufLlmDeploymentConfig['quantPreference'],
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                >
                  {HF_GGUF_QUANT_PREFERENCES.map((q) => (
                    <option key={q} value={q}>
                      {q === 'auto'
                        ? `auto (${activeProfile.recommendedQuant})`
                        : q}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 md:col-span-3">
                <label
                  htmlFor="guide-llm-alias"
                  className="block font-medium text-slate-700"
                >
                  OpenAI Model 别名
                </label>
                <input
                  id="guide-llm-alias"
                  type="text"
                  value={config.modelAlias}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      modelAlias: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="space-y-1 md:col-span-5">
                <label
                  htmlFor="guide-llm-custom-file"
                  className="block font-medium text-slate-700"
                >
                  精确 GGUF 文件名（可选，留空自动按量化匹配）
                </label>
                <input
                  id="guide-llm-custom-file"
                  type="text"
                  value={config.customGgufFile ?? ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      customGgufFile: e.target.value || undefined,
                    }))
                  }
                  placeholder="例如：Qwen4-35B-A3B-Uncensored-Q4_K_M.gguf"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-[11px] text-slate-900"
                />
              </div>

              <div className="space-y-1 md:col-span-4">
                <label
                  htmlFor="guide-llm-drive-dir"
                  className="block font-medium text-slate-700"
                >
                  Google Drive 缓存目录
                </label>
                <input
                  id="guide-llm-drive-dir"
                  type="text"
                  value={config.driveModelDir}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      driveModelDir: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-[11px] text-slate-900"
                />
              </div>

              <div className="space-y-1 md:col-span-3">
                <label
                  htmlFor="guide-llm-local-port"
                  className="block font-medium text-slate-700"
                >
                  本机映射端口
                </label>
                <input
                  id="guide-llm-local-port"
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
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
            </div>

            {!validation.success && (
              <p className="text-[11px] text-rose-600">
                {validation.error.issues[0]?.message}
              </p>
            )}
          </div>
        </section>

        {/* 3. Optimization Advice */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              3. llama.cpp CUDA 优化与推理加速建议
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {adviceList.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {item.title}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      item.status === 'warning'
                        ? 'bg-amber-100 text-amber-800'
                        : item.status === 'enabled'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {item.impactBadge}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  {item.detail}
                </p>
                {item.pitfall && (
                  <p className="mt-1 text-[11px] font-medium text-amber-800">
                    {item.pitfall}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 4. Generated Artifacts */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                4. 执行脚本、Notebook 与本地 OpenAI SDK 调用示例
              </h2>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-medium">
              {(
                [
                  { id: 'cli', label: 'CLI 步骤' },
                  { id: 'python', label: 'Python 脚本' },
                  { id: 'notebook', label: 'Colab Notebook' },
                  { id: 'client', label: '本地调用代码' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOutputTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    outputTab === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {outputTab === 'cli' && (
            <div className="space-y-2.5">
              {cliSteps.map((step) => (
                <div
                  key={step.step}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      步骤 {step.step}：{step.title}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(`llm-step-${step.step}`, step.command)
                      }
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedKey === `llm-step-${step.step}` ? (
                        <>
                          <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                          <span>复制命令</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                    {step.command}
                  </pre>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {step.note}
                  </p>
                </div>
              ))}
            </div>
          )}

          {outputTab === 'python' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">
                  匹配量化：{resolveEffectiveQuant(selectedGpu, safeConfig)} · 导出文件名：
                  <span className="font-mono font-semibold">deploy-hf-gguf-llm.py</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('llm-python', pythonScript)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === 'llm-python' ? (
                      <>
                        <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                        <span>复制脚本</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        'deploy-hf-gguf-llm.py',
                        pythonScript,
                        'text/x-python;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                  >
                    <Download className="h-3 w-3" />
                    <span>下载 deploy-hf-gguf-llm.py</span>
                  </button>
                </div>
              </div>
              <pre className="max-h-64 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                {pythonScript}
              </pre>
            </div>
          )}

          {outputTab === 'notebook' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    标准 4-Cell Colab Notebook（nbformat 4.5）
                  </p>
                  <p className="text-[11px] text-slate-600">
                    支持在 Google Colab 网页端或命令行环境直接加载 {safeConfig.hfRepoId}。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('llm-nb', notebookJson)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedKey === 'llm-nb' ? '已复制' : '复制 .ipynb'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        'hf-gguf-llm-colab.ipynb',
                        notebookJson,
                        'application/x-ipynb+json;charset=utf-8',
                      )
                    }
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                  >
                    <Download className="h-3 w-3" />
                    <span>下载 hf-gguf-llm-colab.ipynb</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {outputTab === 'client' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    Python OpenAI SDK 调用示例
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('llm-sdk', clientSnippets.pythonSdk)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedKey === 'llm-sdk' ? '已复制' : '复制代码'}</span>
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                  {clientSnippets.pythonSdk}
                </pre>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">cURL 验证命令</span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('llm-curl', clientSnippets.curl)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedKey === 'llm-curl' ? '已复制' : '复制 cURL'}</span>
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                  {clientSnippets.curl}
                </pre>
              </div>
            </div>
          )}
        </section>

        {/* References */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <p className="text-[11px] font-semibold text-slate-700">
            参考上游仓库与推理引擎：
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {HF_GGUF_LLM_COMMUNITY_REFS.map((ref) => (
              <a
                key={ref.url}
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                title={ref.role}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-slate-400 hover:text-slate-900"
              >
                <span>{ref.name}</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </a>
            ))}
          </div>
        </section>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-700">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5">
        <button
          type="button"
          onClick={closeDeploymentGuide}
          disabled={saving}
          className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          关闭
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSavePreset()}
            disabled={saving || !validation.success}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? '保存中…' : '保存配置到模板'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenLlmConsole}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
          >
            <Bot className="h-3.5 w-3.5" />
            <span>打开 LLM API 控制台托管</span>
          </button>

          {!target.sessionName && (
            <button
              type="button"
              onClick={handleLaunchWithSelection}
              disabled={!canLaunch || !validation.success}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>使用当前显卡创建实例（{selectedGpu}）</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
