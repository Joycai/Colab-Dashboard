'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Play,
  Save,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { ApiClientError, apiRequest } from '@/lib/api-client';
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
import { LlmDeploymentGuideContent } from '@/components/presets/llm-deployment-guide-content';
import { MiniMaxH3ImageDeploymentGuideContent } from '@/components/presets/minimax-h3-image-deployment-guide-content';
import { QwenImageEditDeploymentGuideContent } from '@/components/presets/qwen-image-edit-deployment-guide-content';
import {
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  type MiniMaxH3DeploymentConfig,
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

export function DeploymentGuideModal() {
  const {
    cliStatus,
    authStatus,
    deploymentGuideTarget,
    closeDeploymentGuide,
    openLaunchModal,
    refreshPresets,
    notify,
  } = useConsole();

  const dialogRef = useRef<HTMLDialogElement>(null);

  const [selectedGpu, setSelectedGpu] = useState<GpuModel>('G4');
  const [highMem, setHighMem] = useState<boolean>(true);
  const [config, setConfig] = useState<MiniMaxH3DeploymentConfig>(
    DEFAULT_MINIMAX_H3_DEPLOYMENT,
  );
  const [outputTab, setOutputTab] = useState<OutputTab>('cli');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (deploymentGuideTarget && !dialog.open) {
      const preset = deploymentGuideTarget.preset;
      const initialProfile = getMiniMaxH3GpuProfile(
        deploymentGuideTarget.gpuModel ?? preset.acceleratorModel ?? 'G4',
      );
      setSelectedGpu(initialProfile.gpuModel);
      setHighMem(
        initialProfile.supportsHighMem
          ? (deploymentGuideTarget.highMem ?? preset.highMem)
          : false,
      );
      setConfig(
        preset.deployment?.templateId === 'minimax-h3'
          ? preset.deployment
          : DEFAULT_MINIMAX_H3_DEPLOYMENT,
      );
      setOutputTab('cli');
      setErrorMsg(null);
      setCopiedKey(null);
      dialog.showModal();
    } else if (!deploymentGuideTarget && dialog.open) {
      dialog.close();
    }
  }, [deploymentGuideTarget]);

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
        sessionName: deploymentGuideTarget?.sessionName,
        gpuModel: selectedGpu,
        highMem,
        config: safeConfig,
      }),
    [deploymentGuideTarget?.sessionName, selectedGpu, highMem, safeConfig],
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

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSavePreset = async () => {
    if (!deploymentGuideTarget || saving) return;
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
        `/api/presets/${encodeURIComponent(deploymentGuideTarget.preset.id)}`,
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
        message: `已将 MiniMax-H3（${updated.acceleratorModel}）部署参数保存至模板「${updated.name}」`,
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
    if (!deploymentGuideTarget || !canLaunch) return;
    const preset = deploymentGuideTarget.preset;
    closeDeploymentGuide();
    openLaunchModal(preset, {
      gpuModel: selectedGpu,
      highMem: activeProfile.supportsHighMem ? highMem : false,
    });
  };

  const isLlmGuide =
    deploymentGuideTarget?.preset.deployment?.templateId === 'hf-gguf-llm';
  const isMiniMaxImageGuide =
    deploymentGuideTarget?.preset.deployment?.templateId === 'minimax-h3-image';
  const isQwenEditGuide =
    deploymentGuideTarget?.preset.deployment?.templateId ===
    'qwen-image-edit-2511';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="deployment-guide-title"
      onCancel={(e) => {
        if (saving) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (!saving) closeDeploymentGuide();
      }}
      className="m-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {isLlmGuide && deploymentGuideTarget ? (
        <LlmDeploymentGuideContent
          key={`${deploymentGuideTarget.preset.id}:${deploymentGuideTarget.sessionName ?? ''}:${deploymentGuideTarget.gpuModel ?? ''}`}
          target={deploymentGuideTarget}
        />
      ) : isMiniMaxImageGuide && deploymentGuideTarget ? (
        <MiniMaxH3ImageDeploymentGuideContent
          key={`${deploymentGuideTarget.preset.id}:${deploymentGuideTarget.sessionName ?? ''}:${deploymentGuideTarget.gpuModel ?? ''}`}
          target={deploymentGuideTarget}
        />
      ) : isQwenEditGuide && deploymentGuideTarget ? (
        <QwenImageEditDeploymentGuideContent
          key={`${deploymentGuideTarget.preset.id}:${deploymentGuideTarget.sessionName ?? ''}:${deploymentGuideTarget.gpuModel ?? ''}`}
          target={deploymentGuideTarget}
        />
      ) : (
      <div className="flex max-h-[86vh] flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4.5 w-4.5 shrink-0 text-slate-800" />
              <h1
                id="deployment-guide-title"
                className="text-base font-semibold text-slate-900"
              >
                MiniMax-H3 多显卡部署与加速工作台
              </h1>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                ComfyUI · Comfy-Org/MiniMax-H3
              </span>
              {deploymentGuideTarget?.sessionName && (
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
                  已绑定会话: {deploymentGuideTarget.sessionName}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              基于社区成熟 ComfyUI 量化分包与 Google Drive 持久化方案，按显卡自动匹配权重并规避全局 SageAttention 白噪音陷阱。
            </p>
          </div>
          <button
            type="button"
            onClick={closeDeploymentGuide}
            disabled={saving}
            aria-label="关闭 MiniMax-H3 部署工作台"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs">
          {/* Section A: GPU Profile Matching */}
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
                    ? 'A100/G4/H100 建议开启'
                    : 'L4 单内存规格不支持'}
                  ）
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {MINIMAX_H3_GPU_PROFILES.map((profile) => {
                const isSelected = profile.gpuModel === selectedGpu;
                const isWarn = profile.tier === 'not-recommended';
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
                      {profile.ditPrecision}
                    </p>
                  </button>
                );
              })}
            </div>

            {activeProfile.warning && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div className="space-y-0.5">
                  <p className="font-semibold">不建议使用 T4 运行 MiniMax-H3</p>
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
                  {activeProfile.launchVramFlag ?? '自动动态显存'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                {weightFiles.map((file) => (
                  <div
                    key={file.hfPath}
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

          {/* Section B: Google Drive Weight Mounting & Caching */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                2. Google Drive 权重挂载与防重复下载
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12">
              <div className="space-y-1.5 md:col-span-6">
                <label
                  htmlFor="minimax-drive-dir"
                  className="block font-medium text-slate-700"
                >
                  Google Drive 持久化模型目录
                </label>
                <input
                  id="minimax-drive-dir"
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
                    部署脚本会检查该目录内已存在的完整权重（&gt;1MB）并自动跳过下载。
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
                      L4 / A100 推荐 · 防 FUSE 换页掉速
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

          {/* Section C: MiniMax-H3 Acceleration Stack */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                3. MiniMax-H3 加速方案与关键避坑配置
              </h2>
            </div>

            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Workflow */}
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

                {/* Turbo Mode */}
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

                {/* Exposure Mode */}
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

              {/* Attention + Toggles */}
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:grid-cols-2">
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
                          attentionMode: 'scoped-sage',
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                        config.attentionMode === 'scoped-sage'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      节点级 Scoped SageAttention
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          attentionMode: 'sdpa-flash',
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                        config.attentionMode === 'sdpa-flash'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      PyTorch SDPA / FlashAttention
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.enableAdaptiveCache}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          enableAdaptiveCache: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>AdaptiveCache / TeaCache</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.enableClipCache}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          enableClipCache: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>32B CLIP 条件缓存</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.enableTorchCompile}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          enableTorchCompile: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>torch.compile（批量出片）</span>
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
                    <span>HF Transfer 高速拉取</span>
                  </label>
                  <label className="col-span-2 flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={config.enableCharacterSwapLora}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          enableCharacterSwapLora: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>
                      Ref2VA 视频换人 LoRA (h3_character_swap_v1.5)
                    </span>
                  </label>
                </div>
              </div>

              {/* Critical SageAttention Warning */}
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <p>
                  <span className="font-semibold">核心加速避坑：</span>
                  严禁在 ComfyUI 全局命令行附加全局 SageAttention 参数（长音视频联合序列会被破坏为雪花屏/白噪音）。本方案已强制关闭全局开关，仅通过{' '}
                  <span className="font-mono font-medium">KJNodes</span> 节点在 DiT 注意力层安全启用（提速约 30%）。
                </p>
              </div>

              {/* Structured Acceleration Advice */}
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {accelerationAdvice.map((item) => (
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
                            ? 'bg-rose-100 text-rose-700'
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

          {/* Section D: Generated Artifacts */}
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
                          void handleCopy(`step-${step.step}`, step.command)
                        }
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {copiedKey === `step-${step.step}` ? (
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
                    保存为 <span className="font-mono font-semibold">deploy-minimax-h3.py</span> 后可直接配合{' '}
                    <span className="font-mono">colab exec -f deploy-minimax-h3.py --timeout 0</span> 运行。
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy('python', pythonScript)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedKey === 'python' ? (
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
                          'deploy-minimax-h3.py',
                          pythonScript,
                          'text/x-python;charset=utf-8',
                        )
                      }
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                    >
                      <Download className="h-3 w-3" />
                      <span>下载 deploy-minimax-h3.py</span>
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
                      可直接导入 Google Colab 网页端或配合当前模板 GPU 运行。
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy('notebook', notebookJson)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedKey === 'notebook' ? (
                        <>
                          <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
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
                          'minimax-h3-colab.ipynb',
                          notebookJson,
                          'application/x-ipynb+json;charset=utf-8',
                        )
                      }
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                    >
                      <Download className="h-3 w-3" />
                      <span>下载 minimax-h3-colab.ipynb</span>
                    </button>
                  </div>
                </div>

                <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    'Cell 1 · 挂载 Google Drive 与 GPU/磁盘自检',
                    'Cell 2 · 安装 ComfyUI、KJNodes、TeaCache 与节点级 SageAttention',
                    'Cell 3 · 校验 Drive 权重并写入 extra_model_paths.yaml',
                    'Cell 4 · 启动 ComfyUI 与隧道/端口转发提示',
                  ].map((label) => (
                    <li
                      key={label}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700"
                    >
                      {label}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>

          {/* Community References */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-[11px] font-semibold text-slate-700">
              参考社区方案与上游权重仓库：
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {MINIMAX_H3_COMMUNITY_REFS.map((ref) => (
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
              disabled={saving || !driveValidation.success}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? '保存中…' : '保存配置到模板'}</span>
            </button>

            {!deploymentGuideTarget?.sessionName && (
              <button
                type="button"
                onClick={handleLaunchWithSelection}
                disabled={
                  !canLaunch || selectedGpu === 'T4' || !driveValidation.success
                }
                title={
                  selectedGpu === 'T4'
                    ? 'T4 显存不足以运行 MiniMax-H3，请切换 L4 / A100 / H100 / G4'
                    : !canLaunch
                      ? '请先确保 Colab CLI 就绪并完成登录'
                      : `使用 ${selectedGpu} 创建 Colab 实例`
                }
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>使用当前显卡创建实例（{selectedGpu}）</span>
              </button>
            )}
          </div>
        </div>
      </div>
      )}
    </dialog>
  );
}
