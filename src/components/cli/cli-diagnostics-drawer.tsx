'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FolderSearch,
  RefreshCw,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ApiClientError, apiRequest, formatLocalTime } from '@/lib/api-client';
import type { CliStatusResult } from '@/lib/schemas/cli';

interface CliDiagnosticsDrawerProps {
  open: boolean;
  cliStatus: CliStatusResult | null;
  onClose: () => void;
  onStatusUpdated: (next: CliStatusResult) => void;
}

const SOURCE_LABELS: Record<NonNullable<CliStatusResult['source']>, string> = {
  custom: '自定义设置覆盖 (settings.json)',
  env: '环境变量 COLAB_CLI_PATH',
  path: '系统 PATH',
  fallback: '常见用户安装目录回退',
  mock: 'Mock 模拟适配器',
};

export function CliDiagnosticsDrawer({
  open,
  cliStatus,
  onClose,
  onStatusUpdated,
}: CliDiagnosticsDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [customPathInput, setCustomPathInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setCustomPathInput(cliStatus?.customCliPath ?? '');
      setErrorMsg(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, cliStatus?.customCliPath]);

  const handleDialogClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleRecheck = async () => {
    setRechecking(true);
    setErrorMsg(null);
    try {
      const next = await apiRequest<CliStatusResult>('/api/cli/status');
      onStatusUpdated(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '重新检测 CLI 失败');
    } finally {
      setRechecking(false);
    }
  };

  const handleSaveCustomPath = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const next = await apiRequest<CliStatusResult>('/api/cli/config', {
        method: 'PATCH',
        body: JSON.stringify({
          customCliPath: customPathInput.trim() || null,
        }),
      });
      onStatusUpdated(next);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('保存自定义 CLI 路径失败');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleClearCustomPath = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const next = await apiRequest<CliStatusResult>('/api/cli/config', {
        method: 'PATCH',
        body: JSON.stringify({ customCliPath: null }),
      });
      setCustomPathInput('');
      onStatusUpdated(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '清除自定义路径失败');
    } finally {
      setSaving(false);
    }
  };

  const installCmds = cliStatus?.installCommands ?? {
    uv: 'uv tool install google-colab-cli',
    pip: 'pip install google-colab-cli',
    upgrade: 'colab update --install',
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cli-drawer-title"
      onClose={handleDialogClose}
      className="m-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <Terminal className="h-5 w-5 text-slate-700" />
          <h1 id="cli-drawer-title" className="text-base font-semibold">
            本地 Colab CLI 诊断与路径配置
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="关闭 CLI 诊断窗口"
          className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      <div className="max-h-[78vh] space-y-5 overflow-y-auto px-6 py-5">
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {cliStatus?.status === 'ready' ? (
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
              ) : (
                <XCircle className="h-4.5 w-4.5 text-rose-600" />
              )}
              <span className="text-sm font-semibold">
                {cliStatus?.status === 'ready'
                  ? 'Colab CLI 已就绪'
                  : cliStatus?.status === 'missing'
                    ? '未检测到本地 Colab CLI'
                    : 'Colab CLI 状态异常'}
              </span>
              {cliStatus?.mode === 'mock' && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  MOCK
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleRecheck}
              disabled={rechecking}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${rechecking ? 'animate-spin' : ''}`}
              />
              <span>重新检测</span>
            </button>
          </div>

          <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">解析路径</dt>
              <dd className="mt-0.5 break-all font-mono text-slate-800">
                {cliStatus?.binaryPath ?? '未找到'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">发现来源</dt>
              <dd className="mt-0.5 text-slate-800">
                {cliStatus?.source ? SOURCE_LABELS[cliStatus.source] : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">CLI 版本</dt>
              <dd className="mt-0.5 font-mono text-slate-800">
                {cliStatus?.version ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">最近检测时间</dt>
              <dd className="mt-0.5 tabular-nums text-slate-800">
                {formatLocalTime(cliStatus?.checkedAt)}
              </dd>
            </div>
          </dl>

          {cliStatus?.error && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {cliStatus.error}
            </div>
          )}

          {cliStatus && cliStatus.supportedCommands.length > 0 && (
            <div className="mt-3 border-t border-slate-200 pt-3">
              <div className="mb-1.5 text-xs font-medium text-slate-600">
                已探测子命令（{cliStatus.supportedCommands.length}）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {cliStatus.supportedCommands.map((cmd) => (
                  <span
                    key={cmd}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700"
                  >
                    {cmd}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <FolderSearch className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              自定义 <code className="font-mono text-xs">colab</code> 可执行文件路径
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            若 <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">colab</code> 安装在非默认 PATH 目录（如 Conda、uv 或虚拟环境），可填写绝对路径并保存（支持覆盖自动探测）。
          </p>

          <form onSubmit={handleSaveCustomPath} className="space-y-2.5">
            <input
              type="text"
              value={customPathInput}
              onChange={(e) => setCustomPathInput(e.target.value)}
              placeholder="/Users/you/miniconda3/bin/colab"
              autoFocus
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
            {errorMsg && (
              <p className="text-xs font-medium text-rose-600">{errorMsg}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={saving}
                className="btn-press rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? '校验保存中…' : '保存并检测'}
              </button>
              {cliStatus?.customCliPath && (
                <button
                  type="button"
                  onClick={handleClearCustomPath}
                  disabled={saving}
                  className="btn-press inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清除自定义路径</span>
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="space-y-2.5 border-t border-slate-200 pt-4">
          <h2 className="text-sm font-semibold text-slate-900">
            安装与升级指引（官方 <code className="font-mono text-xs">google-colab-cli</code>）
          </h2>
          <div className="space-y-2">
            {[
              { key: 'uv', label: '推荐（uv）', cmd: installCmds.uv },
              { key: 'pip', label: '标准（pip）', cmd: installCmds.pip },
              { key: 'upgrade', label: '原地升级', cmd: installCmds.upgrade },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">
                    {item.label}
                  </div>
                  <code className="block truncate font-mono text-xs text-slate-800">
                    {item.cmd}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item.key, item.cmd)}
                  className="btn-press inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {copiedKey === item.key ? (
                    <>
                      <Check key="check" className="copy-icon-pop h-3.5 w-3.5 text-emerald-600" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy key="copy" className="copy-icon-pop h-3.5 w-3.5" />
                      <span>复制</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </dialog>
  );
}
