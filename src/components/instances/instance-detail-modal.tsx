'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, Server, X } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { ColabInstance, InstanceDetail } from '@/lib/schemas/instance';
import { formatHardwareLabel } from './launch-instance-modal';

interface InstanceDetailModalProps {
  instance: ColabInstance | null;
  onClose: () => void;
}

export function InstanceDetailModal({
  instance,
  onClose,
}: InstanceDetailModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<InstanceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const target = instance
    ? instance.sessionName === '?'
      ? instance.endpoint
      : instance.sessionName
    : null;

  const fetchSeqRef = useRef(0);
  const fetchDetail = useCallback(async () => {
    if (!target) return;
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const next = await apiRequest<InstanceDetail>(
        `/api/instances/${encodeURIComponent(target)}`,
      );
      if (seq !== fetchSeqRef.current) return;
      setDetail(next);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '获取实例详情失败',
      );
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [target]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (instance && !dialog.open) {
      setDetail(instance);
      setErrorMsg(null);
      dialog.showModal();
      void fetchDetail();
    } else if (!instance && dialog.open) {
      dialog.close();
    }
  }, [instance, fetchDetail]);

  const current = detail ?? instance;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="instance-detail-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="m-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <Server className="h-4.5 w-4.5 text-slate-700" />
          <h1 id="instance-detail-title" className="text-base font-semibold">
            实例运行详情
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchDetail()}
            disabled={loading}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭实例详情窗口"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>

      <div className="space-y-4 px-6 py-5 text-xs">
        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
            {errorMsg}
          </div>
        )}

        {current && (
          <>
            <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">会话名称</dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                  {current.sessionName === '?'
                    ? '未命名（服务端孤儿会话）'
                    : current.sessionName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">运行状态</dt>
                <dd className="mt-0.5 font-mono uppercase text-slate-900">
                  {current.status}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">硬件配置</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatHardwareLabel(current)}
                  {current.highMem ? ' · High-RAM' : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">机器形状 / 变体</dt>
                <dd className="mt-0.5 font-mono text-slate-800">
                  {current.machineShape ?? '—'} / {current.variant ?? '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">后端端点（Endpoint）</dt>
                <dd className="mt-0.5 break-all font-mono text-slate-800">
                  {current.endpoint}
                </dd>
              </div>
              {current.lastExecution && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">最近执行记录</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">
                    {current.lastExecution}
                  </dd>
                </div>
              )}
            </dl>

            {detail?.connectUrl && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="font-medium text-slate-800">
                  浏览器直连 Notebook 链接
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  在 Google Colab 前端直接挂载到此正在运行的内核实例。
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <a
                    href={detail.connectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>在 Colab 中打开</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard
                        .writeText(detail.connectUrl!)
                        .catch(() => undefined);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedUrl ? (
                      <>
                        <Check key="check" className="copy-icon-pop h-3.5 w-3.5 text-emerald-600" />
                        <span>已复制链接</span>
                      </>
                    ) : (
                      <>
                        <Copy key="copy" className="copy-icon-pop h-3.5 w-3.5" />
                        <span>复制直连 URL</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {current.rawDetails && (
              <div>
                <div className="mb-1 text-[11px] font-medium text-slate-500">
                  CLI 脱敏状态摘要
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                  {current.rawDetails}
                </pre>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
