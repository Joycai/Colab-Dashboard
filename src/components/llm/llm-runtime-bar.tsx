'use client';

import { Bot, HardDrive, Plus, RefreshCw } from 'lucide-react';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { InstancePreset } from '@/lib/schemas/preset';
import type { ComputeUsageResult } from '@/lib/schemas/usage';

interface LlmRuntimeBarProps {
  gpuInstances: ColabInstance[];
  selectedSession: string;
  onSelectSession: (session: string) => void;
  canInteract: boolean;
  onOpenLaunch: () => void;
  driveMounted: boolean;
  onOpenDriveModal: () => void;
  llmPresets: InstancePreset[];
  selectedPresetId: string;
  onApplyPreset: (presetId: string) => void;
  usage: ComputeUsageResult | null;
  loadingSnapshot: boolean;
  onRefreshSnapshot: () => void;
}

export function LlmRuntimeBar({
  gpuInstances,
  selectedSession,
  onSelectSession,
  canInteract,
  onOpenLaunch,
  driveMounted,
  onOpenDriveModal,
  llmPresets,
  selectedPresetId,
  onApplyPreset,
  usage,
  loadingSnapshot,
  onRefreshSnapshot,
}: LlmRuntimeBarProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4.5 w-4.5 text-slate-800" />
            <span className="text-xs font-semibold text-slate-800">
              目标 GPU 实例
            </span>
          </div>

          {gpuInstances.length > 0 ? (
            <select
              aria-label="选择目标 Colab GPU 实例"
              value={selectedSession}
              onChange={(e) => onSelectSession(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
            >
              {gpuInstances.map((inst) => (
                <option key={inst.sessionName} value={inst.sessionName}>
                  {inst.sessionName} · {inst.acceleratorModel ?? 'GPU'}
                  {inst.highMem ? ' (High-RAM)' : ''}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
              暂无运行中的 GPU 实例
            </span>
          )}

          <button
            type="button"
            disabled={!canInteract}
            onClick={onOpenLaunch}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建 GPU 实例</span>
          </button>

          {selectedSession && (
            <button
              type="button"
              disabled={!canInteract}
              onClick={onOpenDriveModal}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                driveMounted
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>
                {driveMounted ? 'Drive 已挂载（防重复下载）' : '挂载 Google Drive'}
              </span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {llmPresets.length > 0 && (
            <select
              aria-label="快速套用 LLM 模板预设"
              value={selectedPresetId}
              onChange={(e) => onApplyPreset(e.target.value)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            >
              {llmPresets.map((p) => (
                <option key={p.id} value={p.id}>
                  模板：{p.name}
                </option>
              ))}
            </select>
          )}

          {usage?.remainingUnits !== null && usage?.remainingUnits !== undefined && (
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
              剩余 {usage.remainingUnits.toFixed(1)} CU
              {usage.burnRatePerHour ? ` · ${usage.burnRatePerHour.toFixed(2)}/hr` : ''}
            </span>
          )}

          {selectedSession && (
            <button
              type="button"
              disabled={loadingSnapshot}
              onClick={onRefreshSnapshot}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingSnapshot ? 'animate-spin' : ''}`}
              />
              <span>刷新状态</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
