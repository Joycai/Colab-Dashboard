'use client';

import { useEffect, useRef, useState } from 'react';
import { Crop, Loader2, RotateCcw, X } from 'lucide-react';
import type { PublicStudioAsset } from '@/lib/schemas/studio';

interface CropRect {
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
}

interface ImageCropperModalProps {
  open: boolean;
  imageUrl: string | null;
  sourceFilename: string;
  onClose: () => void;
  onCroppedUpload: (blob: Blob, filename: string, width: number, height: number) => Promise<void>;
}

const PRESET_CROPS: { label: string; rect: CropRect }[] = [
  { label: '整图', rect: { x: 0, y: 0, w: 1, h: 1 } },
  { label: '左半区', rect: { x: 0, y: 0, w: 0.5, h: 1 } },
  { label: '右半区', rect: { x: 0.5, y: 0, w: 0.5, h: 1 } },
  { label: '四视图 · 正面 (0-35%)', rect: { x: 0, y: 0.04, w: 0.35, h: 0.92 } },
  { label: '四视图 · 背面 (65-100%)', rect: { x: 0.65, y: 0.04, w: 0.35, h: 0.92 } },
];

export function ImageCropperModal({
  open,
  imageUrl,
  sourceFilename,
  onClose,
  onCroppedUpload,
}: ImageCropperModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [rect, setRect] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
    null,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && imageUrl) {
      setRect({ x: 0, y: 0, w: 1, h: 1 });
      setErrorMsg(null);
      setSubmitting(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, imageUrl]);

  const toNormalized = (
    e: React.PointerEvent<HTMLDivElement>,
  ): { x: number; y: number } => {
    const box = e.currentTarget.getBoundingClientRect();
    const nx = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1);
    const ny = Math.min(Math.max((e.clientY - box.top) / box.height, 0), 1);
    return { x: nx, y: ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toNormalized(e);
    setDragStart(pt);
    setRect({ x: pt.x, y: pt.y, w: 0.02, h: 0.02 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = toNormalized(e);
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const w = Math.max(Math.abs(pt.x - dragStart.x), 0.04);
    const h = Math.max(Math.abs(pt.y - dragStart.y), 0.04);
    setRect({
      x,
      y,
      w: Math.min(w, 1 - x),
      h: Math.min(h, 1 - y),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStart) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDragStart(null);
    }
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      setErrorMsg('图片尚未加载完成');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const sx = Math.round(rect.x * img.naturalWidth);
      const sy = Math.round(rect.y * img.naturalHeight);
      const sw = Math.max(16, Math.round(rect.w * img.naturalWidth));
      const sh = Math.max(16, Math.round(rect.h * img.naturalHeight));

      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('无法创建本地 Canvas 绘图上下文');
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('生成裁切 PNG 失败'));
          },
          'image/png',
        );
      });

      const base = sourceFilename.replace(/\.[^.]+$/, '') || 'crop';
      await onCroppedUpload(blob, `${base}-crop.png`, sw, sh);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '裁切失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="image-cropper-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Crop className="h-4 w-4 text-slate-700" />
          <h2 id="image-cropper-modal-title" className="text-sm font-semibold">本地参考图裁切工具</h2>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
            在图片上拖拽框选，或使用快捷分镜切分
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          aria-label="关闭"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESET_CROPS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setRect(preset.rect)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setRect({ x: 0, y: 0, w: 1, h: 1 })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置</span>
          </button>
        </div>

        <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-950/5 p-3">
          {imageUrl && (
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="relative inline-block max-h-[52vh] cursor-crosshair select-none overflow-hidden rounded-lg"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imgRef}
                src={imageUrl}
                alt={sourceFilename}
                draggable={false}
                className="block max-h-[52vh] w-auto object-contain"
              />
              <div
                style={{
                  left: `${rect.x * 100}%`,
                  top: `${rect.y * 100}%`,
                  width: `${rect.w * 100}%`,
                  height: `${rect.h * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-emerald-500 bg-emerald-400/15 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
              />
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          取消
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleConfirm()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>裁切并添加到参考图</span>
        </button>
      </div>
    </dialog>
  );
}

export type UploadedStudioAsset = PublicStudioAsset;
