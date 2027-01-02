'use client';

import { AdvancedParamsDisclosure } from '@/components/studio/forms/advanced-params-disclosure';
import type { CharacterStudioFormDraft } from '@/components/studio/forms/character-studio-form';

interface CharacterAdvancedSectionProps {
  draft: CharacterStudioFormDraft;
  onChange: (next: CharacterStudioFormDraft) => void;
  open: boolean;
  onToggle: () => void;
}

export function CharacterAdvancedSection({
  draft,
  onChange,
  open,
  onToggle,
}: CharacterAdvancedSectionProps) {
  return (
    <AdvancedParamsDisclosure
      label="高级参数（步数 / CFG / Shift / Seed）"
      open={open}
      onToggle={onToggle}
    >
      <div className="space-y-1">
        <label className="font-medium text-slate-700">采样步数</label>
        <input
          type="number"
          min={1}
          max={draft.engine === 'minimax-h3-image' ? 30 : 50}
          value={draft.steps}
          onChange={(e) =>
            onChange({
              ...draft,
              steps: Math.min(
                draft.engine === 'minimax-h3-image' ? 30 : 50,
                Math.max(1, Number.parseInt(e.target.value, 10) || 4),
              ),
            })
          }
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        />
      </div>

      {draft.engine === 'qwen-image-edit-2511' && (
        <div className="space-y-1">
          <label className="font-medium text-slate-700">
            CFG 引导（Lightning 用 1.0）
          </label>
          <input
            type="number"
            step="any"
            min={1}
            max={10}
            value={draft.cfg}
            onChange={(e) =>
              onChange({
                ...draft,
                cfg: Math.min(
                  10,
                  Math.max(1, Number.parseFloat(e.target.value) || 1),
                ),
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
        </div>
      )}

      <div className="space-y-1">
        <label className="font-medium text-slate-700">AuraFlow Shift</label>
        <input
          type="number"
          step="any"
          min={1}
          max={draft.engine === 'qwen-image-edit-2511' ? 10 : 15}
          value={draft.shift}
          onChange={(e) =>
            onChange({
              ...draft,
              shift: Math.min(
                draft.engine === 'qwen-image-edit-2511' ? 10 : 15,
                Math.max(1, Number.parseFloat(e.target.value) || 3.1),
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
    </AdvancedParamsDisclosure>
  );
}
