'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Loader2,
  X,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { StudioDriveMountResponse } from '@/lib/schemas/studio';
import { useConsoleActions } from '@/components/console-provider';

interface DriveMountModalProps {
  open: boolean;
  sessionName: string | null;
  description?: string;
  onClose: () => void;
  onMounted: () => void;
}

export function DriveMountModal({
  open,
  sessionName,
  description,
  onClose,
  onMounted,
}: DriveMountModalProps) {
  const { notify } = useConsoleActions();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [step, setStep] = useState<'idle' | 'starting' | 'awaiting' | 'confirming' | 'mounted'>('idle');
  const [mountId, setMountId] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && sessionName) {
      setStep('idle');
      setMountId(null);
      setAuthUrl(null);
      setStatusMsg('');
      setErrorMsg(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, sessionName]);

  const handleClose = async () => {
    if (mountId && (step === 'awaiting' || step === 'confirming')) {
      await apiRequest<StudioDriveMountResponse>('/api/studio/runtime/drive-mount', {
        method: 'POST',
        body: JSON.stringify({ action: 'cancel', mountId }),
      }).catch(() => undefined);
    }
    onClose();
  };

  const handleStart = async () => {
    if (!sessionName) return;
    setStep('starting');
    setErrorMsg(null);
    try {
      const res = await apiRequest<StudioDriveMountResponse>(
        '/api/studio/runtime/drive-mount',
        {
          method: 'POST',
          body: JSON.stringify({ action: 'start', sessionName }),
        },
      );
      setStatusMsg(res.message);
      if (res.state === 'mounted') {
        setStep('mounted');
        notify({ type: 'success', message: res.message });
        onMounted();
        onClose();
        return;
      }
      if (res.state === 'awaiting_confirm' && res.mountId) {
        setMountId(res.mountId);
        setAuthUrl(res.authUrl ?? null);
        setStep('awaiting');
        return;
      }
      setErrorMsg(res.message);
      setStep('idle');
    } catch (err) {
      setStep('idle');
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '启动 Google Drive 挂载失败',
      );
    }
  };

  const handleConfirm = async () => {
    if (!mountId) return;
    setStep('confirming');
    setErrorMsg(null);
    try {
      const res = await apiRequest<StudioDriveMountResponse>(
        '/api/studio/runtime/drive-mount',
        {
          method: 'POST',
          body: JSON.stringify({ action: 'confirm', mountId }),
        },
      );
      if (res.state === 'mounted') {
        setStep('mounted');
        notify({ type: 'success', message: res.message });
        onMounted();
        onClose();
        return;
      }
      setErrorMsg(res.message);
      setStep('awaiting');
    } catch (err) {
      setStep('awaiting');
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '确认 Google Drive 挂载失败',
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="drive-mount-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        void handleClose();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4.5 w-4.5 text-slate-700" />
          <h2 id="drive-mount-modal-title" className="text-sm font-semibold">挂载 Google Drive 到实例</h2>
        </div>
        <button
          type="button"
          onClick={() => void handleClose()}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          aria-label="关闭"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 px-5 py-4 text-xs text-slate-600">
        <p>
          目标实例：
          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
            {sessionName ?? '未选择'}
          </span>
        </p>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 leading-relaxed">
          通过 <code className="font-mono text-slate-800">colab drivemount</code>{' '}
          将您的 Google Drive 挂载到 <code className="font-mono text-slate-800">/content/drive</code>。
          {description ?? '已缓存的模型量化权重将在下次启动实例时直接复用，跳过重复下载。'}
        </div>

        {statusMsg && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900">
            {statusMsg}
          </div>
        )}

        {authUrl && (
          <div className="space-y-1.5">
            <p className="font-medium text-slate-800">
              如浏览器未自动弹出，可点击下方链接完成 Google 授权：
            </p>
            <a
              href={authUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 font-medium text-sky-700 hover:bg-sky-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>打开 Google Drive 授权页</span>
            </a>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
            {errorMsg}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
        <button
          type="button"
          onClick={() => void handleClose()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          取消
        </button>

        {step === 'idle' || step === 'starting' ? (
          <button
            type="button"
            disabled={!sessionName || step === 'starting'}
            onClick={() => void handleStart()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {step === 'starting' && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            <span>开始挂载 Google Drive</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={step === 'confirming'}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {step === 'confirming' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>我已完成授权，确认挂载</span>
          </button>
        )}
      </div>
    </dialog>
  );
}
