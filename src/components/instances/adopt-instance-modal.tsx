'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Clapperboard,
  FileCode2,
  ImageIcon,
  Link2,
  RefreshCw,
  Shirt,
  X,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { formatHardwareLabel } from '@/components/instances/launch-instance-modal';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { sessionNameSchema } from '@/lib/schemas/common';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { InstancePreset } from '@/lib/schemas/preset';

interface AdoptInstanceModalProps {
  instance: ColabInstance | null;
  onClose: () => void;
}

function buildDefaultSessionName(
  instance: ColabInstance,
  preset: InstancePreset | null,
): string {
  const rawPrefix =
    preset?.sessionNamePrefix ||
    `colab-${(instance.acceleratorModel ?? instance.acceleratorType).toLowerCase()}`;
  const cleanedPrefix = rawPrefix
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/^[^a-zA-Z0-9]+/, '')
    .replace(/-+/g, '-')
    .replace(/-$/, '');
  const base = cleanedPrefix || 'colab';

  const endpointAlnum = instance.endpoint.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const suffix = endpointAlnum.slice(-4) || 'web';

  return `${base.slice(0, 58)}-${suffix}`;
}

function buildTargetRoute(preset: InstancePreset, sessionName: string): string {
  const templateId = preset.deployment?.templateId;
  const encodedSession = encodeURIComponent(sessionName);
  if (templateId === 'hf-gguf-llm') {
    return `/llm?presetId=${encodeURIComponent(preset.id)}&session=${encodedSession}`;
  }
  if (templateId === 'minimax-h3-image') {
    return `/studio?modality=image&session=${encodedSession}`;
  }
  if (templateId === 'qwen-image-edit-2511') {
    return `/studio?modality=character&session=${encodedSession}`;
  }
  return `/studio?modality=video&session=${encodedSession}`;
}

function getTemplateMeta(preset: InstancePreset) {
  const templateId = preset.deployment?.templateId;
  if (templateId === 'hf-gguf-llm') {
    return {
      label: 'LLM OpenAI API 网关',
      icon: Bot,
    };
  }
  if (templateId === 'minimax-h3-image') {
    return {
      label: '4K 生图工作台',
      icon: ImageIcon,
    };
  }
  if (templateId === 'qwen-image-edit-2511') {
    return {
      label: '换人/换装一致性',
      icon: Shirt,
    };
  }
  return {
    label: '视频创作工坊',
    icon: Clapperboard,
  };
}

export function AdoptInstanceModal({
  instance,
  onClose,
}: AdoptInstanceModalProps) {
  const router = useRouter();
  const { presets, afterInstanceMutation, openDeploymentGuide, notify } =
    useConsole();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const deploymentPresets = useMemo(
    () => presets.filter((p) => Boolean(p.deployment)),
    [presets],
  );

  const needsAdopt = instance?.sessionName === '?';

  const [selectedPresetId, setSelectedPresetId] = useState<string>('none');
  const [sessionName, setSessionName] = useState<string>('');
  const [nameDirty, setNameDirty] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (instance && !dialog.open) {
      const defaultPreset =
        instance.acceleratorType === 'gpu' ? (deploymentPresets[0] ?? null) : null;
      const defaultChoice =
        instance.sessionName === '?' ? (defaultPreset?.id ?? 'none') : (defaultPreset?.id ?? 'none');
      setSelectedPresetId(defaultChoice);
      setSessionName(buildDefaultSessionName(instance, defaultPreset));
      setNameDirty(false);
      setErrorMsg(null);
      dialog.showModal();
    } else if (!instance && dialog.open) {
      dialog.close();
    }
  }, [deploymentPresets, instance]);

  const selectedPreset = useMemo(
    () =>
      selectedPresetId === 'none'
        ? null
        : (deploymentPresets.find((p) => p.id === selectedPresetId) ?? null),
    [deploymentPresets, selectedPresetId],
  );

  const handleSelectPreset = (nextId: string) => {
    setSelectedPresetId(nextId);
    setErrorMsg(null);
    if (instance && needsAdopt && !nameDirty) {
      const nextPreset =
        nextId === 'none'
          ? null
          : (deploymentPresets.find((p) => p.id === nextId) ?? null);
      setSessionName(buildDefaultSessionName(instance, nextPreset));
    }
  };

  const handleOpenGuide = () => {
    if (!instance || !selectedPreset || needsAdopt) return;
    onClose();
    openDeploymentGuide({
      preset: selectedPreset,
      sessionName: instance.sessionName,
      gpuModel: instance.acceleratorModel ?? undefined,
      highMem: instance.highMem,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instance || submitting) return;

    if (!needsAdopt) {
      if (!selectedPreset) {
        setErrorMsg('请选择要安装配置的环境模板');
        return;
      }
      const route = buildTargetRoute(selectedPreset, instance.sessionName);
      onClose();
      router.push(route);
      return;
    }

    const validName = sessionNameSchema.safeParse(sessionName);
    if (!validName.success) {
      setErrorMsg(
        validName.error.issues[0]?.message ?? '会话名称不符合规范',
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const adopted = await apiRequest<ColabInstance>('/api/instances/adopt', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: instance.endpoint,
          sessionName: validName.data,
        }),
      });
      await afterInstanceMutation();
      onClose();

      if (selectedPreset) {
        notify({
          type: 'success',
          message: `已接管实例 '${adopted.sessionName}'，正在进入「${selectedPreset.name}」安装配置。`,
        });
        router.push(buildTargetRoute(selectedPreset, adopted.sessionName));
      } else {
        notify({
          type: 'success',
          message: `已接管网页端实例 '${adopted.sessionName}'，后续可在实例列表中随时点击「配置环境」。`,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '接管实例失败，请重试',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="adopt-instance-title"
      onCancel={(e) => {
        if (submitting) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (!submitting) onClose();
      }}
      className="m-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {instance && (
        <form onSubmit={handleSubmit} className="flex max-h-[85vh] flex-col">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link2 className="h-4.5 w-4.5 shrink-0 text-slate-800" />
                <h2
                  id="adopt-instance-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {needsAdopt ? '接管网页端实例并配置环境' : '选择要安装配置的环境'}
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {needsAdopt
                  ? '将该 Colab 网页端已创建的运行时登记为本地命名会话，随后可直接一键安装模型与拉起隧道。'
                  : '在当前运行实例上选择目标环境，跳转至对应工作台执行一键安装或查看部署脚本。'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              aria-label="关闭弹窗"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
            {/* Target instance summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-slate-900">
                  {needsAdopt ? '网页端未命名实例' : instance.sessionName}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  端点: {instance.endpoint}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                  {formatHardwareLabel(instance)}
                </span>
                {instance.highMem && (
                  <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                    High-RAM
                  </span>
                )}
              </div>
            </div>

            {/* Session name input (adopt mode only) */}
            {needsAdopt && (
              <div className="space-y-1.5">
                <label
                  htmlFor="adopt-session-name"
                  className="block font-medium text-slate-700"
                >
                  本地会话名称
                </label>
                <input
                  id="adopt-session-name"
                  type="text"
                  value={sessionName}
                  onChange={(e) => {
                    setNameDirty(true);
                    setSessionName(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="例如 gemma4-write-d0h6"
                  disabled={submitting}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-50"
                />
                <p className="text-[11px] text-slate-500">
                  仅允许字母、数字、下划线和连字符，须以字母或数字开头。接管过程不会保存任何 OAuth Token 到本面板。
                </p>
              </div>
            )}

            {/* Deployment preset selector */}
            <div className="space-y-2">
              <span className="block font-medium text-slate-700">
                {needsAdopt ? '接管后要安装的环境（可选）' : '选择目标环境模板'}
              </span>

              {instance.acceleratorType !== 'gpu' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  当前实例为 CPU/TPU 运行时；内置一键部署工作台仅支持 GPU 实例，接管后仍可进行常规会话管理。
                </div>
              )}

              <div className="space-y-2">
                {needsAdopt && (
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                      selectedPresetId === 'none'
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="adopt-preset"
                      value="none"
                      checked={selectedPresetId === 'none'}
                      onChange={() => handleSelectPreset('none')}
                      className="mt-0.5 h-3.5 w-3.5"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">
                        仅接管到本地列表，稍后再配置
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        只完成命名登记并同步运行时状态，留在实例管理页面。
                      </div>
                    </div>
                  </label>
                )}

                {deploymentPresets.map((preset) => {
                  const meta = getTemplateMeta(preset);
                  const Icon = meta.icon;
                  const checked = selectedPresetId === preset.id;
                  return (
                    <label
                      key={preset.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                        checked
                          ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="adopt-preset"
                        value={preset.id}
                        checked={checked}
                        onChange={() => handleSelectPreset(preset.id)}
                        className="mt-0.5 h-3.5 w-3.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-slate-700" />
                          <span className="font-semibold text-slate-900">
                            {preset.name}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {meta.label}
                          </span>
                        </div>
                        {preset.description && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                            {preset.description}
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-press rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              取消
            </button>

            {!needsAdopt && selectedPreset && (
              <button
                type="button"
                onClick={handleOpenGuide}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>查看部署脚本 / 指南</span>
              </button>
            )}

            <button
              type="submit"
              disabled={submitting || (!needsAdopt && !selectedPreset)}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>正在接管…</span>
                </>
              ) : needsAdopt ? (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  <span>{selectedPreset ? '接管并进入安装配置' : '仅接管实例'}</span>
                </>
              ) : (
                <>
                  <span>进入工作台安装环境</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
