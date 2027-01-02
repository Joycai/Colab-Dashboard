'use client';

import type { ReactNode } from 'react';
import { Crop, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import type { PublicStudioAsset } from '@/lib/schemas/studio';

interface MediaSlotCardProps {
  asset: PublicStudioAsset;
  imgClassName?: string;
  badge?: ReactNode;
  footerLeft: ReactNode;
  onCrop?: () => void;
  onRemove: () => void;
  removeTitle?: string;
}

export function MediaSlotCard({
  asset,
  imgClassName = 'h-24 w-full object-cover',
  badge,
  footerLeft,
  onCrop,
  onRemove,
  removeTitle = '移除',
}: MediaSlotCardProps) {
  return (
    <div className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset.url} alt={asset.filename} className={imgClassName} />
      {badge}
      <div className="flex items-center justify-between gap-1 bg-white px-1.5 py-1">
        {footerLeft}
        <div className="flex items-center gap-0.5">
          {onCrop && (
            <button
              type="button"
              onClick={onCrop}
              title="裁切此图"
              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <Crop className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            title={removeTitle}
            className="rounded p-0.5 text-rose-500 hover:bg-rose-50"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface MediaUploadDropzoneProps {
  heightClassName?: string;
  uploading: boolean;
  label: string;
  sublabel?: string;
  accept?: string;
  multiple?: boolean;
  icon?: ReactNode;
  onFilesSelected: (files: FileList | null) => void;
}

export function MediaUploadDropzone({
  heightClassName = 'h-[122px]',
  uploading,
  label,
  sublabel,
  accept = 'image/png,image/jpeg,image/webp',
  multiple = false,
  icon,
  onFilesSelected,
}: MediaUploadDropzoneProps) {
  return (
    <label
      className={`flex ${heightClassName} cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-2 text-center text-[11px] text-slate-500 hover:border-slate-400 hover:bg-slate-100/70`}
    >
      {uploading ? (
        <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
      ) : (
        (icon ?? <ImagePlus className="h-4 w-4 text-slate-600" />)
      )}
      <span>{label}</span>
      {sublabel && <span className="text-[10px] text-slate-400">{sublabel}</span>}
      <input
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(e) => {
          onFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
    </label>
  );
}
