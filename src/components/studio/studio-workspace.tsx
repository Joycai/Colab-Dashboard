'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clapperboard, ImageIcon, Layers, Sparkles } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import type {
  PublicStudioJob,
  StudioCatalogResponse,
  StudioModality,
  StudioRuntimeSnapshot,
} from '@/lib/schemas/studio';
import { useConsole } from '@/components/console-provider';
import {
  createDefaultMiniMaxH3Draft,
  MiniMaxH3Form,
  type MiniMaxH3FormDraft,
} from '@/components/studio/forms/minimax-h3-form';
import { RuntimeBar } from '@/components/studio/runtime-bar';
import { StudioGallery } from '@/components/studio/studio-gallery';

const ACTIVE_STATUSES = new Set([
  'queued',
  'uploading',
  'running',
  'downloading',
]);

export function StudioWorkspace() {
  const { cliStatus, instances, presets, notify } = useConsole();

  const [catalog, setCatalog] = useState<StudioCatalogResponse | null>(null);
  const [activeModality, setActiveModality] = useState<StudioModality>('video');
  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<StudioRuntimeSnapshot | null>(null);
  const [jobs, setJobs] = useState<PublicStudioJob[]>([]);
  const [draft, setDraft] = useState<MiniMaxH3FormDraft>(() =>
    createDefaultMiniMaxH3Draft(),
  );

  // Pick first GPU instance (or first active instance) automatically.
  const preferredSession = useMemo(() => {
    if (instances.length === 0) return null;
    if (
      selectedSession &&
      instances.some((item) => item.sessionName === selectedSession)
    ) {
      return selectedSession;
    }
    const gpuInst = instances.find((item) => item.acceleratorType === 'gpu');
    return (gpuInst ?? instances[0]).sessionName;
  }, [instances, selectedSession]);

  useEffect(() => {
    if (preferredSession !== selectedSession) {
      setSelectedSession(preferredSession);
    }
  }, [preferredSession, selectedSession]);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await apiRequest<StudioCatalogResponse>('/api/studio/catalog');
      setCatalog(res);
    } catch {
      // ignore initial catalog failure; workspace degrades gracefully
    }
  }, []);

  const refreshRuntime = useCallback(async (session?: string | null) => {
    try {
      const target = session === undefined ? preferredSession : session;
      const query = target
        ? `?sessionName=${encodeURIComponent(target)}`
        : '';
      const res = await apiRequest<StudioRuntimeSnapshot>(
        `/api/studio/runtime${query}`,
      );
      setRuntime(res);
    } catch {
      // ignore transient poll errors
    }
  }, [preferredSession]);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await apiRequest<PublicStudioJob[]>('/api/studio/jobs');
      setJobs(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    void refreshJobs();
  }, [refreshCatalog, refreshJobs]);

  useEffect(() => {
    void refreshRuntime(preferredSession);
  }, [preferredSession, refreshRuntime]);

  // Poll runtime while preparing.
  useEffect(() => {
    if (runtime?.prepareState !== 'preparing' || !preferredSession) {
      return;
    }
    const timer = setInterval(() => {
      void refreshRuntime(preferredSession);
    }, 2_000);
    return () => clearInterval(timer);
  }, [runtime?.prepareState, preferredSession, refreshRuntime]);

  // Poll active generation jobs.
  const hasActiveJobs = jobs.some((job) => ACTIVE_STATUSES.has(job.status));
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = setInterval(() => {
      void refreshJobs();
    }, 2_500);
    return () => clearInterval(timer);
  }, [hasActiveJobs, refreshJobs]);

  const selectedInstance =
    instances.find((item) => item.sessionName === preferredSession) ?? null;

  const handleReuseParams = (job: PublicStudioJob) => {
    const assetById = new Map(job.inputAssets.map((a) => [a.id, a]));
    setActiveModality(job.modality);
    setDraft({
      mode: job.params.mode,
      prompt: job.params.prompt,
      width: job.params.width,
      height: job.params.height,
      length: job.params.length,
      turboMode: job.params.turboMode,
      attentionMode: job.params.attentionMode,
      refImageSize: job.params.refImageSize,
      seedText:
        typeof job.params.seed === 'number' ? String(job.params.seed) : '',
      cfg: job.params.cfg,
      refAssets: job.params.refAssetIds
        .map((id) => assetById.get(id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a)),
      firstFrameAsset: job.params.firstFrameAssetId
        ? (assetById.get(job.params.firstFrameAssetId) ?? null)
        : null,
      lastFrameAsset: job.params.lastFrameAssetId
        ? (assetById.get(job.params.lastFrameAssetId) ?? null)
        : null,
    });
    notify({ type: 'success', message: '已将历史任务参数与参考图填入左侧表单。' });
  };

  const workspaces = catalog?.workspaces ?? [
    {
      modality: 'video' as const,
      label: '视频工作台',
      status: 'ready' as const,
      description: 'MiniMax-H3 音视频生成',
      defaultModelId: 'minimax-h3' as const,
    },
    {
      modality: 'image' as const,
      label: '图片工作台',
      status: 'planned' as const,
      description: '已预留多模态插件扩展槽位',
      defaultModelId: null,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Modality Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          {workspaces.map((ws) => {
            const active = activeModality === ws.modality;
            const Icon = ws.modality === 'video' ? Clapperboard : ImageIcon;
            return (
              <button
                key={ws.modality}
                type="button"
                onClick={() => setActiveModality(ws.modality)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{ws.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    ws.status === 'ready'
                      ? active
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-emerald-100 text-emerald-700'
                      : active
                        ? 'bg-white/20 text-slate-200'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {ws.status === 'ready' ? 'MiniMax-H3' : '扩展位'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Layers className="h-3.5 w-3.5" />
          <span>多模态插件化引擎 · 共享 ComfyUI 隧道与本地作品库</span>
        </div>
      </div>

      {/* Shared Colab Runtime & Tunnel Bar */}
      <RuntimeBar
        instances={instances}
        selectedSession={preferredSession}
        onSelectSession={(name) => setSelectedSession(name)}
        runtime={runtime}
        onRefreshRuntime={refreshRuntime}
        presets={presets}
      />

      {activeModality === 'image' ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-2xs">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
            <Sparkles className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            图片工作台已预留多模态插件扩展槽位
          </h2>
          <p className="mx-auto mt-1.5 max-w-xl text-xs leading-relaxed text-slate-500">
            当前创作工坊已抽象通用 ComfyUI 隧道管理器（127.0.0.1）、异步任务队列、本地 Range 媒体接口与画廊筛选；
            后续只需在模型注册表新增图片模型插件（如 FLUX / Qwen-Image / SDXL）及对应表单，即可无缝上线生图工作台。
          </p>
          <button
            type="button"
            onClick={() => setActiveModality('video')}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Clapperboard className="h-3.5 w-3.5" />
            <span>返回 MiniMax-H3 视频工作台</span>
          </button>
        </section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <MiniMaxH3Form
              draft={draft}
              onChange={setDraft}
              sessionName={preferredSession}
              gpuModel={selectedInstance?.acceleratorModel ?? null}
              comfyReady={Boolean(runtime?.comfyReady)}
              isMock={cliStatus?.mode === 'mock'}
              onJobCreated={(created) => {
                setJobs((prev) => [
                  created,
                  ...prev.filter((item) => item.id !== created.id),
                ]);
              }}
            />
          </div>

          <div className="lg:col-span-7">
            <StudioGallery
              jobs={jobs}
              onRefreshJobs={refreshJobs}
              onReuseParams={handleReuseParams}
            />
          </div>
        </div>
      )}
    </div>
  );
}
