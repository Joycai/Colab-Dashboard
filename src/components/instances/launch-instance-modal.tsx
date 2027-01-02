'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Cpu, Play, RefreshCw, X } from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { getHfGgufLlmGpuProfile } from '@/lib/deployments/hf-gguf-llm';
import { getMiniMaxH3GpuProfile } from '@/lib/deployments/minimax-h3';
import { getMiniMaxH3ImageGpuProfile } from '@/lib/deployments/minimax-h3-image';
import { getQwenEdit2511GpuProfile } from '@/lib/deployments/qwen-image-edit-2511';
import type { DeploymentTemplateId } from '@/lib/schemas/deployment';
import {
  type AcceleratorType,
  GPU_MODELS,
  SESSION_NAME_REGEX,
  TPU_MODELS,
} from '@/lib/schemas/common';
import type { ColabInstance } from '@/lib/schemas/instance';
import { type InstancePreset, isSingleShapeModel } from '@/lib/schemas/preset';

const MINIMAX_GPU_OPTIONS = ['G4', 'H100', 'A100', 'L4'] as const;
const LLM_GPU_OPTIONS = ['G4', 'H100', 'A100', 'L4', 'T4'] as const;

function getDeployProfileSummary(
  templateId: DeploymentTemplateId,
  gpuModel: string,
) {
  if (templateId === 'hf-gguf-llm') {
    const p = getHfGgufLlmGpuProfile(gpuModel);
    return {
      gpuModel: p.gpuModel,
      supportsHighMem: p.supportsHighMem,
      recommendedHighMem: p.recommendedHighMem,
      vramLabel: p.vramLabel,
      recommendedDriveMode: p.recommendedDriveMode,
      matchLabel: `${p.recommendedQuant} · ${p.recommendedCtxSize} ctx`,
    };
  }
  if (templateId === 'minimax-h3-image') {
    const p = getMiniMaxH3ImageGpuProfile(gpuModel);
    return {
      gpuModel: p.gpuModel,
      supportsHighMem: p.supportsHighMem,
      recommendedHighMem: p.recommendedHighMem,
      vramLabel: p.vramLabel,
      recommendedDriveMode: p.recommendedDriveMode,
      matchLabel: `${p.ditPrecision} · 6-Step CFG-1`,
    };
  }
  if (templateId === 'qwen-image-edit-2511') {
    const p = getQwenEdit2511GpuProfile(gpuModel);
    return {
      gpuModel: p.gpuModel,
      supportsHighMem: p.supportsHighMem,
      recommendedHighMem: p.recommendedHighMem,
      vramLabel: p.vramLabel,
      recommendedDriveMode: p.recommendedDriveMode,
      matchLabel: `${p.ditPrecision} · 4-Step Lightning`,
    };
  }
  const p = getMiniMaxH3GpuProfile(gpuModel);
  return {
    gpuModel: p.gpuModel,
    supportsHighMem: p.supportsHighMem,
    recommendedHighMem: p.recommendedHighMem,
    vramLabel: p.vramLabel,
    recommendedDriveMode: p.recommendedDriveMode,
    matchLabel: p.ditPrecision,
  };
}

function suggestSessionName(prefix?: string): string {
  const randomSuffix = Math.random().toString(36).slice(2, 6);
  const safePrefix =
    prefix && SESSION_NAME_REGEX.test(prefix) ? prefix : 'colab';
  return `${safePrefix.slice(0, 58)}-${randomSuffix}`;
}

export function formatHardwareLabel(item: {
  acceleratorType: AcceleratorType;
  acceleratorModel: string | null;
}): string {
  if (item.acceleratorType === 'cpu') return 'CPU';
  return `${item.acceleratorType.toUpperCase()} · ${item.acceleratorModel ?? ''}`;
}

export function LaunchInstanceModal() {
  const {
    launchModalOpen,
    launchPreset,
    launchOverride,
    presets,
    closeLaunchModal,
    openDeploymentGuide,
    afterInstanceMutation,
    registerAsyncCreation,
    notify,
  } = useConsole();

  const router = useRouter();
  const pathname = usePathname();

  const dialogRef = useRef<HTMLDialogElement>(null);

  const [mode, setMode] = useState<'preset' | 'custom'>('preset');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [presetGpuOverride, setPresetGpuOverride] = useState<string>('G4');
  const [presetHighMemOverride, setPresetHighMemOverride] =
    useState<boolean>(true);
  const [sessionName, setSessionName] = useState<string>('');
  const [acceleratorType, setAcceleratorType] =
    useState<AcceleratorType>('gpu');
  const [acceleratorModel, setAcceleratorModel] = useState<string>('T4');
  const [highMem, setHighMem] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (launchModalOpen && !dialog.open) {
      setErrorMsg(null);
      const initialPreset: InstancePreset | undefined =
        launchPreset ?? presets[0];

      if (initialPreset) {
        setMode('preset');
        setSelectedPresetId(initialPreset.id);
        setSessionName(suggestSessionName(initialPreset.sessionNamePrefix));
        const initGpu =
          launchOverride?.gpuModel ?? initialPreset.acceleratorModel ?? 'G4';
        const initProfile = initialPreset.deployment
          ? getDeployProfileSummary(initialPreset.deployment.templateId, initGpu)
          : getMiniMaxH3GpuProfile(initGpu);
        setPresetGpuOverride(initProfile.gpuModel);
        setPresetHighMemOverride(
          initProfile.supportsHighMem
            ? (launchOverride?.highMem ?? initialPreset.highMem)
            : false,
        );
      } else {
        setMode('custom');
        setSelectedPresetId('');
        setSessionName(suggestSessionName('colab'));
        setAcceleratorType('gpu');
        setAcceleratorModel('T4');
        setHighMem(false);
      }

      dialog.showModal();
    } else if (!launchModalOpen && dialog.open) {
      dialog.close();
    }
  }, [launchModalOpen, launchPreset, launchOverride, presets]);

  const activePreset = presets.find((p) => p.id === selectedPresetId) ?? null;
  const activeDeployProfile = activePreset?.deployment
    ? getDeployProfileSummary(
        activePreset.deployment.templateId,
        presetGpuOverride,
      )
    : null;
  const activeDeployGpuOptions =
    activePreset?.deployment?.templateId === 'hf-gguf-llm' ||
    activePreset?.deployment?.templateId === 'qwen-image-edit-2511'
      ? LLM_GPU_OPTIONS
      : MINIMAX_GPU_OPTIONS;

  const singleShapeDisabled =
    acceleratorType === 'tpu' ||
    (acceleratorType === 'gpu' && isSingleShapeModel(acceleratorModel));

  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    const next = presets.find((p) => p.id === presetId);
    if (next) {
      setSessionName(suggestSessionName(next.sessionNamePrefix));
      const profile = next.deployment
        ? getDeployProfileSummary(
            next.deployment.templateId,
            next.acceleratorModel ?? 'G4',
          )
        : getMiniMaxH3GpuProfile(next.acceleratorModel ?? 'G4');
      setPresetGpuOverride(profile.gpuModel);
      setPresetHighMemOverride(
        profile.supportsHighMem ? next.highMem : false,
      );
    }
  };

  const handleTypeChange = (nextType: AcceleratorType) => {
    setAcceleratorType(nextType);
    if (nextType === 'cpu') {
      setAcceleratorModel('');
    } else if (nextType === 'gpu') {
      setAcceleratorModel('T4');
    } else {
      setAcceleratorModel('V5E1');
      setHighMem(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = sessionName.trim();
    if (trimmedName && !SESSION_NAME_REGEX.test(trimmedName)) {
      setErrorMsg(
        '会话名必须以字母或数字开头，仅允许字母、数字、下划线或连字符，最长 64 个字符',
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const payload =
        mode === 'preset' && activePreset
          ? {
              presetId: activePreset.id,
              async: true,
              ...(trimmedName ? { sessionName: trimmedName } : {}),
              ...(activePreset.deployment
                ? {
                    acceleratorModel: presetGpuOverride,
                    highMem: isSingleShapeModel(presetGpuOverride)
                      ? false
                      : presetHighMemOverride,
                  }
                : {}),
            }
          : {
              async: true,
              ...(trimmedName ? { sessionName: trimmedName } : {}),
              acceleratorType,
              acceleratorModel:
                acceleratorType === 'cpu' ? null : acceleratorModel,
              highMem: singleShapeDisabled ? false : highMem,
            };

      const created = await apiRequest<ColabInstance>('/api/instances', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const launchedDeployPreset =
        mode === 'preset' && activePreset?.deployment ? activePreset : null;

      if (created.status === 'provisioning') {
        const guideTarget = launchedDeployPreset
          ? {
              preset: launchedDeployPreset,
              sessionName: created.sessionName,
              gpuModel: created.acceleratorModel ?? presetGpuOverride,
              highMem: created.highMem,
            }
          : null;

        registerAsyncCreation(created, guideTarget);
        closeLaunchModal();
        notify({
          type: 'success',
          message: `已提交实例 '${created.sessionName}' 的后台创建任务，可在「实例管理」查看进度或取消。`,
        });
        if (pathname !== '/instances') {
          router.push('/instances');
        }
        return;
      }

      closeLaunchModal();
      await afterInstanceMutation();
      notify({
        type: 'success',
        message: `实例 '${created.sessionName}' 已就绪（${formatHardwareLabel(created)}${created.highMem ? ' · High-RAM' : ''}）。`,
      });

      if (launchedDeployPreset) {
        openDeploymentGuide({
          preset: launchedDeployPreset,
          sessionName: created.sessionName,
          gpuModel: created.acceleratorModel ?? presetGpuOverride,
          highMem: created.highMem,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '创建 Colab 实例失败',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="launch-instance-title"
      onCancel={(e) => {
        if (submitting) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (!submitting) closeLaunchModal();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4.5 w-4.5 text-slate-700" />
          <h1 id="launch-instance-title" className="text-base font-semibold">
            创建 Colab 运行实例
          </h1>
        </div>
        <button
          type="button"
          onClick={closeLaunchModal}
          disabled={submitting}
          aria-label="关闭创建实例窗口"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            disabled={presets.length === 0 || submitting}
            onClick={() => setMode('preset')}
            className={`rounded-lg py-1.5 transition-colors disabled:opacity-50 ${
              mode === 'preset'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            基于配置模板
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => setMode('custom')}
            className={`rounded-lg py-1.5 transition-colors ${
              mode === 'custom'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            自定义硬件规格
          </button>
        </div>

        {mode === 'preset' && presets.length > 0 ? (
          <div className="space-y-2">
            <label
              htmlFor="launch-preset-select"
              className="block text-xs font-medium text-slate-700"
            >
              选择配置模板
            </label>
            <select
              id="launch-preset-select"
              value={selectedPresetId}
              onChange={(e) => handlePresetChange(e.target.value)}
              disabled={submitting}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}（{formatHardwareLabel(p)}
                  {p.highMem ? ' · High-RAM' : ''}）
                </option>
              ))}
            </select>

            {activePreset && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                    {activePreset.deployment
                      ? `GPU · ${presetGpuOverride}`
                      : formatHardwareLabel(activePreset)}
                  </span>
                  {(activePreset.deployment
                    ? !isSingleShapeModel(presetGpuOverride) &&
                      presetHighMemOverride
                    : activePreset.highMem) && (
                    <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                      High-RAM
                    </span>
                  )}
                  {activePreset.deployment && (
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      启动后弹出部署命令
                    </span>
                  )}
                </div>
                {activePreset.description && (
                  <p className="text-slate-600">{activePreset.description}</p>
                )}

                {activePreset.deployment && activeDeployProfile && (
                  <div className="space-y-2 border-t border-slate-200/80 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-700">
                        显卡档位快切（匹配对应量化与 Drive 缓存）
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={
                            activeDeployProfile.supportsHighMem
                              ? presetHighMemOverride
                              : false
                          }
                          disabled={
                            !activeDeployProfile.supportsHighMem || submitting
                          }
                          onChange={(e) =>
                            setPresetHighMemOverride(e.target.checked)
                          }
                          className="h-3 w-3 rounded border-slate-300"
                        />
                        <span>High-RAM</span>
                      </label>
                    </div>
                    <div
                      className={`grid gap-1.5 ${
                        activeDeployGpuOptions.length === 5
                          ? 'grid-cols-5'
                          : 'grid-cols-4'
                      }`}
                    >
                      {activeDeployGpuOptions.map((gpu) => {
                        const profile = activePreset.deployment
                          ? getDeployProfileSummary(
                              activePreset.deployment.templateId,
                              gpu,
                            )
                          : getMiniMaxH3GpuProfile(gpu);
                        const selected = presetGpuOverride === gpu;
                        return (
                          <button
                            key={gpu}
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              setPresetGpuOverride(gpu);
                              setPresetHighMemOverride(
                                profile.recommendedHighMem,
                              );
                            }}
                            className={`rounded-lg border px-2 py-1.5 text-left transition-colors ${
                              selected
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="font-mono text-[11px] font-semibold">
                              {gpu}
                            </div>
                            <div
                              className={`truncate text-[10px] ${
                                selected ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              {profile.vramLabel.split(' ')[0]}GB
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      匹配方案：<span className="font-medium text-slate-700">{activeDeployProfile.matchLabel}</span> · Drive 策略：<span className="font-mono text-slate-700">{activeDeployProfile.recommendedDriveMode}</span>
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div>
              <span className="block text-xs font-medium text-slate-700">
                加速器类型
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2 text-xs font-medium">
                {(['cpu', 'gpu', 'tpu'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleTypeChange(type)}
                    className={`rounded-lg border py-1.5 uppercase transition-colors ${
                      acceleratorType === type
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {acceleratorType !== 'cpu' && (
              <div>
                <label
                  htmlFor="launch-model-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  加速器型号
                </label>
                <select
                  id="launch-model-select"
                  value={acceleratorModel}
                  onChange={(e) => {
                    const nextModel = e.target.value;
                    setAcceleratorModel(nextModel);
                    if (isSingleShapeModel(nextModel)) setHighMem(false);
                  }}
                  disabled={submitting}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                >
                  {(acceleratorType === 'gpu' ? GPU_MODELS : TPU_MODELS).map(
                    (m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ),
                  )}
                </select>
              </div>
            )}

            <label className="flex items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={singleShapeDisabled ? false : highMem}
                disabled={singleShapeDisabled || submitting}
                onChange={(e) => setHighMem(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300"
              />
              <div>
                <span
                  className={`font-medium ${
                    singleShapeDisabled ? 'text-slate-400' : 'text-slate-800'
                  }`}
                >
                  启用高内存规格（High-RAM）
                </span>
                <p className="text-[11px] text-slate-500">
                  {singleShapeDisabled
                    ? 'L4 与 TPU 仅提供单一固定内存形状，不支持此选项。'
                    : '需要 Colab Pro 或 Pro+ 订阅权限。'}
                </p>
              </div>
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="launch-session-name"
            className="block text-xs font-medium text-slate-700"
          >
            会话名称（Session Name）
          </label>
          <input
            id="launch-session-name"
            type="text"
            autoFocus
            value={sessionName}
            disabled={submitting}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="如 dev-t4-01（留空将自动生成）"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
          <p className="text-[11px] text-slate-500">
            仅允许以字母或数字开头，包含字母、数字、下划线或连字符，最长 64 字符。
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={closeLaunchModal}
            disabled={submitting}
            className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>正在申请 VM 实例…</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>确认创建并启动</span>
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}
