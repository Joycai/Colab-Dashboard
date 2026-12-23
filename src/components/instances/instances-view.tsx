'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Layers,
  Link2,
  LogIn,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { AdoptInstanceModal } from '@/components/instances/adopt-instance-modal';
import { InstanceDetailModal } from '@/components/instances/instance-detail-modal';
import { formatHardwareLabel } from '@/components/instances/launch-instance-modal';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { AuthGcpResponse } from '@/lib/schemas/auth';
import type { ColabInstance } from '@/lib/schemas/instance';

type FilterType = 'all' | 'gpu' | 'tpu' | 'cpu';

const FILTER_OPTIONS: { id: FilterType; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'gpu', label: 'GPU' },
  { id: 'tpu', label: 'TPU' },
  { id: 'cpu', label: 'CPU' },
];

export function InstancesView() {
  const {
    cliStatus,
    authStatus,
    instances,
    instancesLoading,
    instancesError,
    refreshInstances,
    refreshUsage,
    openLoginModal,
    openLaunchModal,
    openStopModal,
    cancelInstanceCreation,
    retryInstanceCreation,
    notify,
  } = useConsole();

  const [filter, setFilter] = useState<FilterType>('all');
  const [detailInstance, setDetailInstance] = useState<ColabInstance | null>(
    null,
  );
  const [adoptInstance, setAdoptInstance] = useState<ColabInstance | null>(
    null,
  );
  const [cancellingNames, setCancellingNames] = useState<Set<string>>(
    () => new Set(),
  );
  const [retryingNames, setRetryingNames] = useState<Set<string>>(
    () => new Set(),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasProvisioning = instances.some((i) => i.status === 'provisioning');
  useEffect(() => {
    if (!hasProvisioning) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [hasProvisioning]);

  const [gcpSessionInput, setGcpSessionInput] = useState('');
  const [gcpSubmitting, setGcpSubmitting] = useState(false);
  const [gcpResult, setGcpResult] = useState<AuthGcpResponse | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const cliReady = cliStatus?.status === 'ready';
  const isAuthenticated = authStatus?.status === 'authenticated';
  const canOperate = cliReady && isAuthenticated;

  const filteredInstances = instances.filter((inst) =>
    filter === 'all' ? true : inst.acceleratorType === filter,
  );

  const handleRefresh = async () => {
    await Promise.all([refreshInstances(), refreshUsage()]);
  };

  const handleGcpAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setGcpSubmitting(true);
    setGcpResult(null);
    try {
      const trimmed = gcpSessionInput.trim();
      const res = await apiRequest<AuthGcpResponse>('/api/auth/gcp', {
        method: 'POST',
        body: JSON.stringify(trimmed ? { sessionName: trimmed } : {}),
      });
      setGcpResult(res);
      notify({ type: 'success', message: res.message });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError
            ? err.message
            : '生成会话 GCP 授权指引失败',
      });
    } finally {
      setGcpSubmitting(false);
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    await navigator.clipboard.writeText(cmd).catch(() => undefined);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1500);
  };

  const handleCancelCreation = async (sessionName: string) => {
    setCancellingNames((prev) => {
      const next = new Set(prev);
      next.add(sessionName);
      return next;
    });
    try {
      await cancelInstanceCreation(sessionName);
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '取消创建任务失败',
      });
    } finally {
      setCancellingNames((prev) => {
        const next = new Set(prev);
        next.delete(sessionName);
        return next;
      });
    }
  };

  const handleRetryCreation = async (
    inst: ColabInstance,
    options?: { disableHighMem?: boolean },
  ) => {
    setRetryingNames((prev) => {
      const next = new Set(prev);
      next.add(inst.sessionName);
      return next;
    });
    try {
      await retryInstanceCreation(inst, options);
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '重新创建实例失败',
      });
    } finally {
      setRetryingNames((prev) => {
        const next = new Set(prev);
        next.delete(inst.sessionName);
        return next;
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div
          role="group"
          aria-label="按硬件类型筛选实例"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === opt.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://colab.research.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>打开 Colab 网页端</span>
          </a>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={instancesLoading || !canOperate}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${instancesLoading ? 'animate-spin' : ''}`}
            />
            <span>刷新实例</span>
          </button>

          <button
            type="button"
            disabled={!canOperate}
            onClick={() => openLaunchModal(null)}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建实例</span>
          </button>
        </div>
      </div>

      {instancesError && canOperate && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-xs text-rose-700">
          {instancesError.message}
        </div>
      )}

      {/* Instances Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="px-5 py-3">会话名称 / 端点</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">硬件规格</th>
                <th className="px-4 py-3">最近执行</th>
                <th className="px-5 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!isAuthenticated ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <div className="mx-auto max-w-md space-y-3">
                      <Server className="mx-auto h-8 w-8 text-slate-400" />
                      <p className="text-sm font-semibold text-slate-900">
                        请先完成 Google Colab 认证
                      </p>
                      <p className="text-xs text-slate-500">
                        登录后即可查看当前运行中的 Colab VM 并进行创建与销毁管理。
                      </p>
                      <button
                        type="button"
                        onClick={openLoginModal}
                        disabled={!cliReady}
                        className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>登录 Google Colab</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : filteredInstances.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <div className="mx-auto max-w-md space-y-3">
                      <Server className="mx-auto h-8 w-8 text-slate-400" />
                      <p className="text-sm font-semibold text-slate-900">
                        {instances.length === 0
                          ? '当前没有活跃的 Colab 运行实例'
                          : '当前筛选条件下没有匹配的实例'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {instances.length === 0
                          ? '可点击「新建实例」直接创建；若遇到 CLI 503，可点击「打开 Colab 网页端」手动连接 GPU，再点「刷新实例」并「接管实例」。'
                          : '请切换硬件筛选条件或点击「全部」查看。'}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <a
                          href="https://colab.research.google.com/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>打开 Colab 网页端</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => openLaunchModal(null)}
                          disabled={!canOperate}
                          className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>新建实例</span>
                        </button>
                        <Link
                          href="/presets"
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          <span>管理模板</span>
                        </Link>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredInstances.map((inst) => {
                  const isProvisioning = inst.status === 'provisioning';
                  const isFailed = inst.status === 'failed';
                  const isCancelling = cancellingNames.has(inst.sessionName);
                  const isRetrying = retryingNames.has(inst.sessionName);
                  const elapsedSec = inst.creationStartedAt
                    ? Math.max(
                        0,
                        Math.floor(
                          (nowMs - new Date(inst.creationStartedAt).getTime()) /
                            1000,
                        ),
                      )
                    : null;

                  return (
                    <tr
                      key={`${inst.sessionName}-${inst.endpoint}`}
                      className={
                        isProvisioning
                          ? 'bg-sky-50/40 hover:bg-sky-50/70'
                          : isFailed
                            ? 'bg-rose-50/40 hover:bg-rose-50/70'
                            : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono font-semibold text-slate-900">
                          <span>
                            {inst.sessionName === '?'
                              ? '未命名会话（服务端）'
                              : inst.sessionName}
                          </span>
                          {inst.sessionName === '?' &&
                            !isProvisioning &&
                            !isFailed && (
                              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-sans text-[10px] font-medium text-indigo-700">
                                网页端 / 未接管
                              </span>
                            )}
                        </div>
                        {isProvisioning ? (
                          <div className="mt-0.5 text-[11px] text-sky-700">
                            {elapsedSec !== null ? `已等待 ${elapsedSec}s · ` : ''}
                            {inst.creationMessage ?? '正在向 Colab 申请 VM 实例…'}
                          </div>
                        ) : isFailed ? (
                          <div className="mt-0.5 text-[11px] text-rose-600">
                            {inst.creationError ?? '创建失败，请移除后重试'}
                          </div>
                        ) : (
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {inst.endpoint}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {isProvisioning ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-medium text-sky-800">
                            <RefreshCw className="h-3 w-3 animate-spin" />
                            <span>正在创建</span>
                          </span>
                        ) : isFailed ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-medium text-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            <span>创建失败</span>
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase ${
                              inst.status === 'busy'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                inst.status === 'busy'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                            {inst.status}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                            {formatHardwareLabel(inst)}
                          </span>
                          {inst.highMem && (
                            <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                              High-RAM
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-[11px] text-slate-500">
                        {isProvisioning
                          ? '后台创建中…'
                          : isFailed
                            ? '创建失败'
                            : (inst.lastExecution ?? '—')}
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {isProvisioning ? (
                            <button
                              type="button"
                              disabled={isCancelling}
                              onClick={() =>
                                void handleCancelCreation(inst.sessionName)
                              }
                              className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>{isCancelling ? '取消中…' : '取消创建'}</span>
                            </button>
                          ) : isFailed ? (
                            <>
                              {inst.highMem && (
                                <button
                                  type="button"
                                  disabled={isRetrying || isCancelling}
                                  onClick={() =>
                                    void handleRetryCreation(inst, {
                                      disableHighMem: true,
                                    })
                                  }
                                  className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`}
                                  />
                                  <span>去 High-RAM 重试</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isRetrying || isCancelling}
                                onClick={() => void handleRetryCreation(inst)}
                                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`}
                                />
                                <span>重试</span>
                              </button>
                              {inst.rawDetails && (
                                <button
                                  type="button"
                                  onClick={() => setDetailInstance(inst)}
                                  className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>日志</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isCancelling || isRetrying}
                                onClick={() =>
                                  void handleCancelCreation(inst.sessionName)
                                }
                                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>{isCancelling ? '移除中…' : '移除'}</span>
                              </button>
                            </>
                          ) : (
                            <>
                              {inst.sessionName === '?' ? (
                                <button
                                  type="button"
                                  onClick={() => setAdoptInstance(inst)}
                                  className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                                >
                                  <Link2 className="h-3.5 w-3.5" />
                                  <span>接管实例</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setAdoptInstance(inst)}
                                  className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                                >
                                  <Wrench className="h-3.5 w-3.5" />
                                  <span>配置环境</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDetailInstance(inst)}
                                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>详情</span>
                              </button>
                              {inst.sessionName !== '?' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setGcpSessionInput(inst.sessionName)
                                  }
                                  className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>GCP 授权</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openStopModal(inst)}
                                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>销毁</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Session-level GCP Auth Tool */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                会话级 GCP 服务授权
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              为指定运行中 Colab VM 授权访问 BigQuery、GCS 等 Google Cloud 服务。因需远端内核交互审批，本工具会校验环境并生成安全的本地终端命令。
            </p>
          </div>
        </div>

        <form
          onSubmit={handleGcpAuth}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            value={gcpSessionInput}
            onChange={(e) => setGcpSessionInput(e.target.value)}
            placeholder="输入会话名（留空默认针对单活跃会话，如 dev-t4）"
            disabled={!isAuthenticated}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={!isAuthenticated || gcpSubmitting}
            className="btn-press inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{gcpSubmitting ? '校验中…' : '生成授权指引'}</span>
          </button>
        </form>

        {gcpResult && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="min-w-0 space-y-1">
              <div className="font-medium text-slate-800">
                {gcpResult.message}
              </div>
              <code className="inline-block rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-900 ring-1 ring-slate-200">
                {gcpResult.command}
              </code>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCommand(gcpResult.command)}
              className="btn-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {copiedCmd ? (
                <>
                  <Check key="check" className="copy-icon-pop h-3.5 w-3.5 text-emerald-600" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy key="copy" className="copy-icon-pop h-3.5 w-3.5" />
                  <span>复制命令</span>
                </>
              )}
            </button>
          </div>
        )}
      </section>

      <AdoptInstanceModal
        instance={adoptInstance}
        onClose={() => setAdoptInstance(null)}
      />

      <InstanceDetailModal
        instance={detailInstance}
        onClose={() => setDetailInstance(null)}
      />
    </div>
  );
}
