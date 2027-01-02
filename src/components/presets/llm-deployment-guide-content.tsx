'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Bot, HardDrive, Zap } from 'lucide-react';
import {
  type DeploymentGuideTarget,
  useConsoleActions,
  useConsoleData,
} from '@/components/console-provider';
import { GuideAdviceGrid } from '@/components/presets/guide/advice-grid';
import { GpuTierSelector } from '@/components/presets/guide/gpu-tier-selector';
import {
  GuideShell,
  useGuideSavePreset,
} from '@/components/presets/guide/guide-shell';
import {
  type GuideOutputTab,
  OutputArtifactsSection,
} from '@/components/presets/guide/output-artifacts-section';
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

interface LlmDeploymentGuideContentProps {
  target: DeploymentGuideTarget;
  onSavingChange?: (saving: boolean) => void;
}

export function LlmDeploymentGuideContent({
  target,
  onSavingChange,
}: LlmDeploymentGuideContentProps) {
  const router = useRouter();
  const { cliStatus, authStatus } = useConsoleData();
  const { closeDeploymentGuide, openLaunchModal } = useConsoleActions();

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
  const [outputTab, setOutputTab] = useState<GuideOutputTab>('cli');
  const { saving, errorMsg, setErrorMsg, savePreset } = useGuideSavePreset({
    presetId: target.preset.id,
    onSavingChange,
  });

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

  const handleSave = () => {
    if (!validation.success) {
      setErrorMsg(validation.error.issues[0]?.message ?? '部署参数校验失败');
      return;
    }
    void savePreset(
      {
        acceleratorModel: selectedGpu,
        highMem: activeProfile.supportsHighMem ? highMem : false,
        deployment: validation.data,
      },
      (updated) =>
        `已保存「${updated.name}」（${updated.acceleratorModel} · ${validation.data.hfRepoId}）`,
    );
  };

  const handleLaunch = () => {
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
    <GuideShell
      icon={<Bot className="h-4.5 w-4.5 shrink-0 text-slate-800" />}
      title={
        target.preset.name || 'Hugging Face GGUF LLM · OpenAI API 部署工作台'
      }
      badge="llama-server CUDA"
      sessionName={target.sessionName}
      subtitle={
        <>
          从 Hugging Face 拉取{' '}
          <span className="font-mono">{safeConfig.hfRepoId}</span>，缓存至 Google Drive 并通过本机 SSH 隧道提供 OpenAI API。
        </>
      }
      closeLabel="关闭 LLM 部署工作台"
      saving={saving}
      errorMsg={errorMsg}
      onClose={closeDeploymentGuide}
      refsTitle="参考上游仓库与推理引擎："
      communityRefs={HF_GGUF_LLM_COMMUNITY_REFS}
      saveDisabled={saving || !validation.success}
      onSave={handleSave}
      extraFooterActions={
        <button
          type="button"
          onClick={handleOpenLlmConsole}
          disabled={saving}
          className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
        >
          <Bot className="h-3.5 w-3.5" />
          <span>打开 LLM API 控制台托管</span>
        </button>
      }
      selectedGpu={selectedGpu}
      launchDisabled={!canLaunch || !validation.success}
      onLaunch={handleLaunch}
    >
      <GpuTierSelector
        title="1. 显卡档位与量化自动匹配"
        profiles={HF_GGUF_LLM_GPU_PROFILES}
        selectedGpu={selectedGpu}
        activeProfile={activeProfile}
        highMem={highMem}
        highMemSupportedHint="T4 MoE 卸载与大内存缓存建议开启"
        highMemUnsupportedHint="L4 单内存规格不支持"
        isWarnTier={(p) => p.tier === 'experimental'}
        renderProfileMeta={(p) =>
          `${p.recommendedQuant} · ${p.recommendedCtxSize}`
        }
        onSelectGpu={handleSelectGpu}
        onToggleHighMem={setHighMem}
      >
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
          <p className="font-semibold text-slate-900">
            {activeProfile.label}（{activeProfile.architecture}）·{' '}
            {activeProfile.estimatedVramNote}
          </p>
          <p className="mt-1 text-[11px] text-slate-600">
            {activeProfile.notes}
          </p>
        </div>
      </GpuTierSelector>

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
                  setConfig((prev) => ({ ...prev, hfRepoId: e.target.value }))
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
                  setConfig((prev) => ({ ...prev, modelAlias: e.target.value }))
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

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            3. llama.cpp CUDA 优化与推理加速建议
          </h2>
        </div>
        <GuideAdviceGrid items={adviceList} warningTone="amber" />
      </section>

      <OutputArtifactsSection
        title="4. 执行脚本、Notebook 与本地 OpenAI SDK 调用示例"
        keyPrefix="llm"
        activeTab={outputTab}
        onTabChange={setOutputTab}
        cliSteps={cliSteps}
        pythonScript={pythonScript}
        pythonFilename="deploy-hf-gguf-llm.py"
        pythonHint={
          <>
            匹配量化：{resolveEffectiveQuant(selectedGpu, safeConfig)} · 导出文件名：
            <span className="font-mono font-semibold">deploy-hf-gguf-llm.py</span>
          </>
        }
        notebookJson={notebookJson}
        notebookFilename="hf-gguf-llm-colab.ipynb"
        notebookDescription={`支持在 Google Colab 网页端或命令行环境直接加载 ${safeConfig.hfRepoId}。`}
        clientSnippets={[
          {
            key: 'sdk',
            title: 'Python OpenAI SDK 调用示例',
            copyLabel: '复制代码',
            code: clientSnippets.pythonSdk,
          },
          {
            key: 'curl',
            title: 'cURL 验证命令',
            copyLabel: '复制 cURL',
            code: clientSnippets.curl,
          },
        ]}
      />
    </GuideShell>
  );
}
