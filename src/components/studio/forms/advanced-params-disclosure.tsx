'use client';

import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface AdvancedParamsDisclosureProps {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function AdvancedParamsDisclosure({
  label,
  open,
  onToggle,
  children,
}: AdvancedParamsDisclosureProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-700"
      >
        <span>{label}</span>
        <ChevronDown
          data-open={open ? 'true' : 'false'}
          className="disclosure-chevron h-3.5 w-3.5"
        />
      </button>

      {open && (
        <div className="disclosure-panel grid grid-cols-2 gap-3 border-t border-slate-200 p-3 text-xs">
          {children}
        </div>
      )}
    </div>
  );
}
