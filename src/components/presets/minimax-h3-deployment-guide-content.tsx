'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Sparkles, Zap } from 'lucide-react';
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
  MINIMAX_H3_COMMUNITY_REFS,
  MINIMAX_H3_GPU_PROFILES,
  generateMiniMaxH3CliSteps,
  generateMiniMaxH3Notebook,
  generateMiniMaxH3PythonScript,
  getMiniMaxH3AccelerationAdvice,
  getMiniMaxH3GpuProfile,
  resolveMiniMaxH3Files,
} from '@/lib/deployments/minimax-h3';
import type { GpuModel } from '@/lib/schemas/common';
import {
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  type MiniMaxH3DeploymentConfig,
  driveModelDirSchema,
} from '@/lib/schemas/deployment';

interface MiniMaxH3DeploymentGuideContentProps {
  target: DeploymentGuideTarget;
  onSavingChange?: (saving: boolean) => void;
}

export function MiniMaxH3DeploymentGuideContent({
  target,
  onSavingChange,
}: MiniMaxH3DeploymentGuideContentProps) {
  const { cliStatus, authStatus } = useConsoleData();
  const { closeDeploymentGuide, openLaunchModal } = useConsoleActions();

  const initialDeployment =
    target.preset.deployment?.templateId === 'minimax-h3'
      ? target.preset.deployment
      : DEFAULT_MINIMAX_H3_DEPLOYMENT;
  const initialProfile = getMiniMaxH3GpuProfile(
    target.gpuModel ?? target.preset.acceleratorModel ?? 'G4',
  );

  const [selectedGpu, setSelectedGpu] = useState<GpuModel>(
    initialProfile.gpuModel,
  );
  const [highMem, setHighMem] = useState<boolean>(
    initialProfile.supportsHighMem
      ? (target.highMem ?? target.preset.highMem)
      : false,
  );
  const [config, setConfig] = useState<MiniMaxH3DeploymentConfig>(
    initialDeployment,
  );
  const [outputTab, setOutputTab] = useState<GuideOutputTab>('cli');
  const { saving, errorMsg, setErrorMsg, savePreset } = useGuideSavePreset({
    presetId: target.preset.id,
    onSavingChange,
  });

  const activeProfile = useMemo(
    () => getMiniMaxH3GpuProfile(selectedGpu),
    [selectedGpu],
  );
  const driveValidation = useMemo(
    () => driveModelDirSchema.safeParse(config.driveModelDir),
    [config.driveModelDir],
  );
  const safeConfig = useMemo<MiniMaxH3DeploymentConfig>(
    () => ({
      ...config,
      driveModelDir: driveValidation.success
        ? driveValidation.data
        : DEFAULT_MINIMAX_H3_DEPLOYMENT.driveModelDir,
    }),
    [config, driveValidation],
  );

  const weightFiles = useMemo(
    () => resolveMiniMaxH3Files(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const accelerationAdvice = useMemo(
    () => getMiniMaxH3AccelerationAdvice(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const cliSteps = useMemo(
    () =>
      generateMiniMaxH3CliSteps({
        sessionName: target.sessionName,
        gpuModel: selectedGpu,
        highMem,
        config: safeConfig,
      }),
    [target.sessionName, selectedGpu, highMem, safeConfig],
  );
  const pythonScript = useMemo(
    () => generateMiniMaxH3PythonScript(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );
  const notebookJson = useMemo(
    () => generateMiniMaxH3Notebook(selectedGpu, safeConfig),
    [selectedGpu, safeConfig],
  );

  const canLaunch =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const handleSelectGpu = (gpu: GpuModel) => {
    const profile = getMiniMaxH3GpuProfile(gpu);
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
        `已将 MiniMax-H3（${updated.acceleratorModel}）部署参数保存至模板「${updated.name}」`,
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

  return (
    <GuideShell
      icon={<Sparkles className="h-4.5 w-4.5 shrink-0 text-slate-800" />}
      title="MiniMax-H3 多显卡部署与加速工作台"
      badge="ComfyUI · Comfy-Org/MiniMax-H3"
      sessionName={target.sessionName}
      subtitle="基于社区成熟 ComfyUI 量化分包与 Google Drive 持久化方案，按显卡自动匹配权重并规避全局 SageAttention 白噪音陷阱。"
      closeLabel="关闭 MiniMax-H3 部署工作台"
      saving={saving}
      errorMsg={errorMsg}
      onClose={closeDeploymentGuide}
      refsTitle="参考社区方案与上游权重仓库："
      communityRefs={MINIMAX_H3_COMMUNITY_REFS}
      saveDisabled={saving || !driveValidation.success}
      onSave={handleSave}
      selectedGpu={selectedGpu}
      launchDisabled={
        !canLaunch || selectedGpu === 'T4' || !driveValidation.success
      }
      launchTitle={
        selectedGpu === 'T4'
          ? 'T4 显存不足以运行 MiniMax-H3，请切换 L4 / A100 / H100 / G4'
          : !canLaunch
            ? '请先确保 Colab CLI 就绪并完成登录'
            : `使用 ${selectedGpu} 创建 Colab 实例`
      }
      onLaunch={handleLaunch}
    >
      <GpuTierSelector
        title="1. 显卡档位匹配选择"
        profiles={MINIMAX_H3_GPU_PROFILES}
        selectedGpu={selectedGpu}
        activeProfile={activeProfile}
        highMem={highMem}
        highMemSupportedHint="A100/G4/H100 建议开启"
        highMemUnsupportedHint="L4 单内存规格不支持"
        isWarnTier={(p) => p.tier === 'not-recommended'}
        renderProfileMeta={(p) => p.ditPrecision}
        warningTitle="不建议使用 T4 运行 MiniMax-H3"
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
        title="2. Google Drive 权重挂载与防重复下载"
        inputId="minimax-drive-dir"
        driveModelDir={config.driveModelDir}
        driveCacheMode={config.driveCacheMode}
        validationError={
          !driveValidation.success
            ? driveValidation.error.issues[0]?.message
            : null
        }
        helperText="部署脚本会检查该目录内已存在的完整权重（>1MB）并自动跳过下载。"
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
            3. MiniMax-H3 加速方案与关键避坑配置
          </h2>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <span className="block font-medium text-slate-700">
                工作流主干
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'fl2va', label: 'FL2VA 文/首尾帧' },
                    { id: 'ref2va', label: 'Ref2VA 参考一致性' },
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
                htmlFor="minimax-turbo-select"
                className="block font-medium text-slate-700"
              >
                Turbo 步数蒸馏方案
              </label>
              <select
                id="minimax-turbo-select"
                value={config.turboMode}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    turboMode: e.target
                      .value as MiniMaxH3DeploymentConfig['turboMode'],
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                <option value="turbo-8step">
                  8-Step Turbo（推荐平衡 · 2x–3x 提速）
                </option>
                <option value="turbo-4step">
                  4-Step Turbo（极速预览 · 4x–5x 提速）
                </option>
                <option value="base-30step">
                  原版 30 步（无 LoRA 蒸馏 · 最慢）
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
                    { id: 'ssh-tunnel', label: 'SSH 本地转发' },
                    { id: 'cloudflared', label: 'Cloudflared 链接' },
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
                    { id: 'scoped-sage', label: '节点级 Scoped SageAttention' },
                    { id: 'sdpa-flash', label: 'PyTorch SDPA / FlashAttention' },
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

            <div className="grid grid-cols-2 gap-2 pt-1">
              {(
                [
                  { key: 'enableAdaptiveCache', label: 'AdaptiveCache / TeaCache' },
                  { key: 'enableClipCache', label: '32B CLIP 条件缓存' },
                  { key: 'enableTorchCompile', label: 'torch.compile（批量出片）' },
                  { key: 'enableHfTransfer', label: 'HF Transfer 高速拉取' },
                  {
                    key: 'enableCharacterSwapLora',
                    label: 'Ref2VA 视频换人 LoRA (h3_character_swap_v1.5)',
                    span: true,
                  },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className={`flex items-center gap-2 text-xs text-slate-700 ${
                    'span' in item && item.span ? 'col-span-2' : ''
                  }`}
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

          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <p>
              <span className="font-semibold">核心加速避坑：</span>
              严禁在 ComfyUI 全局命令行附加全局 SageAttention 参数（长音视频联合序列会被破坏为雪花屏/白噪音）。本方案已强制关闭全局开关，仅通过{' '}
              <span className="font-mono font-medium">KJNodes</span> 节点在 DiT 注意力层安全启用（提速约 30%）。
            </p>
          </div>

          <GuideAdviceGrid items={accelerationAdvice} warningTone="rose" />
        </div>
      </section>

      <OutputArtifactsSection
        title="4. 实时生成的执行步骤与脚本产物"
        keyPrefix="h3"
        activeTab={outputTab}
        onTabChange={setOutputTab}
        cliSteps={cliSteps}
        pythonScript={pythonScript}
        pythonFilename="deploy-minimax-h3.py"
        notebookJson={notebookJson}
        notebookFilename="minimax-h3-colab.ipynb"
        notebookDescription="可直接导入 Google Colab 网页端或配合当前模板 GPU 运行。"
        notebookCells={[
          'Cell 1 · 挂载 Google Drive 与 GPU/磁盘自检',
          'Cell 2 · 安装 ComfyUI、KJNodes、TeaCache 与节点级 SageAttention',
          'Cell 3 · 校验 Drive 权重并写入 extra_model_paths.yaml',
          'Cell 4 · 启动 ComfyUI 与隧道/端口转发提示',
        ]}
      />
    </GuideShell>
  );
}
