'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Play,
  Save,
  Shirt,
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
import type { InstancePreset } from '@/lib/schemas/preset';

type OutputTab = 'cli' | 'python' | 'notebook';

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

interface QwenImageEditDeploymentGuideContentProps {
  target: DeploymentGuideTarget;
}

export function QwenImageEditDeploymentGuideContent({
  target,
}: QwenImageEditDeploymentGuideContentProps) {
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
  const [outputTab, setOutputTab] = useState<OutputTab>('cli');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSavePreset = async () => {
    if (saving) return;
    if (!driveValidation.success) {
      setErrorMsg(
        driveValidation.error.issues[0]?.message ?? 'Drive 目录格式无效',
      );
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
            deployment: safeConfig,
          }),
        },
      );
      await refreshPresets();
      notify({
        type: 'success',
        message: `已将 Qwen-Image-Edit-2511（${updated.acceleratorModel}）部署参数保存至模板「${updated.name}」`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '保存部署模板配置失败',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCharacterWorkbench = () => {
    closeDeploymentGuide();
    router.push('/studio?modality=character');
  };

  const handleLaunchWithSelection = () => {
    if (!canLaunch) return;
    const preset = target.preset;
    closeDeploymentGuide();
    openLaunchModal(preset, {
      gpuModel: selectedGpu,
      highMem: activeProfile.supportsHighMem ? highMem : false,
    });
  };

  return (
    <div className="flex max-h-[86vh] flex-col">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Shirt className="h-4.5 w-4.5 shrink-0 text-slate-800" />
            <h1
              id="deployment-guide-title"
              className="text-base font-semibold text-slate-900"
            >
              Qwen-Image-Edit-2511 换人 / 换装 / 一致性部署工作台
            </h1>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
              ComfyUI · L4 24GB 友好
            </span>
            {target.sessionName && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
                已绑定会话: {target.sessionName}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            打包社区成熟的 4-Step Lightning、BFS 换人/换头、Multiple-Angles 多视角与 Extract-Outfit 服装平铺 LoRA，配合原生 FluxKontextMultiReferenceLatentMethod 对齐节点实现免遮罩高精度替换。
          </p>
        </div>
        <button
          type="button"
          onClick={closeDeploymentGuide}
          disabled={saving}
          aria-label="关闭 Qwen-Image-Edit-2511 部署工作台"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs">
        {/* Section 1: GPU Matching */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              1. 显卡档位匹配选择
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
                  ? 'T4/A100/G4/H100 可选'
                  : 'L4 单内存规格自动禁用'}
                ）
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {QWEN_EDIT_2511_GPU_PROFILES.map((profile) => {
              const isSelected = profile.gpuModel === selectedGpu;
              const isRec = profile.tier === 'recommended';
              return (
                <button
                  key={profile.gpuModel}
                  type="button"
                  onClick={() => handleSelectGpu(profile.gpuModel)}
                  className={`btn-press flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : isRec
                        ? 'border-emerald-300 bg-emerald-50/40 text-slate-800 hover:border-emerald-400'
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
                          isSelected
                            ? 'bg-white/15 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {profile.vramLabel}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isSelected ? 'text-emerald-300' : 'text-slate-600'
                      }`}
                    >
                      {profile.badge}
                    </p>
                  </div>
                  <p
                    className={`mt-2 truncate font-mono text-[10px] ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {profile.ditPrecision}
                  </p>
                </button>
              );
            })}
          </div>

          {activeProfile.warning && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">T4 显存运行提示</p>
                <p className="leading-relaxed">{activeProfile.warning}</p>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900">
                  {activeProfile.label}（{activeProfile.architecture}）· 预估磁盘{' '}
                  {activeProfile.estimatedDiskGb}
                </p>
                <p className="text-[11px] text-slate-600">
                  {activeProfile.notes}
                </p>
              </div>
              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700">
                {activeProfile.launchVramFlag ?? '标准显存调度'}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              {weightFiles.map((file) => (
                <div
                  key={`${file.repoId}/${file.hfPath}`}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800">
                      {file.role}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      {file.comfySubdir}/
                    </span>
                  </div>
                  <p
                    title={file.filename}
                    className="mt-1 truncate font-mono text-[11px] text-slate-700"
                  >
                    {file.filename}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {file.note}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Drive Storage */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              2. Google Drive 权重挂载与缓存策略
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12">
            <div className="space-y-1.5 md:col-span-6">
              <label
                htmlFor="qwen-edit-drive-dir"
                className="block font-medium text-slate-700"
              >
                Google Drive 持久化模型目录
              </label>
              <input
                id="qwen-edit-drive-dir"
                type="text"
                value={config.driveModelDir}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    driveModelDir: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              />
              {!driveValidation.success ? (
                <p className="text-[11px] text-rose-600">
                  {driveValidation.error.issues[0]?.message}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  脚本会自动展平 <code className="font-mono">split_files/</code> 路径并在社区 LoRA 更名时使用 HfApi 正则兜底匹配。
                </p>
              )}
            </div>

            <div className="space-y-1.5 md:col-span-6">
              <span className="block font-medium text-slate-700">
                Drive 权重读取策略（I/O 性能优化）
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      driveCacheMode: 'nvme-sync',
                    }))
                  }
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    config.driveCacheMode === 'nvme-sync'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="font-semibold">本地 NVMe 暂存</p>
                  <p
                    className={`mt-0.5 text-[10px] ${
                      config.driveCacheMode === 'nvme-sync'
                        ? 'text-slate-300'
                        : 'text-slate-500'
                    }`}
                  >
                    L4 / A100 推荐 · 防 FUSE 掉速
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      driveCacheMode: 'drive-symlink',
                    }))
                  }
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    config.driveCacheMode === 'drive-symlink'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="font-semibold">Drive 直连映射</p>
                  <p
                    className={`mt-0.5 text-[10px] ${
                      config.driveCacheMode === 'drive-symlink'
                        ? 'text-slate-300'
                        : 'text-slate-500'
                    }`}
                  >
                    G4 / H100 推荐 · 免复制秒启
                  </p>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Community LoRA Suite & Parameters */}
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
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        attentionMode: 'sdpa-flash',
                      }))
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      config.attentionMode === 'sdpa-flash'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    PyTorch SDPA
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        attentionMode: 'scoped-sage',
                      }))
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                      config.attentionMode === 'scoped-sage'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Scoped SageAttention
                  </button>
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
                        setConfig((prev) => ({
                          ...prev,
                          exposureMode: opt.id,
                        }))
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
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.enableLightningLora}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      enableLightningLora: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>4-Step Lightning</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.enableHeadSwapLora}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      enableHeadSwapLora: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>BFS 换人/换头 LoRA</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.enableMultiAngleLora}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      enableMultiAngleLora: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>多视角一致性 LoRA</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.enableExtractOutfitLora}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      enableExtractOutfitLora: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>服装提取平铺 LoRA</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.enableHfTransfer}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      enableHfTransfer: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>HF Transfer</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {optimizationAdvice.map((item) => (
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
          </div>
        </section>

        {/* Section 4: Generated Artifacts */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                4. 实时生成的执行步骤与脚本产物
              </h2>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-medium">
              {(
                [
                  { id: 'cli', label: 'CLI 执行步骤' },
                  { id: 'python', label: 'Python 脚本 (.py)' },
                  { id: 'notebook', label: 'Colab Notebook (.ipynb)' },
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
                        void handleCopy(`qwen-step-${step.step}`, step.command)
                      }
                      className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedKey === `qwen-step-${step.step}` ? (
                        <>
                          <Check
                            key="check"
                            className="copy-icon-pop h-3 w-3 text-emerald-600"
                          />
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
                  保存为{' '}
                  <span className="font-mono font-semibold">
                    deploy-qwen-image-edit-2511.py
                  </span>{' '}
                  后配合 <span className="font-mono">colab exec --timeout 0</span> 运行。
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('qwen-python', pythonScript)}
                    className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === 'qwen-python' ? (
                      <>
                        <Check
                          key="check"
                          className="copy-icon-pop h-3 w-3 text-emerald-600"
                        />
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
                        'deploy-qwen-image-edit-2511.py',
                        pythonScript,
                        'text/x-python;charset=utf-8',
                      )
                    }
                    className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                  >
                    <Download className="h-3 w-3" />
                    <span>下载 deploy-qwen-image-edit-2511.py</span>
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
                    可直接导入 Google Colab 网页端或配合 L4 / A100 实例运行。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('qwen-notebook', notebookJson)
                    }
                    className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === 'qwen-notebook' ? (
                      <>
                        <Check
                          key="check"
                          className="copy-icon-pop h-3 w-3 text-emerald-600"
                        />
                        <span>已复制 JSON</span>
                      </>
                    ) : (
                      <>
                        <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                        <span>复制 .ipynb</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        'qwen-image-edit-2511-colab.ipynb',
                        notebookJson,
                        'application/x-ipynb+json;charset=utf-8',
                      )
                    }
                    className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                  >
                    <Download className="h-3 w-3" />
                    <span>下载 qwen-image-edit-2511-colab.ipynb</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Community References */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <p className="text-[11px] font-semibold text-slate-700">
            参考社区方案与上游权重仓库：
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {QWEN_EDIT_2511_COMMUNITY_REFS.map((ref) => (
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
          className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          关闭
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenCharacterWorkbench}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
          >
            <Shirt className="h-3.5 w-3.5" />
            <span>打开换人/换装工作台</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSavePreset()}
            disabled={saving || !driveValidation.success}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? '保存中…' : '保存配置到模板'}</span>
          </button>

          {!target.sessionName && (
            <button
              type="button"
              onClick={handleLaunchWithSelection}
              disabled={!canLaunch || !driveValidation.success}
              className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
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
