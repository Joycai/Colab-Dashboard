'use client';

import { AdvancedParamsDisclosure } from '@/components/studio/forms/advanced-params-disclosure';
import type { MiniMaxH3ImageFormDraft } from '@/components/studio/forms/minimax-h3-image-form';
import type { MiniMaxH3AttentionMode } from '@/lib/schemas/deployment';

interface H3ImageAdvancedSectionProps {
  draft: MiniMaxH3ImageFormDraft;
  onChange: (next: MiniMaxH3ImageFormDraft) => void;
  open: boolean;
  onToggle: () => void;
}

export function H3ImageAdvancedSection({
  draft,
  onChange,
  open,
  onToggle,
}: H3ImageAdvancedSectionProps) {
  return (
    <AdvancedParamsDisclosure
      label="高级参数（采样步数 / Sigma Shift / Seed / Attention）"
      open={open}
      onToggle={onToggle}
    >
      <div className="space-y-1">
        <label className="font-medium text-slate-700">
          采样步数（默认 6 步 CFG-1）
        </label>
        <input
          type="number"
          min={1}
          max={30}
          value={draft.steps}
          onChange={(e) =>
            onChange({
              ...draft,
              steps: Math.min(
                30,
                Math.max(1, Number.parseInt(e.target.value, 10) || 6),
              ),
            })
          }
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="space-y-1">
        <label className="font-medium text-slate-700">
          AuraFlow Shift（默认 6.0）
        </label>
        <input
          type="number"
          step="any"
          min={1}
          max={15}
          value={draft.shift}
          onChange={(e) =>
            onChange({
              ...draft,
              shift: Math.min(
                15,
                Math.max(1, Number.parseFloat(e.target.value) || 6),
              ),
            })
          }
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
      </div>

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
    </AdvancedParamsDisclosure>
  );
}
