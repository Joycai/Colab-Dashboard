'use client';

import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { GpuModel } from '@/lib/schemas/common';

export interface GpuTierProfileItem {
  gpuModel: GpuModel;
  vramLabel: string;
  badge: string;
  tier: string;
  supportsHighMem: boolean;
  warning?: string | null;
}

interface GpuTierSelectorProps<T extends GpuTierProfileItem> {
  title: string;
  profiles: readonly T[];
  selectedGpu: GpuModel;
  activeProfile: T;
  highMem: boolean;
  highMemSupportedHint: string;
  highMemUnsupportedHint: string;
  isWarnTier?: (profile: T) => boolean;
  isRecommendedTier?: (profile: T) => boolean;
  renderProfileMeta: (profile: T) => string;
  warningTitle?: string;
  warningTone?: 'rose' | 'amber';
  onSelectGpu: (gpu: GpuModel) => void;
  onToggleHighMem: (checked: boolean) => void;
  children?: ReactNode;
}

export function GpuTierSelector<T extends GpuTierProfileItem>({
  title,
  profiles,
  selectedGpu,
  activeProfile,
  highMem,
  highMemSupportedHint,
  highMemUnsupportedHint,
  isWarnTier,
  isRecommendedTier,
  renderProfileMeta,
  warningTitle,
  warningTone = 'amber',
  onSelectGpu,
  onToggleHighMem,
  children,
}: GpuTierSelectorProps<T>) {
  const warnBannerClass =
    warningTone === 'rose'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : 'border-amber-200 bg-amber-50 text-amber-900';
  const warnIconClass =
    warningTone === 'rose' ? 'text-rose-600' : 'text-amber-600';

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <label className="inline-flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={activeProfile.supportsHighMem ? highMem : false}
            disabled={!activeProfile.supportsHighMem}
            onChange={(e) => onToggleHighMem(e.target.checked)}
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
              ? highMemSupportedHint
              : highMemUnsupportedHint}
            ）
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {profiles.map((profile) => {
          const isSelected = profile.gpuModel === selectedGpu;
          const isWarn = isWarnTier?.(profile) ?? false;
          const isRec = !isWarn && (isRecommendedTier?.(profile) ?? false);
          return (
            <button
              key={profile.gpuModel}
              type="button"
              onClick={() => onSelectGpu(profile.gpuModel)}
              className={`btn-press flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                isSelected
                  ? isWarn
                    ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-500'
                    : 'border-slate-900 bg-slate-900 text-white shadow-sm'
                  : isWarn
                    ? 'border-amber-200 bg-amber-50/40 text-slate-700 hover:border-amber-300'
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
                  isSelected && !isWarn ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {renderProfileMeta(profile)}
              </p>
            </button>
          );
        })}
      </div>

      {activeProfile.warning && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 ${warnBannerClass}`}
        >
          <AlertTriangle
            className={`mt-0.5 h-4 w-4 shrink-0 ${warnIconClass}`}
          />
          {warningTitle ? (
            <div className="space-y-0.5">
              <p className="font-semibold">{warningTitle}</p>
              <p className="leading-relaxed">{activeProfile.warning}</p>
            </div>
          ) : (
            <p className="leading-relaxed">{activeProfile.warning}</p>
          )}
        </div>
      )}

      {children}
    </section>
  );
}
