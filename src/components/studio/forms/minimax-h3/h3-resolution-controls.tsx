'use client';

import { AlertTriangle } from 'lucide-react';
import type { MiniMaxH3FormDraft } from '@/components/studio/forms/minimax-h3-form';
import type { MiniMaxH3TurboMode } from '@/lib/schemas/deployment';
import {
  MINIMAX_H3_ASPECT_PRESETS,
  MINIMAX_H3_DURATION_PRESETS,
  type MiniMaxH3LoraResolutionHint,
  isFarFromPixelBudget,
} from '@/lib/studio/models/minimax-h3';

function formatAspectRatio(width: number, height: number): string {
  let a = Math.abs(Math.round(width));
  let b = Math.abs(Math.round(height));
  if (a === 0 || b === 0) return '—';
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return `${Math.round(width) / a}:${Math.round(height) / a}`;
}

interface H3ResolutionControlsProps {
  draft: MiniMaxH3FormDraft;
  onChange: (next: MiniMaxH3FormDraft) => void;
  showCustom: boolean;
  onOpenCustom: () => void;
  onCloseCustom: () => void;
  widthText: string;
  heightText: string;
  onChangeWidthText: (value: string) => void;
  onChangeHeightText: (value: string) => void;
  onCommitCustomDimensions: () => void;
  previewWidth: number;
  previewHeight: number;
  loraHint: MiniMaxH3LoraResolutionHint | null;
}

export function H3ResolutionControls({
  draft,
  onChange,
  showCustom,
  onOpenCustom,
  onCloseCustom,
  widthText,
  heightText,
  onChangeWidthText,
  onChangeHeightText,
  onCommitCustomDimensions,
  previewWidth,
  previewHeight,
  loraHint,
}: H3ResolutionControlsProps) {
  return (
    <>
      <div className="space-y-2">
        <span className="text-xs font-semibold text-slate-800">
          画幅与分辨率（预设 / 自定义，自动对齐 32 倍数）
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {MINIMAX_H3_ASPECT_PRESETS.map((preset) => {
            const active =
              !showCustom &&
              draft.width === preset.width &&
              draft.height === preset.height;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onCloseCustom();
                  onChange({
                    ...draft,
                    width: preset.width,
                    height: preset.height,
                  });
                }}
                className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-[11px] font-semibold">{preset.label}</div>
                <div
                  className={`mt-0.5 text-[10px] ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {preset.note}
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenCustom}
            className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
              showCustom
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <div className="text-[11px] font-semibold">自定义尺寸</div>
            <div
              className={`mt-0.5 text-[10px] ${
                showCustom ? 'text-slate-300' : 'text-slate-500'
              }`}
            >
              256–1920，自动对齐 32 倍数
            </div>
          </button>
        </div>

        {showCustom && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="studio-minimax-width"
                  className="text-[11px] font-medium text-slate-700"
                >
                  宽度（px）
                </label>
                <input
                  id="studio-minimax-width"
                  type="number"
                  min={256}
                  max={1920}
                  step={1}
                  value={widthText}
                  onChange={(e) => onChangeWidthText(e.target.value)}
                  onBlur={onCommitCustomDimensions}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onCommitCustomDimensions();
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="studio-minimax-height"
                  className="text-[11px] font-medium text-slate-700"
                >
                  高度（px）
                </label>
                <input
                  id="studio-minimax-height"
                  type="number"
                  min={256}
                  max={1920}
                  step={1}
                  value={heightText}
                  onChange={(e) => onChangeHeightText(e.target.value)}
                  onBlur={onCommitCustomDimensions}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onCommitCustomDimensions();
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="text-[11px] text-slate-600">
              {previewWidth}×{previewHeight} ·{' '}
              {formatAspectRatio(previewWidth, previewHeight)} ·{' '}
              {((previewWidth * previewHeight) / 1_000_000).toFixed(2)} MP
            </div>
          </div>
        )}

        {loraHint && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="text-[11px] font-semibold text-slate-800">
              Turbo LoRA 推荐：{loraHint.loraLabel}
            </div>
            {loraHint.presets.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5">
                {loraHint.presets.map((preset) => {
                  const active =
                    !showCustom &&
                    draft.width === preset.width &&
                    draft.height === preset.height;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onCloseCustom();
                        onChange({
                          ...draft,
                          width: preset.width,
                          height: preset.height,
                        });
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold">
                          {preset.label}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-medium ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          LoRA 推荐
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {preset.note}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="text-[10px] text-slate-500">{loraHint.note}</div>
            {loraHint.pixelBudget !== null &&
              loraHint.trainedResolution !== null &&
              isFarFromPixelBudget(
                draft.width,
                draft.height,
                loraHint.pixelBudget,
              ) && (
                <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    当前 {draft.width}×{draft.height}（
                    {((draft.width * draft.height) / 1_000_000).toFixed(2)} MP）偏离{' '}
                    {loraHint.trainedResolution} 训练像素预算（约{' '}
                    {(loraHint.pixelBudget / 1_000_000).toFixed(2)} MP），可能影响画质
                  </span>
                </div>
              )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label
            htmlFor="studio-minimax-length"
            className="text-xs font-semibold text-slate-800"
          >
            视频时长 (17k+5 帧)
          </label>
          <select
            id="studio-minimax-length"
            value={draft.length}
            onChange={(e) =>
              onChange({
                ...draft,
                length: Number.parseInt(e.target.value, 10),
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            {MINIMAX_H3_DURATION_PRESETS.map((item) => (
              <option key={item.length} value={item.length}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="studio-minimax-turbo"
            className="text-xs font-semibold text-slate-800"
          >
            采样加速档位
          </label>
          <select
            id="studio-minimax-turbo"
            value={draft.turboMode}
            onChange={(e) =>
              onChange({
                ...draft,
                turboMode: e.target.value as MiniMaxH3TurboMode,
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="turbo-4step">4-Step Turbo（极速推荐）</option>
            <option value="turbo-8step">8-Step Turbo（FL2VA 均衡）</option>
            <option value="base-30step">30-Step Base（原版质量）</option>
          </select>
        </div>
      </div>
    </>
  );
}
