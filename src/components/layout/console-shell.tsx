'use client';

import { X } from 'lucide-react';
import { AuthModals } from '@/components/auth/auth-modals';
import { CliDiagnosticsDrawer } from '@/components/cli/cli-diagnostics-drawer';
import { ConsoleProvider, useConsole } from '@/components/console-provider';
import { LaunchInstanceModal } from '@/components/instances/launch-instance-modal';
import { StopInstanceModal } from '@/components/instances/stop-instance-modal';
import { DeploymentGuideModal } from '@/components/presets/deployment-guide-modal';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

function ConsoleShellFrame({ children }: { children: React.ReactNode }) {
  const {
    cliStatus,
    cliDrawerOpen,
    closeCliDrawer,
    handleCliStatusUpdated,
    notice,
    clearNotice,
  } = useConsole();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Topbar />

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {notice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                notice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <span>{notice.message}</span>
              <button
                type="button"
                onClick={clearNotice}
                aria-label="关闭通知"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] opacity-80 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
                <span>关闭</span>
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      <CliDiagnosticsDrawer
        open={cliDrawerOpen}
        cliStatus={cliStatus}
        onClose={closeCliDrawer}
        onStatusUpdated={(next) => void handleCliStatusUpdated(next)}
      />

      <AuthModals />
      <LaunchInstanceModal />
      <DeploymentGuideModal />
      <StopInstanceModal />
    </div>
  );
}

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  return (
    <ConsoleProvider>
      <ConsoleShellFrame>{children}</ConsoleShellFrame>
    </ConsoleProvider>
  );
}
