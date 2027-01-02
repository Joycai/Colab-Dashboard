'use client';

import {
  Box,
  Grid3X3,
  Moon,
  Move,
  RotateCw,
  Scaling,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import {
  PREVIS_ASPECT_RATIOS,
  PREVIS_FOCAL_LENGTHS,
} from '@/components/director/previs/three-helpers';

interface PrevisToolbarProps {
  gizmoMode: 'translate' | 'rotate' | 'scale';
  onChangeGizmoMode: (mode: 'translate' | 'rotate' | 'scale') => void;
  lightingMode: 'day' | 'night';
  onToggleLighting: () => void;
  focalLength: number;
  onChangeFocalLength: (mm: number) => void;
  aspectId: string;
  onChangeAspectId: (id: string) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  hasSelection: boolean;
  onAddMannequin: () => void;
  onAddBoxProp: () => void;
  onDeleteSelected: () => void;
}

export function PrevisToolbar({
  gizmoMode,
  onChangeGizmoMode,
  lightingMode,
  onToggleLighting,
  focalLength,
  onChangeFocalLength,
  aspectId,
  onChangeAspectId,
  showGrid,
  onToggleGrid,
  hasSelection,
  onAddMannequin,
  onAddBoxProp,
  onDeleteSelected,
}: PrevisToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onAddMannequin}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
        >
          <User className="h-3.5 w-3.5" />
          <span>人偶</span>
        </button>
        <button
          type="button"
          onClick={onAddBoxProp}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
        >
          <Box className="h-3.5 w-3.5" />
          <span>道具盒</span>
        </button>
        <div className="mx-1 h-4 w-px bg-slate-200" />
        {(
          [
            { id: 'translate', icon: Move, label: '移动' },
            { id: 'rotate', icon: RotateCw, label: '旋转' },
            { id: 'scale', icon: Scaling, label: '缩放' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeGizmoMode(item.id)}
              title={item.label}
              className={`rounded-lg p-1.5 transition-colors ${
                gizmoMode === item.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
        {hasSelection && (
          <button
            type="button"
            onClick={onDeleteSelected}
            title="删除选中物体"
            className="rounded-lg bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleLighting}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
        >
          {lightingMode === 'day' ? (
            <Sun className="h-3.5 w-3.5 text-amber-500" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-indigo-500" />
          )}
          <span>{lightingMode === 'day' ? '日景' : '夜景'}</span>
        </button>

        <select
          aria-label="镜头焦距"
          value={focalLength}
          onChange={(e) => onChangeFocalLength(Number.parseInt(e.target.value, 10))}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
        >
          {PREVIS_FOCAL_LENGTHS.map((mm) => (
            <option key={mm} value={mm}>
              {mm}mm
            </option>
          ))}
        </select>

        <select
          aria-label="画幅比例"
          value={aspectId}
          onChange={(e) => onChangeAspectId(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
        >
          {PREVIS_ASPECT_RATIOS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleGrid}
          className={`rounded-lg p-1.5 ${
            showGrid ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
          }`}
          title="九宫格构图线"
        >
          <Grid3X3 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
