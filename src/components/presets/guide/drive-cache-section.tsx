'use client';

import type { ReactNode } from 'react';
import { HardDrive } from 'lucide-react';
import type { DriveCacheMode } from '@/lib/schemas/deployment';

interface DriveCacheSectionProps {
  title: string;
  inputId: string;
  driveModelDir: string;
  driveCacheMode: DriveCacheMode;
  validationError?: string | null;
  helperText: ReactNode;
  nvmeNote?: string;
  symlinkNote?: string;
  onChangeDir: (dir: string) => void;
  onChangeCacheMode: (mode: DriveCacheMode) => void;
}

export function DriveCacheSection({
  title,
  inputId,
  driveModelDir,
  driveCacheMode,
  validationError,
  helperText,
  nvmeNote = 'L4 / A100 推荐 · 防 FUSE 换页掉速',
  symlinkNote = 'G4 / H100 推荐 · 免复制秒启',
  onChangeDir,
  onChangeCacheMode,
}: DriveCacheSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <HardDrive className="h-4 w-4 text-slate-700" />
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12">
        <div className="space-y-1.5 md:col-span-6">
          <label
            htmlFor={inputId}
            className="block font-medium text-slate-700"
          >
            Google Drive 持久化模型目录
          </label>
          <input
            id={inputId}
            type="text"
            value={driveModelDir}
            onChange={(e) => onChangeDir(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
          />
          {validationError ? (
            <p className="text-[11px] text-rose-600">{validationError}</p>
          ) : (
            <p className="text-[11px] text-slate-500">{helperText}</p>
          )}
        </div>

        <div className="space-y-1.5 md:col-span-6">
          <span className="block font-medium text-slate-700">
            Drive 权重读取策略（I/O 性能优化）
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeCacheMode('nvme-sync')}
              className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                driveCacheMode === 'nvme-sync'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <p className="font-semibold">本地 NVMe 暂存</p>
              <p
                className={`mt-0.5 text-[10px] ${
                  driveCacheMode === 'nvme-sync'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                {nvmeNote}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onChangeCacheMode('drive-symlink')}
              className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                driveCacheMode === 'drive-symlink'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <p className="font-semibold">Drive 直连映射</p>
              <p
                className={`mt-0.5 text-[10px] ${
                  driveCacheMode === 'drive-symlink'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                {symlinkNote}
              </p>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
