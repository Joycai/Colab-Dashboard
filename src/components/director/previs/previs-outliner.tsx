'use client';

import { Camera, Download } from 'lucide-react';
import type { OutlinerItem } from '@/components/director/previs/three-helpers';
import type { BlenderCameraNote } from '@/lib/schemas/director';

interface PrevisOutlinerProps {
  cameras: BlenderCameraNote[];
  outliner: OutlinerItem[];
  selectedUuid: string | null;
  capturing: boolean;
  onSaveCamera: () => void;
  onApplyCameraPreset: (cam: BlenderCameraNote) => void;
  onCaptureFrame: (target: 'ref' | 'firstFrame' | 'saveRender') => void;
  onSelectObject: (uuid: string) => void;
}

export function PrevisOutliner({
  cameras,
  outliner,
  selectedUuid,
  capturing,
  onSaveCamera,
  onApplyCameraPreset,
  onCaptureFrame,
  onSelectObject,
}: PrevisOutlinerProps) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onSaveCamera}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Camera className="h-3 w-3" />
            <span>+ 保存机位</span>
          </button>
          {cameras.map((cam) => (
            <button
              key={`${cam.source}-${cam.name}`}
              type="button"
              onClick={() => onApplyCameraPreset(cam)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
              title={`${cam.focalLengthMm}mm · ${cam.note}`}
            >
              {cam.name} ({Math.round(cam.focalLengthMm)}mm)
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={capturing}
            onClick={() => onCaptureFrame('ref')}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Camera className="h-3 w-3" />
            <span>截帧 → 参考图</span>
          </button>
          <button
            type="button"
            disabled={capturing}
            onClick={() => onCaptureFrame('firstFrame')}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
          >
            <span>截帧 → H3 首帧</span>
          </button>
          <button
            type="button"
            disabled={capturing}
            onClick={() => onCaptureFrame('saveRender')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3 w-3" />
            <span>保存到项目 renders/</span>
          </button>
        </div>
      </div>

      {outliner.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-medium text-slate-500">
            场景物体：
          </span>
          {outliner.map((item) => (
            <button
              key={item.uuid}
              type="button"
              onClick={() => onSelectObject(item.uuid)}
              className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                selectedUuid === item.uuid
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
