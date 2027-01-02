'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { countActiveInstances } from '@/lib/instance-format';
import {
  Bot,
  Clapperboard,
  Film,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Server,
  Settings2,
  Terminal,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';

export function Sidebar() {
  const pathname = usePathname();
  const {
    cliStatus,
    authStatus,
    usage,
    instances,
    presets,
    openCliDrawer,
    openLoginModal,
    openLogoutModal,
  } = useConsole();

  const isMock = cliStatus?.mode === 'mock';
  const visibleActiveCount = countActiveInstances(instances);
  const activeCount: number | null =
    authStatus?.status === 'authenticated'
      ? visibleActiveCount > 0
        ? visibleActiveCount
        : (usage?.activeAssignments ?? 0)
      : null;

  const navItems = [
    {
      href: '/',
      label: '总览',
      icon: LayoutDashboard,
      badge: null,
      highlightBadge: false,
    },
    {
      href: '/instances',
      label: '实例管理',
      icon: Server,
      badge: activeCount !== null ? String(activeCount) : null,
      highlightBadge: activeCount !== null && activeCount > 0,
    },
    {
      href: '/studio',
      label: '创作工坊',
      icon: Clapperboard,
      badge: 'BETA',
      highlightBadge: false,
    },
    {
      href: '/director',
      label: '导演工作台',
      icon: Film,
      badge: '3D',
      highlightBadge: false,
    },
    {
      href: '/llm',
      label: 'LLM API',
      icon: Bot,
      badge: 'API',
      highlightBadge: false,
    },
    {
      href: '/presets',
      label: '模板配置',
      icon: Layers,
      badge: String(presets.length),
      highlightBadge: false,
    },
  ];

  const cliState = (() => {
    if (!cliStatus) {
      return {
        dotClass: 'bg-slate-400',
        label: 'CLI 检测中…',
        subLabel: '正在探测本地可执行文件',
      };
    }
    if (cliStatus.status === 'ready') {
      return {
        dotClass: 'bg-emerald-500',
        label: `CLI ${cliStatus.version ? `v${cliStatus.version}` : '已就绪'}`,
        subLabel: cliStatus.mode === 'mock' ? '模拟适配器' : '点击查看诊断与路径',
      };
    }
    if (cliStatus.status === 'missing') {
      return {
        dotClass: 'bg-rose-500',
        label: 'CLI 未安装',
        subLabel: '点击配置路径或安装指引',
      };
    }
    return {
      dotClass: 'bg-amber-500',
      label: 'CLI 状态异常',
      subLabel: '点击排查错误详情',
    };
  })();

  const isAuthenticated = authStatus?.status === 'authenticated';
  const isExpired = authStatus?.status === 'expired';
  const cliReady = cliStatus?.status === 'ready';

  return (
    <aside className="hidden lg:fixed lg:inset-y-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
      <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-2xs">
          <Terminal className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
              Colab Dashboard
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
              127.0.0.1
            </span>
            {isMock && (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                <FlaskConical className="h-2.5 w-2.5" />
                MOCK
              </span>
            )}
          </div>
        </div>
      </div>

      <nav aria-label="主导航" className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge !== null && (
                <span
                  className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    active
                      ? 'bg-white/20 text-white'
                      : item.highlightBadge
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-slate-200 p-3">
        <button
          type="button"
          onClick={openCliDrawer}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:bg-slate-100"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${cliState.dotClass}`}
              />
              <span className="truncate text-xs font-semibold text-slate-800">
                {cliState.label}
              </span>
            </div>
            <p className="mt-0.5 truncate pl-4 text-[11px] text-slate-500">
              {cliState.subLabel}
            </p>
          </div>
          <Settings2 className="h-4 w-4 shrink-0 text-slate-500" />
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isAuthenticated
                    ? 'bg-emerald-500'
                    : isExpired
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                }`}
              />
              <span
                title={authStatus?.accountHint ?? undefined}
                className="truncate text-xs font-medium text-slate-800"
              >
                {isAuthenticated
                  ? authStatus.accountHint ?? '已认证账号'
                  : isExpired
                    ? '登录凭据已过期'
                    : authStatus?.status === 'cli_unavailable'
                      ? '等待 CLI 就绪'
                      : '未登录 Colab'}
              </span>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[11px] text-slate-500">
              {isAuthenticated && authStatus?.authProvider
                ? `${authStatus.authProvider}${authStatus.expiresIn ? ` · ${authStatus.expiresIn}` : ''}`
                : 'OAuth2 密钥环'}
            </span>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={openLogoutModal}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-3 w-3" />
                <span>退出</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openLoginModal}
                disabled={!cliReady}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <LogIn className="h-3 w-3" />
                <span>{isExpired ? '重登' : '登录'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
