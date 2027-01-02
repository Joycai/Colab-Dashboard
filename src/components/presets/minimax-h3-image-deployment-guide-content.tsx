'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ImageIcon, Zap } from 'lucide-react';
import {
  type DeploymentGuideTarget,
  useConsoleActions,
  useConsoleData,
} from '@/components/console-provider';
import {
  GuideAdviceGrid,
  GuideWeightFilesBox,
} from '@/components/presets/guide/advice-grid';
import { DriveCacheSection } from '@/components/presets/guide/drive-cache-section';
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
  MINIMAX_H3_IMAGE_COMMUNITY_REFS,
  MINIMAX_H3_IMAGE_GPU_PROFILES,
  generateMiniMaxH3ImageCliSteps,
  generateMiniMaxH3ImageNotebook,
  generateMiniMaxH3ImagePythonScript,
  getMiniMaxH3ImageGpuProfile,
  getMiniMaxH3ImageOptimizationAdvice,
  resolveMiniMaxH3ImageFiles,
} from '@/lib/deployments/minimax-h3-image';
import type { GpuModel } from '@/lib/schemas/common';
import {
  DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
  type MiniMaxH3ImageDeploymentConfig,
  driveModelDirSchema,
} from '@/lib/schemas/deployment';

interface MiniMaxH3ImageDeploymentGuideContentProps {
  target: DeploymentGuideTarget;
  onSavingChange?: (saving: boolean) => void;
}

export function MiniMaxH3ImageDeploymentGuideContent({
  target,
  onSavingChange,
}: MiniMaxH3ImageDeploymentGuideContentProps) {
  const router = useRouter();
  const { cliStatus, authStatus } = useConsoleData();
  const { closeDeploymentGuide, openLaunchModal } = useConsoleActions();

  const initialDeployment =
    target.preset.deployment?.templateId === 'minimax-h3-image'
      ? target.preset.deployment
      : DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT;
  const initialProfile = getMiniMaxH3ImageGpuProfile(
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
  const [config, setConfig] = useState<MiniMaxH3ImageDeploymentConfig>(
    initialDeployment,
  );
  const [outputTab, setOutputTab] = useState<GuideOutputTab>('cli');
  const { saving, errorMsg, setErrorMsg, savePreset } = useGuideSavePreset({
    presetId: target.preset.id,
    onSavingChange,
  });

  const activeProfile = useMemo(
    () => getMiniMaxH3ImageGpuProfile(selectedGpu),
    [selectedGpu],
  );
  const driveValidation = useMemo(
    () => driveModelDirSchema.safeParse(config.driveModelDir),
    [config.driveModelDir],
  );
  const safeConfig = useMemo<MiniMaxH3ImageDeploymentConfig>(
    () => ({
      ...config,
      driveModelDir: driveValidation.success
        ? driveValidation.data
        : DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT.driveModelDir,
    }),
    [config, driveValidation],
  );

  const weightFiles = useMemo(
    () => resolveMiniMaxH3ImageFiles(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const optimizationAdvice = useMemo(
    () => getMiniMaxH3ImageOptimizationAdvice(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const cliSteps = useMemo(
    () =>
      generateMiniMaxH3ImageCliSteps({
        sessionName: target.sessionName,
        gpuModel: selectedGpu,
        highMem,
        config: safeConfig,
      }),
    [target.sessionName, selectedGpu, highMem, safeConfig],
  );
  const pythonScript = useMemo(
    () => generateMiniMaxH3ImagePythonScript(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const notebookJson = useMemo(
    () => generateMiniMaxH3ImageNotebook(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );

  const canLaunch =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const handleSelectGpu = (gpu: GpuModel) => {
    const profile = getMiniMaxH3ImageGpuProfile(gpu);
    setSelectedGpu(gpu);
    setHighMem(profile.recommendedHighMem);
    setConfig((prev) => ({
      ...prev,
      driveCacheMode: profile.recommendedDriveMode,
    }));
  };

  const handleSave = () => {
    if (!driveValidation.success) {
      setErrorMsg(
        driveValidation.error.issues[0]?.message ?? 'Drive 目录格式无效',
      );
      return;
    }
    void savePreset(
      {
        acceleratorModel: selectedGpu,
        highMem: activeProfile.supportsHighMem ? highMem : false,
        deployment: safeConfig,
      },
      (updated) =>
        `已将 MiniMax-H3-Image（${updated.acceleratorModel}）部署参数保存至模板「${updated.name}」`,
    );
  };

  const handleOpenStudioImage = () => {
    closeDeploymentGuide();
    router.push('/studio?modality=image');
  };

  const handleLaunch = () => {
    if (!canLaunch) return;
    closeDeploymentGuide();
    openLaunchModal(target.preset, {
      gpuModel: selectedGpu,
      highMem: activeProfile.supportsHighMem ? highMem : false,
    });
  };

  return (
    <GuideShell
      icon={<ImageIcon className="h-4.5 w-4.5 shrink-0 text-slate-800" />}
      title="MiniMax-H3-Image 4K 生图与多图编辑部署方案"
      badge="ComfyUI · Comfy-Org/MiniMax-H3-Image"
      sessionName={target.sessionName}
      subtitle="社区成熟 ComfyUI 量化整合方案：原生 16MP / 4K 直出、6-Step CFG-1 极速采样、支持最多 16 图参考编辑并自动复用 MiniMax-H3 视频版的 32B 编码器缓存。"
      closeLabel="关闭 MiniMax-H3-Image 部署工作台"
      saving={saving}
      errorMsg={errorMsg}
      onClose={closeDeploymentGuide}
      refsTitle="参考社区方案与上游权重仓库："
      communityRefs={MINIMAX_H3_IMAGE_COMMUNITY_REFS}
      saveDisabled={saving || !driveValidation.success}
      onSave={handleSave}
      extraFooterActions={
        <button
          type="button"
          onClick={handleOpenStudioImage}
          disabled={saving}
          className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>打开生图工作台</span>
        </button>
      }
      selectedGpu={selectedGpu}
      launchDisabled={
        !canLaunch || selectedGpu === 'T4' || !driveValidation.success
      }
      launchTitle={
        selectedGpu === 'T4'
          ? 'T4 显存不足以运行 MiniMax-H3-Image，请切换 L4 / A100 / H100 / G4'
          : !canLaunch
            ? '请先确保 Colab CLI 就绪并完成登录'
            : `使用 ${selectedGpu} 创建 Colab 实例`
      }
      onLaunch={handleLaunch}
    >
      <GpuTierSelector
        title="1. 显卡档位匹配选择"
        profiles={MINIMAX_H3_IMAGE_GPU_PROFILES}
        selectedGpu={selectedGpu}
        activeProfile={activeProfile}
        highMem={highMem}
        highMemSupportedHint="A100/G4/H100 建议开启"
        highMemUnsupportedHint="L4 单内存规格不支持"
        isWarnTier={(p) => p.tier === 'not-recommended'}
        renderProfileMeta={(p) => p.ditPrecision}
        warningTitle="不建议使用 T4 运行 MiniMax-H3-Image"
        warningTone="rose"
        onSelectGpu={handleSelectGpu}
        onToggleHighMem={setHighMem}
      >
        <GuideWeightFilesBox
          title={`${activeProfile.label}（${activeProfile.architecture}）· 预估磁盘 ${activeProfile.estimatedDiskGb}`}
          notes={activeProfile.notes}
          flagLabel={activeProfile.launchVramFlag ?? '自动动态显存'}
          files={weightFiles.map((f) => ({
            key: f.hfPath,
            role: f.role,
            comfySubdir: f.comfySubdir,
            filename: f.filename,
            note: f.note,
          }))}
        />
      </GpuTierSelector>

      <DriveCacheSection
        title="2. Google Drive 权重挂载与跨模型复用"
        inputId="minimax-img-drive-dir"
        driveModelDir={config.driveModelDir}
        driveCacheMode={config.driveCacheMode}
        validationError={
          !driveValidation.success
            ? driveValidation.error.issues[0]?.message
            : null
        }
        helperText={
          <>
            部署脚本会自动检测{' '}
            <code className="font-mono">minimax-h3/text_encoders</code>{' '}
            下已下载的 Qwen3-VL 32B 编码器并直接复用，避免重复拉取。
          </>
        }
        onChangeDir={(driveModelDir) =>
          setConfig((prev) => ({ ...prev, driveModelDir }))
        }
        onChangeCacheMode={(driveCacheMode) =>
          setConfig((prev) => ({ ...prev, driveCacheMode }))
        }
      />

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            3. 社区整合参数与量化策略配置
          </h2>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="space-y-1.5">
              <span className="block font-medium text-slate-700">
                默认工作流
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 't2i', label: 'T2I 文生图' },
                    { id: 'edit', label: 'Edit 多图编辑' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, workflow: opt.id }))
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      config.workflow === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="minimax-img-quant-select"
                className="block font-medium text-slate-700"
              >
                DiT 量化精度
              </label>
              <select
                id="minimax-img-quant-select"
                value={config.quantPreset}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    quantPreset: e.target
                      .value as MiniMaxH3ImageDeploymentConfig['quantPreset'],
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="auto">auto（按显卡自动匹配）</option>
                <option value="int8_convrot">
                  INT8 ConvRot (~21 GB · 官方平衡)
                </option>
                <option value="w4a8">W4A8 (~12.5 GB · 低显存)</option>
                <option value="bf16">BF16 (~40.2 GB · 高显存无损)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="minimax-img-pe-select"
                className="block font-medium text-slate-700"
              >
                Prompt Enhancer（可选）
              </label>
              <select
                id="minimax-img-pe-select"
                value={config.promptEnhancer}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    promptEnhancer: e.target
                      .value as MiniMaxH3ImageDeploymentConfig['promptEnhancer'],
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="none">不下载（生图直连更快）</option>
                <option value="qwen3.5-9b">
                  Qwen3.5 9B GPTQ (~7.34 GB 轻量扩写)
                </option>
                <option value="qwen3.8-27b-pe">
                  Qwen3.8 27B PE GPTQ (官方精调扩写)
                </option>
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="block font-medium text-slate-700">
                WebUI 访问通道
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'ssh-tunnel', label: 'SSH 隧道' },
                    { id: 'cloudflared', label: 'Cloudflared' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, exposureMode: opt.id }))
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      config.exposureMode === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <span className="block font-medium text-slate-700">
                Attention 加速核
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'sdpa-flash', label: 'PyTorch SDPA（稳定优先）' },
                    { id: 'scoped-sage', label: '节点级 Scoped SageAttention' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, attentionMode: opt.id }))
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                      config.attentionMode === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              {(
                [
                  { key: 'enableClipCache', label: '32B CLIP 缓存' },
                  { key: 'enableTorchCompile', label: 'torch.compile' },
                  { key: 'enableHfTransfer', label: 'HF Transfer' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={config[item.key]}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <GuideAdviceGrid items={optimizationAdvice} warningTone="rose" />
        </div>
      </section>

      <OutputArtifactsSection
        title="4. 实时生成的执行步骤与脚本产物"
        keyPrefix="img"
        activeTab={outputTab}
        onTabChange={setOutputTab}
        cliSteps={cliSteps}
        pythonScript={pythonScript}
        pythonFilename="deploy-minimax-h3-image.py"
        notebookJson={notebookJson}
        notebookFilename="minimax-h3-image-colab.ipynb"
        notebookDescription="可直接导入 Google Colab 网页端或配合当前模板 GPU 运行。"
        notebookCells={[
          'Cell 1 · 挂载 Google Drive 与 GPU/磁盘自检',
          'Cell 2 · 更新/安装 ComfyUI（含 MiniMaxH3ImageConditioning）与 KJNodes',
          'Cell 3 · 校验/复用 Qwen3-VL 32B 与 Image 量化权重并写入 extra_model_paths.yaml',
          'Cell 4 · 启动 ComfyUI 与隧道/端口转发提示',
        ]}
      />
    </GuideShell>
  );
}
