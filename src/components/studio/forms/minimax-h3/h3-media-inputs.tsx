'use client';

import { Crop, Film, Trash2, Users } from 'lucide-react';
import {
  MediaSlotCard,
  MediaUploadDropzone,
} from '@/components/studio/forms/media-slot-card';
import type { MiniMaxH3FormDraft } from '@/components/studio/forms/minimax-h3-form';
import type { PublicStudioAsset } from '@/lib/schemas/studio';

interface H3MediaInputsProps {
  draft: MiniMaxH3FormDraft;
  onChange: (next: MiniMaxH3FormDraft) => void;
  uploadingSlot: string | null;
  availableLoras: string[];
  onFileInput: (file: File | undefined, slot: 'ref' | 'first' | 'last') => void;
  onVideoFileInput: (file: File | undefined) => void;
  onOpenLocalCropper: (
    file: File | undefined,
    targetSlot: 'ref' | 'first' | 'last',
  ) => void;
  onOpenAssetCropper: (asset: PublicStudioAsset) => void;
  onInsertPictureTag: (indexOneBased: number) => void;
  onInsertVideoTag: (indexOneBased: number) => void;
}

export function H3MediaInputs({
  draft,
  onChange,
  uploadingSlot,
  availableLoras,
  onFileInput,
  onVideoFileInput,
  onOpenLocalCropper,
  onOpenAssetCropper,
  onInsertPictureTag,
  onInsertVideoTag,
}: H3MediaInputsProps) {
  const hasCharacterSwapLora = availableLoras.some((name) =>
    /character_swap.*\.safetensors$/i.test(name),
  );

  if (draft.mode === 'ref2va') {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">
            参考图 ({draft.refAssets.length}/3)
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
            <Crop className="h-3 w-3" />
            <span>从设定图裁切导入</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                onOpenLocalCropper(e.target.files?.[0], 'ref');
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {draft.refAssets.map((asset, index) => (
            <MediaSlotCard
              key={asset.id}
              asset={asset}
              footerLeft={
                <button
                  type="button"
                  onClick={() => onInsertPictureTag(index + 1)}
                  title="点击插入到提示词"
                  className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800 hover:bg-slate-200"
                >
                  &lt;Picture {index + 1}&gt;
                </button>
              }
              onCrop={() => onOpenAssetCropper(asset)}
              onRemove={() =>
                onChange({
                  ...draft,
                  refAssets: draft.refAssets.filter(
                    (item) => item.id !== asset.id,
                  ),
                })
              }
            />
          ))}

          {draft.refAssets.length < 3 && (
            <MediaUploadDropzone
              uploading={uploadingSlot === 'ref'}
              label="上传参考图"
              onFilesSelected={(files) => onFileInput(files?.[0], 'ref')}
            />
          )}
        </div>
        <p className="text-[11px] text-slate-500">
          提示：在 Prompt 中使用{' '}
          <code className="font-mono">&lt;Picture 1&gt;</code>、
          <code className="font-mono">&lt;Picture 2&gt;</code>{' '}
          指代对应参考图；点击标签可直接插入。
        </p>

        {/* Reference Videos (<Video 1..3>) */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              参考视频 ({draft.refVideoAssets.length}/3 · 复用动作/运镜/场景替换)
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.keepRefVideoAudio}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    keepRefVideoAudio: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              <span>保留参考视频原音轨</span>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {draft.refVideoAssets.map((asset, index) => (
              <div
                key={asset.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
              >
                <video
                  src={asset.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-24 w-full bg-slate-950 object-cover"
                />
                <div className="flex items-center justify-between gap-1 bg-white px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => onInsertVideoTag(index + 1)}
                    title="点击插入到提示词"
                    className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100"
                  >
                    &lt;Video {index + 1}&gt;
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...draft,
                        refVideoAssets: draft.refVideoAssets.filter(
                          (item) => item.id !== asset.id,
                        ),
                      })
                    }
                    title="移除参考视频"
                    className="rounded p-0.5 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}

            {draft.refVideoAssets.length < 3 && (
              <MediaUploadDropzone
                uploading={uploadingSlot === 'ref-video'}
                label="上传参考视频"
                sublabel="MP4/MOV/WebM · 2–15s"
                accept="video/mp4,video/quicktime,video/webm"
                icon={<Film className="h-4 w-4 text-slate-600" />}
                onFilesSelected={(files) => onVideoFileInput(files?.[0])}
              />
            )}
          </div>

          <p className="text-[11px] text-slate-500">
            建议使用 2–15 秒（≥5 帧）参考视频，在 Prompt 中配合{' '}
            <code className="font-mono">&lt;Video 1&gt;</code>（动作/运镜）与{' '}
            <code className="font-mono">&lt;Picture 1&gt;</code>
            （新角色/新场景）实现基于视频参考的换人与重制。
          </p>
        </div>

        {/* Community Video Character-Swap LoRA & Quick Prompts */}
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={draft.enableCharacterSwapLora}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    enableCharacterSwapLora: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              <Users className="h-3.5 w-3.5 text-slate-700" />
              <span>启用视频换人 LoRA (h3_character_swap_v1.5)</span>
            </label>

            {availableLoras.length > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  hasCharacterSwapLora
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {hasCharacterSwapLora
                  ? '远端 LoRA 已就绪'
                  : '需在一键准备中开启 Swap LoRA'}
              </span>
            )}
          </div>

          {draft.enableCharacterSwapLora && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="minimax-swap-lora-strength"
                className="text-[11px] text-slate-600"
              >
                LoRA 权重强度:
              </label>
              <input
                id="minimax-swap-lora-strength"
                type="number"
                step="any"
                min={0}
                max={2}
                value={draft.characterSwapLoraStrength}
                onChange={(e) => {
                  const parsed = Number.parseFloat(e.target.value);
                  onChange({
                    ...draft,
                    characterSwapLoraStrength: Number.isFinite(parsed)
                      ? Math.min(2, Math.max(0, parsed))
                      : 1.0,
                  });
                }}
                className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...draft,
                  enableCharacterSwapLora: true,
                  prompt:
                    'Replace the main character in <Video 1> with the character from <Picture 1>. Preserve the exact body motion, timing, camera movement, and lighting of <Video 1>, keeping <Picture 1> identity and outfit consistent.',
                })
              }
              className="btn-press rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              动作复用 + 换角色
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...draft,
                  enableCharacterSwapLora: true,
                  prompt:
                    'Follow the human pose, motion trajectory, and camera movement from <Video 1>, starring the character from <Picture 1> inside the new environment shown in <Picture 2>. Match natural lighting and shadows.',
                })
              }
              className="btn-press rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              动作复用 + 换角色与场景
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (draft.mode === 'fl2va') {
    return (
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            {
              key: 'first' as const,
              label: '首帧（必填）',
              asset: draft.firstFrameAsset,
              clear: () => onChange({ ...draft, firstFrameAsset: null }),
            },
            {
              key: 'last' as const,
              label: '尾帧（可选）',
              asset: draft.lastFrameAsset,
              clear: () => onChange({ ...draft, lastFrameAsset: null }),
            },
          ] as const
        ).map((slot) => (
          <div key={slot.key} className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-800">
              {slot.label}
            </span>
            {slot.asset ? (
              <MediaSlotCard
                asset={slot.asset}
                footerLeft={
                  <span className="truncate text-[11px] text-slate-600">
                    {slot.asset.filename}
                  </span>
                }
                onRemove={slot.clear}
              />
            ) : (
              <MediaUploadDropzone
                heightClassName="h-28"
                uploading={uploadingSlot === slot.key}
                label={`点击上传${slot.key === 'first' ? '首帧' : '尾帧'}`}
                onFilesSelected={(files) => onFileInput(files?.[0], slot.key)}
              />
            )}
          </div>
        ))}
      </div>
    );
  }

  return null;
}
