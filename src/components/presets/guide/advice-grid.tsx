'use client';

export interface GuideAdviceItem {
  id: string;
  title: string;
  status: string;
  impactBadge: string;
  detail: string;
  pitfall?: string;
}

export function GuideAdviceGrid({
  items,
  warningTone = 'rose',
}: {
  items: readonly GuideAdviceItem[];
  warningTone?: 'rose' | 'amber';
}) {
  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.id}
          className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">{item.title}</span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                item.status === 'warning'
                  ? warningTone === 'rose'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-800'
                  : item.status === 'enabled'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-700'
              }`}
            >
              {item.impactBadge}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
            {item.detail}
          </p>
          {item.pitfall && (
            <p className="mt-1 text-[11px] font-medium text-amber-800">
              {item.pitfall}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export interface GuideWeightFileItem {
  key: string;
  role: string;
  comfySubdir: string;
  filename: string;
  note: string;
}

export function GuideWeightFilesBox({
  title,
  notes,
  flagLabel,
  files,
}: {
  title: string;
  notes: string;
  flagLabel: string;
  files: readonly GuideWeightFileItem[];
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="font-semibold text-slate-900">{title}</p>
          <p className="text-[11px] text-slate-600">{notes}</p>
        </div>
        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700">
          {flagLabel}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
        {files.map((file) => (
          <div
            key={file.key}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800">{file.role}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                {file.comfySubdir}/
              </span>
            </div>
            <p
              title={file.filename}
              className="mt-1 truncate font-mono text-[11px] text-slate-700"
            >
              {file.filename}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">{file.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
