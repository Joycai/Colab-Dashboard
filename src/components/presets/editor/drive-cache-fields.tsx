'use client';

import type { DriveCacheMode } from '@/lib/schemas/deployment';

interface PresetDriveDirFieldProps {
  id: string;
  label?: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

export function PresetDriveDirField({
  id,
  label = 'Drive 权重缓存目录',
  value,
  disabled,
  onChange,
}: PresetDriveDirFieldProps) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-slate-500 focus:outline-none"
      />
    </div>
  );
}

interface PresetDriveCacheModeSelectProps {
  id: string;
  value: DriveCacheMode;
  disabled: boolean;
  onChange: (value: DriveCacheMode) => void;
  symlinkFirst?: boolean;
}

export function PresetDriveCacheModeSelect({
  id,
  value,
  disabled,
  onChange,
  symlinkFirst = false,
}: PresetDriveCacheModeSelectProps) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={id}
        className="block text-[11px] font-medium text-slate-700"
      >
        Drive 读取策略
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as DriveCacheMode)}
        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
      >
        {symlinkFirst ? (
          <>
            <option value="drive-symlink">Drive 直连</option>
            <option value="nvme-sync">NVMe 暂存</option>
          </>
        ) : (
          <>
            <option value="nvme-sync">NVMe 暂存</option>
            <option value="drive-symlink">Drive 直连</option>
          </>
        )}
      </select>
    </div>
  );
}
