'use client';

import { Crop, ImagePlus, Plus, Trash2 } from 'lucide-react';
import type { CharacterStudioFormDraft } from '@/components/studio/forms/character-studio-form';
import {
  MediaSlotCard,
  MediaUploadDropzone,
} from '@/components/studio/forms/media-slot-card';
import type { PublicStudioAsset } from '@/lib/schemas/studio';

interface CharacterMediaSlotsProps {
  draft: CharacterStudioFormDraft;
  onChange: (next: CharacterStudioFormDraft) => void;
  slot1Label: string;
  slot2Label: string | null;
  maxRefs: number;
  uploadingSlot: string | null;
  onUploadToSlot: (file: File | undefined, slotIndex: number) => void;
  onOpenLocalCropper: (file: File | undefined) => void;
  onOpenAssetCropper: (asset: PublicStudioAsset, replaceIndex: number) => void;
}

export function CharacterMediaSlots({
  draft,
  onChange,
  slot1Label,
  slot2Label,
  maxRefs,
  uploadingSlot,
  onUploadToSlot,
  onOpenLocalCropper,
  onOpenAssetCropper,
}: CharacterMediaSlotsProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          结构化参考图槽位 ({draft.refAssets.length}/{maxRefs})
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
          <Crop className="h-3 w-3" />
          <span>从设定图裁切导入</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              onOpenLocalCropper(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {[0, 1].map((slotIdx) => {
          if (slotIdx === 1 && slot2Label === null) {
            return null;
          }
          const slotAsset = draft.refAssets[slotIdx] ?? null;
          const slotLabel =
            slotIdx === 0 ? slot1Label : (slot2Label ?? '补充参考图');
          const refTag =
            draft.engine === 'qwen-image-edit-2511'
              ? `image${slotIdx + 1}`
              : `<Picture ${slotIdx + 1}>`;

          return (
            <div key={slotIdx} className="space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="truncate font-medium text-slate-700">
                  {slotLabel}
                </span>
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-700">
                  {refTag}
                </code>
              </div>

              {slotAsset ? (
                <MediaSlotCard
                  asset={slotAsset}
                  imgClassName="h-28 w-full object-cover"
                  footerLeft={
                    <span className="truncate text-[11px] text-slate-600">
                      {slotAsset.filename}
                    </span>
                  }
                  onCrop={() => onOpenAssetCropper(slotAsset, slotIdx)}
                  onRemove={() =>
                    onChange({
                      ...draft,
                      refAssets: draft.refAssets.filter(
                        (_, i) => i !== slotIdx,
                      ),
                    })
                  }
                />
              ) : slotIdx === 1 && draft.refAssets.length === 0 ? (
                <div className="flex h-32 cursor-not-allowed flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/40 px-2 text-center text-[11px] text-slate-400">
                  <ImagePlus className="h-4 w-4 text-slate-300" />
                  <span>请先上传槽位 #1</span>
                </div>
              ) : (
                <MediaUploadDropzone
                  heightClassName="h-32"
                  uploading={uploadingSlot === String(slotIdx)}
                  label={`上传槽位 #${slotIdx + 1}`}
                  onFilesSelected={(files) =>
                    onUploadToSlot(files?.[0], slotIdx)
                  }
                />
              )}
            </div>
          );
        })}
      </div>

      {((slot2Label !== null && draft.refAssets.length >= 2) ||
        draft.refAssets.length > 2) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {draft.refAssets.slice(2).map((asset, extraIdx) => (
            <div
              key={asset.id}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
            >
              <span className="font-mono text-[10px] font-semibold text-slate-700">
                {draft.engine === 'qwen-image-edit-2511'
                  ? `image${extraIdx + 3}`
                  : `<Picture ${extraIdx + 3}>`}
              </span>
              <span className="max-w-[90px] truncate text-slate-600">
                {asset.filename}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    refAssets: draft.refAssets.filter(
                      (_, i) => i !== extraIdx + 2,
                    ),
                  })
                }
                className="text-rose-500 hover:text-rose-700"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}

          {slot2Label !== null && draft.refAssets.length < maxRefs && (
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50">
              <Plus className="h-3 w-3" />
              <span>追加配饰/补充参考图</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  onUploadToSlot(e.target.files?.[0], draft.refAssets.length);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
