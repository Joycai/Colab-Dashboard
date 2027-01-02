'use client';

import { AdvancedParamsDisclosure } from '@/components/studio/forms/advanced-params-disclosure';
import type { MiniMaxH3FormDraft } from '@/components/studio/forms/minimax-h3-form';
import type { MiniMaxH3AttentionMode } from '@/lib/schemas/deployment';

interface H3AdvancedSectionProps {
  draft: MiniMaxH3FormDraft;
  onChange: (next: MiniMaxH3FormDraft) => void;
  open: boolean;
  onToggle: () => void;
}

export function H3AdvancedSection({
  draft,
  onChange,
  open,
  onToggle,
}: H3AdvancedSectionProps) {
  return (
    <AdvancedParamsDisclosure
      label="高级参数（Seed / Attention / Ref 尺寸）"
      open={open}
      onToggle={onToggle}
    >
      <div className="space-y-1">
        <label className="font-medium text-slate-700">
          随机种子（留空随机）
        </label>
        <input
          type="number"
          min={0}
          max={2147483647}
          value={draft.seedText}
          onChange={(e) => onChange({ ...draft, seedText: e.target.value })}
          placeholder="自动随机"
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="space-y-1">
        <label className="font-medium text-slate-700">Attention 引擎</label>
        <select
          value={draft.attentionMode}
          onChange={(e) =>
            onChange({
              ...draft,
              attentionMode: e.target.value as MiniMaxH3AttentionMode,
            })
          }
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="sdpa-flash">PyTorch SDPA（稳定优先）</option>
          <option value="scoped-sage">
            Scoped SageAttention（不兼容自动降级 SDPA）
          </option>
        </select>
      </div>

      {draft.mode === 'ref2va' && (
        <div className="space-y-1">
          <label className="font-medium text-slate-700">参考图缩放</label>
          <select
            value={draft.refImageSize}
            onChange={(e) =>
              onChange({
                ...draft,
                refImageSize: e.target.value as 'match' | 'max',
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="match">match（按长短边自动匹配）</option>
            <option value="max">max（保留更高细节）</option>
          </select>
        </div>
      )}

      {draft.turboMode === 'base-30step' && (
        <div className="space-y-1">
          <label className="font-medium text-slate-700">CFG 强度</label>
          <input
            type="number"
            step="any"
            min={1}
            max={12}
            value={draft.cfg}
            onChange={(e) =>
              onChange({
                ...draft,
                cfg: Number.parseFloat(e.target.value) || 4.5,
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
      )}
    </AdvancedParamsDisclosure>
  );
}
