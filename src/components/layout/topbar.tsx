'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  Terminal,
  UserCheck,
  UserX,
} from 'lucide-react';
import { countActiveInstances } from '@/lib/instance-format';
import { useConsole } from '@/components/console-provider';

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  '/': {
    title: '总览',
    subtitle: '查看剩余算力积分、消耗速率与当前运行时概览',
  },
  '/instances': {
    title: '实例管理',
    subtitle: '监控活跃 Colab 运行时、生成会话授权指引并安全销毁实例',
  },
  '/studio': {
    title: '创作工坊',
    subtitle: '统一多模态生成工作台：视频生成、4K 生图与换人/换装/一致性专项工作台',
  },
  '/director': {
    title: '导演工作台',
    subtitle: '打开本地视频项目，3D 预演布景与机位截帧，联动 MiniMax-H3 与 MCP 生图/视频工作流',
  },
  '/llm': {
    title: 'LLM API 网关',
    subtitle: '一键部署 Hugging Face GGUF 大模型至 Colab GPU，托管本机 127.0.0.1 OpenAI API 隧道',
  },
  '/presets': {
    title: '模板配置',
    subtitle: '管理常用硬件配置预设并快速启动新的 Colab 实例',
  },
};

export function Topbar() {
  const pathname = usePathname();
  const {
    cliStatus,
    authStatus,
    usage,
    instances,
    presets,
    isRefreshing,
    refreshAll,
    openCliDrawer,
    openLoginModal,
  } = useConsole();

  const meta = PAGE_META[pathname] ?? PAGE_META['/'];
  const isMock = cliStatus?.mode === 'mock';
  const visibleActiveCount = countActiveInstances(instances);
  const activeCount: number | null =
    authStatus?.status === 'authenticated'
      ? visibleActiveCount > 0
        ? visibleActiveCount
        : (usage?.activeAssignments ?? 0)
      : null;

  const mobileTabs = [
    { href: '/', label: '总览' },
    {
      href: '/instances',
      label: activeCount !== null ? `实例 (${activeCount})` : '实例管理',
    },
    { href: '/studio', label: '创作工坊' },
    { href: '/director', label: '导演台' },
    { href: '/llm', label: 'LLM API' },
    { href: '/presets', label: `模板 (${presets.length})` },
  ];

  const isWideLayout = pathname.startsWith('/director');

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div
        className={`mx-auto flex items-center justify-between gap-3 px-4 py-3 sm:px-6 ${
          isWideLayout ? 'max-w-[1600px]' : 'max-w-6xl'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white lg:hidden">
              <Terminal className="h-3.5 w-3.5" />
            </div>
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-900">
              {meta.title}
            </h1>
            {isMock && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                <FlaskConical className="h-3 w-3" />
                MOCK MODE
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {meta.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={openCliDrawer}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 lg:hidden"
          >
            <CheckCircle2
              className={`h-3.5 w-3.5 ${
                cliStatus?.status === 'ready'
                  ? 'text-emerald-600'
                  : 'text-rose-600'
              }`}
            />
            <span>
              {cliStatus?.version ? `v${cliStatus.version}` : 'CLI'}
            </span>
          </button>

          {authStatus?.status !== 'authenticated' ? (
            <button
              type="button"
              onClick={openLoginModal}
              disabled={cliStatus?.status !== 'ready'}
              className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 lg:hidden"
            >
              <UserX className="h-3.5 w-3.5" />
              <span>登录</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 lg:hidden">
              <UserCheck className="h-3.5 w-3.5" />
              <span>已登录</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={isRefreshing}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>{isRefreshing ? '刷新中…' : '全部刷新'}</span>
          </button>
        </div>
      </div>

      <nav
        aria-label="移动端模块切换"
        className="flex items-center gap-1 overflow-x-auto border-t border-slate-200/80 px-4 py-1.5 lg:hidden"
      >
        {mobileTabs.map((tab) => {
          const active =
            tab.href === '/'
              ? pathname === '/'
              : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
