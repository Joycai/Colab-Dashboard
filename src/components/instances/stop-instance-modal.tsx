'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { formatHardwareLabel } from './launch-instance-modal';

export function StopInstanceModal() {
  const {
    stopModalInstance,
    closeStopModal,
    afterInstanceMutation,
    notify,
  } = useConsole();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (stopModalInstance && !dialog.open) {
      setErrorMsg(null);
      dialog.showModal();
    } else if (!stopModalInstance && dialog.open) {
      dialog.close();
    }
  }, [stopModalInstance]);

  const target = stopModalInstance
    ? stopModalInstance.sessionName === '?'
      ? stopModalInstance.endpoint
      : stopModalInstance.sessionName
    : '';

  const handleConfirmStop = async () => {
    if (!stopModalInstance || submitting) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiRequest<{ stopped: boolean; target: string }>(
        `/api/instances/${encodeURIComponent(target)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ confirm: true }),
        },
      );
      closeStopModal();
      await afterInstanceMutation();
      notify({
        type: 'success',
        message: `实例 '${target}' 已终止并停止计费。`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '销毁实例失败，请重试',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="stop-instance-title"
      onCancel={(e) => {
        if (submitting) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (!submitting) closeStopModal();
      }}
      className="m-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 id="stop-instance-title" className="text-base font-semibold">
              确认销毁并停止运行实例？
            </h1>
            {stopModalInstance && (
              <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    {stopModalInstance.sessionName === '?'
                      ? `未命名会话 (${stopModalInstance.endpoint})`
                      : stopModalInstance.sessionName}
                  </span>
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-medium text-white">
                    {formatHardwareLabel(stopModalInstance)}
                    {stopModalInstance.highMem ? ' · High-RAM' : ''}
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
                  端点：{stopModalInstance.endpoint}
                </div>
              </div>
            )}
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              销毁后，VM 本地磁盘中未保存至 Google Drive 或外部存储的数据将立即丢失，同时停止该实例的算力积分消耗。
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={closeStopModal}
            disabled={submitting}
            className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirmStop}
            disabled={submitting}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>正在停止…</span>
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                <span>确认销毁实例</span>
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
