'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import {
  isTauriDesktopRuntime,
  openExternalUrlInDesktop,
} from '@/lib/desktop-external-link';
import { AuthModals } from '@/components/auth/auth-modals';
import { CliDiagnosticsDrawer } from '@/components/cli/cli-diagnostics-drawer';
import { ConsoleProvider, useConsole } from '@/components/console-provider';
import { LaunchInstanceModal } from '@/components/instances/launch-instance-modal';
import { StopInstanceModal } from '@/components/instances/stop-instance-modal';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

const DeploymentGuideModal = dynamic(
  () =>
    import('@/components/presets/deployment-guide-modal').then(
      (mod) => mod.DeploymentGuideModal,
    ),
  { ssr: false },
);

function ConsoleShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isWideLayout = pathname.startsWith('/director');
  const {
    cliStatus,
    cliDrawerOpen,
    closeCliDrawer,
    handleCliStatusUpdated,
    deploymentGuideTarget,
    notice,
    notify,
    clearNotice,
  } = useConsole();

  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  useEffect(() => {
    if (!isTauriDesktopRuntime()) return;

    const handleExternalLinkClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const target = event.target;
      const targetEl =
        target instanceof Element
          ? target
          : target instanceof Node
            ? target.parentElement
            : null;
      if (!targetEl) return;
      const anchor = targetEl.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.getAttribute('target') !== '_blank') return;
      if (anchor.hasAttribute('download')) return;

      let parsed: URL;
      try {
        parsed = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return;
      }

      event.preventDefault();
      void openExternalUrlInDesktop(parsed.toString()).catch((err) => {
        const message =
          err instanceof Error
            ? err.message.startsWith('无法打开系统浏览器')
              ? err.message
              : `无法打开系统浏览器：${err.message}`
            : '无法打开系统浏览器，请手动复制链接到浏览器打开。';
        notifyRef.current({
          type: 'error',
          message,
        });
      });
    };

    document.addEventListener('click', handleExternalLinkClick);
    return () => {
      document.removeEventListener('click', handleExternalLinkClick);
    };
  }, []);

  const [hasOpenedGuide, setHasOpenedGuide] = useState(false);
  useEffect(() => {
    if (deploymentGuideTarget) {
      setHasOpenedGuide(true);
    }
  }, [deploymentGuideTarget]);

  type NoticeData = NonNullable<ReturnType<typeof useConsole>['notice']>;
  const [renderedNotice, setRenderedNotice] = useState<NoticeData | null>(notice);

  useEffect(() => {
    if (notice) {
      setRenderedNotice(notice);
      return;
    }
    if (!renderedNotice) return;
    // Fallback cleanup so hidden DOM is cleared even if transitionend doesn't fire (e.g. background tab)
    const timer = setTimeout(() => {
      setRenderedNotice(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [notice, renderedNotice]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Topbar />

        <main
          className={`mx-auto w-full flex-1 space-y-6 px-4 py-6 sm:px-6 ${
            isWideLayout ? 'max-w-[1600px]' : 'max-w-6xl'
          }`}
        >
          {children}
        </main>
      </div>

      {renderedNotice && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-40 flex justify-center px-4 lg:pl-64">
          <div
            role="status"
            aria-live="polite"
            aria-hidden={!notice}
            data-open={notice ? 'true' : 'false'}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget && e.propertyName === 'opacity' && !notice) {
                setRenderedNotice(null);
              }
            }}
            className={`console-notice flex w-full max-w-xl items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg ${
              renderedNotice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span>{renderedNotice.message}</span>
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
        </div>
      )}

      <CliDiagnosticsDrawer
        open={cliDrawerOpen}
        cliStatus={cliStatus}
        onClose={closeCliDrawer}
        onStatusUpdated={(next) => void handleCliStatusUpdated(next)}
      />

      <AuthModals />
      <LaunchInstanceModal />
      {hasOpenedGuide && <DeploymentGuideModal />}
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
