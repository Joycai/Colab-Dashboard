'use client';

import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type { CharacterStudioFormDraft } from '@/components/studio/forms/character-studio-form';
import { QWEN_EDIT_2511_COMMUNITY_LORAS } from '@/lib/studio/models/qwen-image-edit-2511';

interface CharacterLoraSectionProps {
  draft: CharacterStudioFormDraft;
  onChange: (next: CharacterStudioFormDraft) => void;
  compatibleRemoteLoras: string[];
  customLoraInput: string;
  onChangeCustomLoraInput: (value: string) => void;
  onToggleBuiltinQwenLora: (filename: string, defaultStrength: number) => void;
  onUpdateLoraStrength: (filename: string, strength: number) => void;
  onAddCustomLora: () => void;
}

export function CharacterLoraSection({
  draft,
  onChange,
  compatibleRemoteLoras,
  customLoraInput,
  onChangeCustomLoraInput,
  onToggleBuiltinQwenLora,
  onUpdateLoraStrength,
  onAddCustomLora,
}: CharacterLoraSectionProps) {
  const customLoras =
    draft.engine === 'qwen-image-edit-2511'
      ? draft.qwenLoras.filter(
          (l) =>
            !QWEN_EDIT_2511_COMMUNITY_LORAS.some((c) => c.filename === l.name),
        )
      : draft.minimaxLoras;

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-800">
          社区 LoRA 适配器挂载
        </span>
        <span className="text-[10px] text-slate-500">
          {draft.engine === 'qwen-image-edit-2511'
            ? '自动按任务勾选推荐 LoRA'
            : '仅支持图像兼容 LoRA'}
        </span>
      </div>

      {draft.engine === 'qwen-image-edit-2511' ? (
        <div className="space-y-2">
          {QWEN_EDIT_2511_COMMUNITY_LORAS.map((item) => {
            const state = draft.qwenLoras.find((l) => l.name === item.filename);
            const enabled = Boolean(state?.enabled);
            const strength = state?.strength ?? item.defaultStrength;
            return (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() =>
                        onToggleBuiltinQwenLora(
                          item.filename,
                          item.defaultStrength,
                        )
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>{item.label}</span>
                  </label>
                  {enabled && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-slate-500">强度</span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        max={2}
                        value={strength}
                        onChange={(e) => {
                          const parsed = Number.parseFloat(e.target.value);
                          onUpdateLoraStrength(
                            item.filename,
                            Number.isFinite(parsed)
                              ? Math.min(2, Math.max(0, parsed))
                              : 1.0,
                          );
                        }}
                        className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono text-[10px]"
                      />
                    </div>
                  )}
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>
            MiniMax-H3-Image 主要依赖原生{' '}
            <code className="font-mono">&lt;Picture N&gt;</code>{' '}
            多图注意力。请勿挂载视频版{' '}
            <code className="font-mono">h3_character_swap_v1.5</code>{' '}
            LoRA（仅用于 H3 视频模型）。
          </span>
        </div>
      )}

      {customLoras.map((lora) => (
        <div
          key={lora.name}
          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
        >
          <span className="truncate font-mono text-slate-700">{lora.name}</span>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              step="any"
              min={0}
              max={2}
              value={lora.strength}
              onChange={(e) => {
                const parsed = Number.parseFloat(e.target.value);
                onUpdateLoraStrength(
                  lora.name,
                  Number.isFinite(parsed)
                    ? Math.min(2, Math.max(0, parsed))
                    : 1.0,
                );
              }}
              className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono text-[10px]"
            />
            <button
              type="button"
              onClick={() =>
                draft.engine === 'qwen-image-edit-2511'
                  ? onChange({
                      ...draft,
                      qwenLoras: draft.qwenLoras.filter(
                        (item) => item.name !== lora.name,
                      ),
                    })
                  : onChange({
                      ...draft,
                      minimaxLoras: draft.minimaxLoras.filter(
                        (item) => item.name !== lora.name,
                      ),
                    })
              }
              className="text-rose-500 hover:text-rose-700"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      ))}

      <div className="flex items-center gap-1.5 pt-1">
        <input
          type="text"
          list="studio-remote-loras"
          value={customLoraInput}
          onChange={(e) => onChangeCustomLoraInput(e.target.value)}
          placeholder="可选：输入或选择远端自定义图像 LoRA (.safetensors)"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
        />
        <datalist id="studio-remote-loras">
          {compatibleRemoteLoras.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={onAddCustomLora}
          className="btn-press inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
        >
          <Plus className="h-3 w-3" />
          <span>挂载 LoRA</span>
        </button>
      </div>
    </div>
  );
}
