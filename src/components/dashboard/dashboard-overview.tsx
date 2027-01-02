'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Cpu,
  CreditCard,
  ExternalLink,
  Flame,
  Gauge,
  KeyRound,
  Layers,
  LogIn,
  Play,
  Plus,
  RefreshCw,
  Server,
  Settings2,
  SlidersHorizontal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { ApiClientError, formatLocalTime } from '@/lib/api-client';
import { countActiveInstances, formatHardwareLabel } from '@/lib/instance-format';

export function DashboardOverview() {
  const {
    cliStatus,
    authStatus,
    usage,
    usageError,
    instances,
    presets,
    usageLoading,
    billingLoading,
    billingUrl,
    refreshUsage,
    openBilling,
    openCliDrawer,
    openLoginModal,
    openLogoutModal,
    openLaunchModal,
    openDeploymentGuide,
    openStopModal,
    cancelInstanceCreation,
    retryInstanceCreation,
    notify,
  } = useConsole();

  const cliReady = cliStatus?.status === 'ready';
  const isAuthenticated = authStatus?.status === 'authenticated';
  const canQueryUsage = cliReady && isAuthenticated;

  const liveInstances = instances.filter(
    (inst) => inst.status !== 'provisioning' && inst.status !== 'failed',
  );
  const provisioningCount = instances.filter(
    (inst) => inst.status === 'provisioning',
  ).length;

  const estimatedHoursLeft =
    usage?.remainingUnits !== null &&
    usage?.remainingUnits !== undefined &&
    usage.burnRatePerHour !== null &&
    usage.burnRatePerHour > 0
      ? usage.remainingUnits / usage.burnRatePerHour
      : null;

  const visibleActiveCount = countActiveInstances(instances);
  const activeCount = canQueryUsage
    ? visibleActiveCount > 0
      ? visibleActiveCount
      : (usage?.activeAssignments ?? 0)
    : null;

  const hardwareSummary = (() => {
    if (!canQueryUsage) return '登录后同步活跃算力资源';
    if (liveInstances.length === 0) {
      return provisioningCount > 0
        ? `有 ${provisioningCount} 台正在创建`
        : '当前无运行中运行时';
    }
    const counts = new Map<string, number>();
    for (const inst of liveInstances) {
      const key =
        inst.acceleratorType === 'cpu'
          ? 'CPU'
          : (inst.acceleratorModel ?? inst.acceleratorType.toUpperCase());
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([k, v]) => `${v}× ${k}`)
      .join(' · ');
  })();

  const quickPresets = presets.filter((p) => p.pinned).slice(0, 5);
  const displayPresets =
    quickPresets.length > 0 ? quickPresets : presets.slice(0, 5);

  return (
    <div className="space-y-6">
      {!cliReady && cliStatus && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-xs text-amber-900">
          <div className="space-y-0.5">
            <p className="font-semibold">
              {cliStatus.status === 'missing'
                ? '尚未检测到本地 Colab CLI 可执行文件'
                : '本地 Colab CLI 状态异常'}
            </p>
            <p className="text-amber-800">
              {cliStatus.error ?? '请检查安装状态或配置自定义可执行文件路径。'}
            </p>
          </div>
          <button
            type="button"
            onClick={openCliDrawer}
            className="btn-press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>打开 CLI 诊断</span>
          </button>
        </div>
      )}

      {cliReady && authStatus && !isAuthenticated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4 text-xs text-sky-900">
          <div className="space-y-0.5">
            <p className="font-semibold">
              {authStatus.status === 'expired'
                ? 'Google Colab 认证凭据已过期'
                : '当前尚未登录 Google Colab'}
            </p>
            <p className="text-sky-800">
              完成 OAuth 授权登录后即可查看实时算力积分余额与云端运行实例（未登录时不会显示伪造的 0 积分）。
            </p>
          </div>
          <button
            type="button"
            onClick={openLoginModal}
            className="btn-press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>
              {authStatus.status === 'expired' ? '重新认证' : '登录 Google Colab'}
            </span>
          </button>
        </div>
      )}

      {/* Row 1: 4-Column KPI Grid */}
      <section
        aria-label="核心指标"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                剩余算力积分
              </span>
              <Gauge className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
                {canQueryUsage && usage?.remainingUnits !== null && usage !== null
                  ? usage.remainingUnits.toFixed(2)
                  : '—'}
              </span>
              <span className="text-xs font-medium text-slate-500">CU</span>
            </div>
            {usage?.planLabel && (
              <span className="mt-1.5 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                {usage.planLabel}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => void openBilling()}
              disabled={billingLoading || !cliReady}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-700 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>{billingLoading ? '打开中…' : '管理订阅 / 充值'}</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshUsage()}
              disabled={usageLoading || !canQueryUsage}
              title="刷新积分"
              className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RefreshCw
                className={`h-3 w-3 ${usageLoading ? 'animate-spin' : ''}`}
              />
              <span>刷新</span>
            </button>
          </div>
          {billingUrl && (
            <a
              href={billingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
            >
              <span>打开 Colab 充值页面</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                当前消耗速率
              </span>
              <Flame className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
                {canQueryUsage && usage?.burnRatePerHour !== null && usage !== null
                  ? usage.burnRatePerHour.toFixed(2)
                  : '—'}
              </span>
              <span className="text-xs font-medium text-slate-500">CU / hr</span>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            {!canQueryUsage ? (
              <span>登录后显示实时消耗速率</span>
            ) : estimatedHoursLeft !== null ? (
              <span className="tabular-nums font-medium text-amber-700">
                按当前速率预计可用约 {estimatedHoursLeft.toFixed(1)} 小时
              </span>
            ) : (
              <span>当前无计费消耗</span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                运行中实例
              </span>
              <Server className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
                {activeCount !== null ? activeCount : '—'}
              </span>
              <span className="text-xs font-medium text-slate-500">台</span>
              {provisioningCount > 0 && (
                <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                  +{provisioningCount} 创建中
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-[11px] text-slate-500">
              {hardwareSummary}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
            <span className="tabular-nums text-[11px] text-slate-500">
              {usage?.checkedAt
                ? `更新于 ${formatLocalTime(usage.checkedAt)}`
                : '等待会话同步'}
            </span>
            <Link
              href="/instances"
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              <span>实例管理</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                认证与环境
              </span>
              <KeyRound className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  isAuthenticated ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span
                title={authStatus?.accountHint ?? undefined}
                className="truncate text-sm font-semibold text-slate-900"
              >
                {isAuthenticated
                  ? authStatus.accountHint ?? '已认证'
                  : authStatus?.status === 'expired'
                    ? '凭据已过期'
                    : '未登录'}
              </span>
            </div>
            <p className="mt-1 truncate font-mono text-[11px] text-slate-500">
              {cliStatus?.version
                ? `CLI v${cliStatus.version} · ${cliStatus.mode}`
                : '等待 CLI 就绪'}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={openCliDrawer}
              className="whitespace-nowrap text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              CLI 诊断
            </button>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={openLogoutModal}
                className="whitespace-nowrap text-xs font-medium text-rose-600 hover:text-rose-700"
              >
                退出登录
              </button>
            ) : (
              <button
                type="button"
                onClick={openLoginModal}
                disabled={!cliReady}
                className="whitespace-nowrap text-xs font-medium text-slate-900 hover:underline disabled:opacity-40"
              >
                立即登录
              </button>
            )}
          </div>
        </div>
      </section>

      {usageError && canQueryUsage && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-xs text-rose-700">
          {usageError.message}
        </div>
      )}

      {usage?.parseStatus === 'degraded' && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" />
            <span>算力输出格式存在差异，已降级展示脱敏摘要：</span>
          </div>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-white/80 p-3 font-mono text-[11px] text-slate-800">
            {usage.rawSummary || '（空输出）'}
          </pre>
        </div>
      )}

      {/* Row 2: 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Active Instances Quick View */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4.5 w-4.5 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                活跃实例速览
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {canQueryUsage && (
                <button
                  type="button"
                  onClick={() => openLaunchModal(null)}
                  className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新建实例</span>
                </button>
              )}
              <Link
                href="/instances"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <span>查看全部</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            实时汇总正在运行的 Colab VM 会话，支持快速销毁避免多余计费。
          </p>

          {!canQueryUsage ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
              完成 Colab 登录后将在此实时显示当前运行中实例。
            </div>
          ) : instances.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <Cpu className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-xs font-medium text-slate-800">
                当前没有正在运行的 Colab 实例
              </p>
              <p className="mt-1 text-xs text-slate-500">
                可以从右侧常用模板或上方「新建实例」快速启动一台运行时。
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {instances.map((inst) => {
                const isProvisioning = inst.status === 'provisioning';
                const isFailed = inst.status === 'failed';
                return (
                  <li
                    key={`${inst.sessionName}-${inst.endpoint}`}
                    className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                      isProvisioning
                        ? 'bg-sky-50/40'
                        : isFailed
                          ? 'bg-rose-50/40'
                          : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-mono text-xs font-semibold text-slate-900">
                          {inst.sessionName === '?'
                            ? `未命名 (${inst.endpoint})`
                            : inst.sessionName}
                        </span>
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
                          {formatHardwareLabel(inst)}
                        </span>
                        {inst.highMem && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                            High-RAM
                          </span>
                        )}
                        {isProvisioning ? (
                          <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800">
                            <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                            <span>正在创建</span>
                          </span>
                        ) : isFailed ? (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-800">
                            创建失败
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-emerald-700">
                            {inst.status}
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-0.5 truncate text-[11px] ${
                          isFailed
                            ? 'text-rose-600'
                            : isProvisioning
                              ? 'text-sky-700'
                              : 'font-mono text-slate-500'
                        }`}
                      >
                        {isProvisioning
                          ? (inst.creationMessage ?? '正在向 Colab 申请 VM 实例…')
                          : isFailed
                            ? (inst.creationError ?? '创建失败，请移除后重试')
                            : inst.endpoint}
                      </p>
                    </div>

                    {isProvisioning ? (
                      <button
                        type="button"
                        onClick={() =>
                          void cancelInstanceCreation(inst.sessionName).catch(
                            (err: unknown) =>
                              notify({
                                type: 'error',
                                message:
                                  err instanceof ApiClientError
                                    ? err.message
                                    : '取消创建任务失败',
                              }),
                          )
                        }
                        className="btn-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>取消</span>
                      </button>
                    ) : isFailed ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void retryInstanceCreation(
                              inst,
                              inst.highMem ? { disableHighMem: true } : undefined,
                            ).catch((err: unknown) =>
                              notify({
                                type: 'error',
                                message:
                                  err instanceof ApiClientError
                                    ? err.message
                                    : '重新创建实例失败',
                              }),
                            )
                          }
                          className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>{inst.highMem ? '去 High-RAM 重试' : '重试'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void cancelInstanceCreation(inst.sessionName).catch(
                              (err: unknown) =>
                                notify({
                                  type: 'error',
                                  message:
                                    err instanceof ApiClientError
                                      ? err.message
                                      : '移除失败记录失败',
                                }),
                            )
                          }
                          className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>移除</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openStopModal(inst)}
                        className="btn-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>销毁</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Quick Launch Presets */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4.5 w-4.5 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                常用配置模板
              </h2>
            </div>
            <Link
              href="/presets"
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>管理模板</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            基于置顶配置预设，微调会话名后即可快速创建实例。
          </p>

          <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {displayPresets.map((preset) => (
              <li
                key={preset.id}
                className="flex items-center justify-between gap-3 px-3.5 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-slate-900">
                      {preset.name}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700">
                      {formatHardwareLabel(preset)}
                    </span>
                    {preset.highMem && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                        High-RAM
                      </span>
                    )}
                    {preset.deployment && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                        部署
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {preset.description || '无附加说明'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {preset.deployment && (
                    <button
                      type="button"
                      onClick={() => openDeploymentGuide({ preset })}
                      title="配置与查看部署方案"
                      aria-label={`配置「${preset.name}」部署方案`}
                      className="btn-press inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canQueryUsage}
                    onClick={() => openLaunchModal(preset)}
                    className="btn-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Play className="h-3 w-3" />
                    <span>启动</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
