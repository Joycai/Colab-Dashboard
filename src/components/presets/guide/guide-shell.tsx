'use client';

import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';
import { ExternalLink, Play, Save, X } from 'lucide-react';
import { useConsoleActions } from '@/components/console-provider';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { GpuModel } from '@/lib/schemas/common';
import type { DeploymentConfig } from '@/lib/schemas/deployment';
import type { InstancePreset } from '@/lib/schemas/preset';

export interface GuideCommunityRef {
  name: string;
  url: string;
  role: string;
}

export function useGuideSavePreset(options: {
  presetId: string;
  onSavingChange?: (saving: boolean) => void;
}) {
  const { presetId, onSavingChange } = options;
  const { refreshPresets, notify } = useConsoleActions();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updateSaving = useCallback(
    (next: boolean) => {
      setSaving(next);
      onSavingChange?.(next);
    },
    [onSavingChange],
  );

  const savePreset = useCallback(
    async (
      payload: {
        acceleratorModel: GpuModel;
        highMem: boolean;
        deployment: DeploymentConfig;
      },
      formatSuccess: (updated: InstancePreset) => string,
    ) => {
      if (saving) return;
      updateSaving(true);
      setErrorMsg(null);
      try {
        const updated = await apiRequest<InstancePreset>(
          `/api/presets/${encodeURIComponent(presetId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              acceleratorType: 'gpu',
              acceleratorModel: payload.acceleratorModel,
              highMem: payload.highMem,
              deployment: payload.deployment,
            }),
          },
        );
        await refreshPresets();
        notify({
          type: 'success',
          message: formatSuccess(updated),
        });
      } catch (err) {
        setErrorMsg(
          err instanceof ApiClientError ? err.message : '保存部署模板配置失败',
        );
      } finally {
        updateSaving(false);
      }
    },
    [notify, presetId, refreshPresets, saving, updateSaving],
  );

  return { saving, errorMsg, setErrorMsg, savePreset };
}

interface GuideShellProps {
  icon: ReactNode;
  title: string;
  badge: string;
  sessionName?: string;
  subtitle: ReactNode;
  closeLabel: string;
  saving: boolean;
  errorMsg: string | null;
  onClose: () => void;
  refsTitle: string;
  communityRefs: readonly GuideCommunityRef[];
  saveDisabled: boolean;
  onSave: () => void;
  extraFooterActions?: ReactNode;
  selectedGpu: GpuModel;
  launchDisabled: boolean;
  launchTitle?: string;
  onLaunch: () => void;
  children: ReactNode;
}

export function GuideShell({
  icon,
  title,
  badge,
  sessionName,
  subtitle,
  closeLabel,
  saving,
  errorMsg,
  onClose,
  refsTitle,
  communityRefs,
  saveDisabled,
  onSave,
  extraFooterActions,
  selectedGpu,
  launchDisabled,
  launchTitle,
  onLaunch,
  children,
}: GuideShellProps) {
  return (
    <div className="flex max-h-[86vh] flex-col">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {icon}
            <h2
              id="deployment-guide-title"
              className="text-base font-semibold text-slate-900"
            >
              {title}
            </h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
              {badge}
            </span>
            {sessionName && (
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
                已绑定会话: {sessionName}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={closeLabel}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs">
        {children}

        {/* Community References */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <p className="text-[11px] font-semibold text-slate-700">
            {refsTitle}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {communityRefs.map((ref) => (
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
          onClick={onClose}
          disabled={saving}
          className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          关闭
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {extraFooterActions}

          <button
            type="button"
            onClick={onSave}
            disabled={saveDisabled}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? '保存中…' : '保存配置到模板'}</span>
          </button>

          {!sessionName && (
            <button
              type="button"
              onClick={onLaunch}
              disabled={launchDisabled}
              title={launchTitle}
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
