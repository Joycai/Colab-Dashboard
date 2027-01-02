'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Shirt, Zap } from 'lucide-react';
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
  QWEN_EDIT_2511_COMMUNITY_REFS,
  QWEN_EDIT_2511_GPU_PROFILES,
  generateQwenEdit2511CliSteps,
  generateQwenEdit2511Notebook,
  generateQwenEdit2511PythonScript,
  getQwenEdit2511GpuProfile,
  getQwenEdit2511OptimizationAdvice,
  resolveQwenEdit2511Files,
} from '@/lib/deployments/qwen-image-edit-2511';
import type { GpuModel } from '@/lib/schemas/common';
import {
  DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
  type QwenImageEdit2511DeploymentConfig,
  driveModelDirSchema,
} from '@/lib/schemas/deployment';

interface QwenImageEditDeploymentGuideContentProps {
  target: DeploymentGuideTarget;
  onSavingChange?: (saving: boolean) => void;
}

export function QwenImageEditDeploymentGuideContent({
  target,
  onSavingChange,
}: QwenImageEditDeploymentGuideContentProps) {
  const router = useRouter();
  const { cliStatus, authStatus } = useConsoleData();
  const { closeDeploymentGuide, openLaunchModal } = useConsoleActions();

  const initialDeployment =
    target.preset.deployment?.templateId === 'qwen-image-edit-2511'
      ? target.preset.deployment
      : DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT;
  const initialProfile = getQwenEdit2511GpuProfile(
    target.gpuModel ?? target.preset.acceleratorModel ?? 'L4',
  );

  const [selectedGpu, setSelectedGpu] = useState<GpuModel>(
    initialProfile.gpuModel,
  );
  const [highMem, setHighMem] = useState<boolean>(
    initialProfile.supportsHighMem
      ? (target.highMem ?? target.preset.highMem)
      : false,
  );
  const [config, setConfig] = useState<QwenImageEdit2511DeploymentConfig>(
    initialDeployment,
  );
  const [outputTab, setOutputTab] = useState<GuideOutputTab>('cli');
  const { saving, errorMsg, setErrorMsg, savePreset } = useGuideSavePreset({
    presetId: target.preset.id,
    onSavingChange,
  });

  const activeProfile = useMemo(
    () => getQwenEdit2511GpuProfile(selectedGpu),
    [selectedGpu],
  );
  const driveValidation = useMemo(
    () => driveModelDirSchema.safeParse(config.driveModelDir),
    [config.driveModelDir],
  );
  const safeConfig = useMemo<QwenImageEdit2511DeploymentConfig>(
    () => ({
      ...config,
      driveModelDir: driveValidation.success
        ? driveValidation.data
        : DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT.driveModelDir,
    }),
    [config, driveValidation],
  );

  const weightFiles = useMemo(
    () => resolveQwenEdit2511Files(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const optimizationAdvice = useMemo(
    () => getQwenEdit2511OptimizationAdvice(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const cliSteps = useMemo(
    () =>
      generateQwenEdit2511CliSteps({
        sessionName: target.sessionName,
        gpuModel: selectedGpu,
        highMem,
        config: safeConfig,
      }),
    [target.sessionName, selectedGpu, highMem, safeConfig],
  );
  const pythonScript = useMemo(
    () => generateQwenEdit2511PythonScript(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const notebookJson = useMemo(
    () => generateQwenEdit2511Notebook(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );

  const canLaunch =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const handleSelectGpu = (gpu: GpuModel) => {
    const profile = getQwenEdit2511GpuProfile(gpu);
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
        `已将 Qwen-Image-Edit-2511（${updated.acceleratorModel}）部署参数保存至模板「${updated.name}」`,
    );
  };

  const handleOpenCharacterWorkbench = () => {
    closeDeploymentGuide();
    router.push('/studio?modality=character');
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
      icon={<Shirt className="h-4.5 w-4.5 shrink-0 text-slate-800" />}
      title="Qwen-Image-Edit-2511 换人 / 换装 / 一致性部署工作台"
      badge="ComfyUI · L4 24GB 友好"
      sessionName={target.sessionName}
      subtitle="打包社区成熟的 4-Step Lightning、BFS 换人/换头、Multiple-Angles 多视角与 Extract-Outfit 服装平铺 LoRA，配合原生 FluxKontextMultiReferenceLatentMethod 对齐节点实现免遮罩高精度替换。"
      closeLabel="关闭 Qwen-Image-Edit-2511 部署工作台"
      saving={saving}
      errorMsg={errorMsg}
      onClose={closeDeploymentGuide}
      refsTitle="参考社区方案与上游权重仓库："
      communityRefs={QWEN_EDIT_2511_COMMUNITY_REFS}
      saveDisabled={saving || !driveValidation.success}
      onSave={handleSave}
      extraFooterActions={
        <button
          type="button"
          onClick={handleOpenCharacterWorkbench}
          disabled={saving}
          className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
        >
          <Shirt className="h-3.5 w-3.5" />
          <span>打开换人/换装工作台</span>
        </button>
      }
      selectedGpu={selectedGpu}
      launchDisabled={!canLaunch || !driveValidation.success}
      onLaunch={handleLaunch}
    >
      <GpuTierSelector
        title="1. 显卡档位匹配选择"
        profiles={QWEN_EDIT_2511_GPU_PROFILES}
        selectedGpu={selectedGpu}
        activeProfile={activeProfile}
        highMem={highMem}
        highMemSupportedHint="T4/A100/G4/H100 可选"
        highMemUnsupportedHint="L4 单内存规格自动禁用"
        isRecommendedTier={(p) => p.tier === 'recommended'}
        renderProfileMeta={(p) => p.ditPrecision}
        warningTitle="T4 显存运行提示"
        warningTone="amber"
        onSelectGpu={handleSelectGpu}
        onToggleHighMem={setHighMem}
      >
        <GuideWeightFilesBox
          title={`${activeProfile.label}（${activeProfile.architecture}）· 预估磁盘 ${activeProfile.estimatedDiskGb}`}
          notes={activeProfile.notes}
          flagLabel={activeProfile.launchVramFlag ?? '标准显存调度'}
          files={weightFiles.map((f) => ({
            key: `${f.repoId}/${f.hfPath}`,
            role: f.role,
            comfySubdir: f.comfySubdir,
            filename: f.filename,
            note: f.note,
          }))}
        />
      </GpuTierSelector>

      <DriveCacheSection
        title="2. Google Drive 权重挂载与缓存策略"
        inputId="qwen-edit-drive-dir"
        driveModelDir={config.driveModelDir}
        driveCacheMode={config.driveCacheMode}
        validationError={
          !driveValidation.success
            ? driveValidation.error.issues[0]?.message
            : null
        }
        helperText={
          <>
            脚本会自动展平 <code className="font-mono">split_files/</code>{' '}
            路径并在社区 LoRA 更名时使用 HfApi 正则兜底匹配。
          </>
        }
        nvmeNote="L4 / A100 推荐 · 防 FUSE 掉速"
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
            3. 社区 LoRA 套件与量化策略配置
          </h2>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="qwen-edit-quant-select"
                className="block font-medium text-slate-700"
              >
                DiT 量化精度
              </label>
              <select
                id="qwen-edit-quant-select"
                value={config.quantPreset}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    quantPreset: e.target
                      .value as QwenImageEdit2511DeploymentConfig['quantPreset'],
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="auto">auto（默认 FP8Mixed ~20.5GB）</option>
                <option value="fp8mixed">FP8Mixed（L4/A100 推荐）</option>
                <option value="int8_convrot">INT8 ConvRot (~21GB)</option>
                <option value="bf16">BF16（完整无损 · 高显存）</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="block font-medium text-slate-700">
                Attention 加速核
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'sdpa-flash', label: 'PyTorch SDPA' },
                    { id: 'scoped-sage', label: 'Scoped SageAttention' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, attentionMode: opt.id }))
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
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

          <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 md:grid-cols-5">
            {(
              [
                { key: 'enableLightningLora', label: '4-Step Lightning' },
                { key: 'enableHeadSwapLora', label: 'BFS 换人/换头 LoRA' },
                { key: 'enableMultiAngleLora', label: '多视角一致性 LoRA' },
                { key: 'enableExtractOutfitLora', label: '服装提取平铺 LoRA' },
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

          <GuideAdviceGrid items={optimizationAdvice} warningTone="amber" />
        </div>
      </section>

      <OutputArtifactsSection
        title="4. 实时生成的执行步骤与脚本产物"
        keyPrefix="qwen"
        activeTab={outputTab}
        onTabChange={setOutputTab}
        cliSteps={cliSteps}
        pythonScript={pythonScript}
        pythonFilename="deploy-qwen-image-edit-2511.py"
        pythonHint={
          <>
            保存为{' '}
            <span className="font-mono font-semibold">
              deploy-qwen-image-edit-2511.py
            </span>{' '}
            后配合 <span className="font-mono">colab exec --timeout 0</span>{' '}
            运行。
          </>
        }
        notebookJson={notebookJson}
        notebookFilename="qwen-image-edit-2511-colab.ipynb"
        notebookDescription="可直接导入 Google Colab 网页端或配合 L4 / A100 实例运行。"
      />
    </GuideShell>
  );
}
