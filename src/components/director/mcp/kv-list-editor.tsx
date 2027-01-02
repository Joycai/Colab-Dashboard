'use client';

import { X } from 'lucide-react';

export interface KvRow {
  key: string;
  value: string;
  isKeptSecret?: boolean;
  maskedHint?: string;
}

interface KvListEditorProps {
  title: string;
  addLabel: string;
  keyPlaceholder: string;
  valuePlaceholder: string;
  rows: KvRow[];
  onAdd: () => void;
  onUpdate: (idx: number, patch: Partial<KvRow>) => void;
  onRemove: (idx: number) => void;
}

export function KvListEditor({
  title,
  addLabel,
  keyPlaceholder,
  valuePlaceholder,
  rows,
  onAdd,
  onUpdate,
  onRemove,
}: KvListEditorProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-700">{title}</span>
        <button
          type="button"
          onClick={onAdd}
          className="text-[11px] font-medium text-sky-700 hover:underline"
        >
          {addLabel}
        </button>
      </div>
      {rows.map((row, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <input
            type="text"
            value={row.key}
            onChange={(e) => onUpdate(idx, { key: e.target.value })}
            placeholder={keyPlaceholder}
            className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
          />
          <input
            type="password"
            value={row.isKeptSecret ? '' : row.value}
            placeholder={
              row.isKeptSecret
                ? `已保存 (${row.maskedHint ?? '••••'})，留空保持不变`
                : valuePlaceholder
            }
            onChange={(e) =>
              onUpdate(idx, {
                value: e.target.value,
                isKeptSecret: false,
              })
            }
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() => onRemove(idx)}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
