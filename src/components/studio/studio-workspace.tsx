'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clapperboard, ImageIcon, Layers, RefreshCw, Shirt } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type {
  PublicStudioJob,
  StudioCatalogResponse,
  StudioModality,
  StudioModelId,
  StudioRuntimeSnapshot,
} from '@/lib/schemas/studio';
import { useConsole } from '@/components/console-provider';
import {
  CharacterStudioForm,
  type CharacterStudioFormDraft,
  createDefaultCharacterStudioDraft,
} from '@/components/studio/forms/character-studio-form';
import {
  createDefaultMiniMaxH3Draft,
  MiniMaxH3Form,
  type MiniMaxH3FormDraft,
} from '@/components/studio/forms/minimax-h3-form';
import {
  createDefaultMiniMaxH3ImageDraft,
  MiniMaxH3ImageForm,
  type MiniMaxH3ImageFormDraft,
} from '@/components/studio/forms/minimax-h3-image-form';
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
  const [imageDraft, setImageDraft] = useState<MiniMaxH3ImageFormDraft>(() =>
    createDefaultMiniMaxH3ImageDraft(),
  );
  const [characterDraft, setCharacterDraft] =
    useState<CharacterStudioFormDraft>(() =>
      createDefaultCharacterStudioDraft(),
    );

  const searchParams = useSearchParams();
  const appliedSessionParamRef = useRef<string | null>(null);
  const [requestedSession, setRequestedSession] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const loadError = catalogError ?? jobsError;
  const hasLoadedJobsOnceRef = useRef(false);

  useEffect(() => {
    const mod = searchParams.get('modality');
    if (mod === 'image' || mod === 'video' || mod === 'character') {
      setActiveModality(mod);
    }
    const sess = searchParams.get('session');
    if (sess) {
      setRequestedSession(sess);
    }
  }, [searchParams]);

  const readyInstances = useMemo(
    () =>
      instances.filter(
        (item) =>
          item.sessionName !== '?' &&
          item.status !== 'provisioning' &&
          item.status !== 'failed',
      ),
    [instances],
  );

  // Pick URL ?session= once when available, otherwise first GPU instance.
  useEffect(() => {
    if (!requestedSession) return;
    if (appliedSessionParamRef.current === requestedSession) return;
    if (readyInstances.some((item) => item.sessionName === requestedSession)) {
      appliedSessionParamRef.current = requestedSession;
      setSelectedSession(requestedSession);
    }
  }, [readyInstances, requestedSession]);

  const preferredSession = useMemo(() => {
    if (readyInstances.length === 0) return null;
    if (
      selectedSession &&
      readyInstances.some((item) => item.sessionName === selectedSession)
    ) {
      return selectedSession;
    }
    const gpuInst = readyInstances.find((item) => item.acceleratorType === 'gpu');
    return (gpuInst ?? readyInstances[0]).sessionName;
  }, [readyInstances, selectedSession]);

  useEffect(() => {
    if (preferredSession !== selectedSession) {
      setSelectedSession(preferredSession);
    }
  }, [preferredSession, selectedSession]);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await apiRequest<StudioCatalogResponse>('/api/studio/catalog');
      setCatalog(res);
      setCatalogError(null);
    } catch (err) {
      setCatalogError(
        err instanceof ApiClientError ? err.message : '加载创作工坊目录失败',
      );
    }
  }, []);

  const runtimeSeqRef = useRef(0);
  const refreshRuntime = useCallback(async (session?: string | null) => {
    const seq = ++runtimeSeqRef.current;
    try {
      const target = session === undefined ? preferredSession : session;
      const query = target
        ? `?sessionName=${encodeURIComponent(target)}`
        : '';
      const res = await apiRequest<StudioRuntimeSnapshot>(
        `/api/studio/runtime${query}`,
      );
      if (seq !== runtimeSeqRef.current) return;
      setRuntime(res);
    } catch {
      // keep background runtime polling quiet
    }
  }, [preferredSession]);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await apiRequest<PublicStudioJob[]>('/api/studio/jobs');
      hasLoadedJobsOnceRef.current = true;
      setJobs(res);
      setJobsError(null);
    } catch (err) {
      if (!hasLoadedJobsOnceRef.current) {
        setJobsError(
          err instanceof ApiClientError ? err.message : '加载任务列表失败，请重试',
        );
      }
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
      if (document.hidden) return;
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
    readyInstances.find((item) => item.sessionName === preferredSession) ?? null;

  const handleReuseParams = (job: PublicStudioJob) => {
    const assetById = new Map(job.inputAssets.map((a) => [a.id, a]));
    setActiveModality(job.modality);
    if (job.params.modelId === 'qwen-image-edit-2511') {
      const p = job.params;
      setCharacterDraft((prev) => ({
        ...prev,
        engine: 'qwen-image-edit-2511',
        task: p.mode,
        prompt: p.prompt,
        width: p.width,
        height: p.height,
        steps: p.steps,
        cfg: p.cfg,
        shift: p.shift,
        attentionMode: p.attentionMode,
        seedText: typeof p.seed === 'number' ? String(p.seed) : '',
        refAssets: p.refAssetIds
          .map((id) => assetById.get(id))
          .filter((a): a is NonNullable<typeof a> => Boolean(a)),
        qwenLoras: p.loras,
      }));
    } else if (job.params.modelId === 'minimax-h3-image') {
      const p = job.params;
      if (job.modality === 'character') {
        setCharacterDraft((prev) => ({
          ...prev,
          engine: 'minimax-h3-image',
          task: p.characterTask ?? 'outfit-swap',
          prompt: p.prompt,
          width: p.width,
          height: p.height,
          steps: p.steps,
          shift: p.shift,
          attentionMode: p.attentionMode,
          seedText: typeof p.seed === 'number' ? String(p.seed) : '',
          refAssets: p.refAssetIds
            .map((id) => assetById.get(id))
            .filter((a): a is NonNullable<typeof a> => Boolean(a)),
          minimaxLoras: p.loras ?? [],
        }));
      } else {
        setImageDraft({
          mode: p.mode,
          prompt: p.prompt,
          width: p.width,
          height: p.height,
          steps: p.steps,
          shift: p.shift,
          attentionMode: p.attentionMode,
          seedText: typeof p.seed === 'number' ? String(p.seed) : '',
          refAssets: p.refAssetIds
            .map((id) => assetById.get(id))
            .filter((a): a is NonNullable<typeof a> => Boolean(a)),
        });
      }
    } else {
      const p = job.params;
      setDraft({
        mode: p.mode,
        prompt: p.prompt,
        width: p.width,
        height: p.height,
        length: p.length,
        turboMode: p.turboMode,
        attentionMode: p.attentionMode,
        refImageSize: p.refImageSize,
        seedText: typeof p.seed === 'number' ? String(p.seed) : '',
        cfg: p.cfg,
        refAssets: p.refAssetIds
          .map((id) => assetById.get(id))
          .filter((a): a is NonNullable<typeof a> => Boolean(a)),
        refVideoAssets: (p.refVideoAssetIds ?? [])
          .map((id) => assetById.get(id))
          .filter((a): a is NonNullable<typeof a> => Boolean(a)),
        keepRefVideoAudio: Boolean(p.keepRefVideoAudio),
        enableCharacterSwapLora: Boolean(p.enableCharacterSwapLora),
        characterSwapLoraStrength: p.characterSwapLoraStrength ?? 1.0,
        firstFrameAsset: p.firstFrameAssetId
          ? (assetById.get(p.firstFrameAssetId) ?? null)
          : null,
        lastFrameAsset: p.lastFrameAssetId
          ? (assetById.get(p.lastFrameAssetId) ?? null)
          : null,
      });
    }
    notify({ type: 'success', message: '已将历史任务参数与参考素材填入左侧表单。' });
  };

  const activeModelId: StudioModelId =
    activeModality === 'video'
      ? 'minimax-h3'
      : activeModality === 'image'
        ? 'minimax-h3-image'
        : characterDraft.engine;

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
      status: 'ready' as const,
      description: 'MiniMax-H3-Image 4K 生图与多图编辑',
      defaultModelId: 'minimax-h3-image' as const,
    },
    {
      modality: 'character' as const,
      label: '换人 / 换装 / 一致性',
      status: 'ready' as const,
      description: 'Qwen-Image-Edit-2511 + MiniMax-H3-Image 双引擎专项工作台',
      defaultModelId: 'qwen-image-edit-2511' as const,
    },
  ];

  return (
    <div className="space-y-5">
      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => {
              setCatalogError(null);
              setJobsError(null);
              void refreshCatalog();
              void refreshJobs();
              void refreshRuntime(preferredSession);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="h-3 w-3" />
            重试
          </button>
        </div>
      ) : null}
      {/* Top Modality Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          {workspaces.map((ws) => {
            const active = activeModality === ws.modality;
            const Icon =
              ws.modality === 'video'
                ? Clapperboard
                : ws.modality === 'image'
                  ? ImageIcon
                  : Shirt;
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
                  {ws.status === 'ready'
                    ? ws.defaultModelId === 'qwen-image-edit-2511'
                      ? 'Qwen-2511 / H3'
                      : ws.defaultModelId === 'minimax-h3-image'
                        ? 'MiniMax-H3-Image'
                        : 'MiniMax-H3'
                    : '扩展位'}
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
        activeModelId={activeModelId}
        instances={readyInstances}
        selectedSession={preferredSession}
        onSelectSession={(name) => setSelectedSession(name)}
        runtime={runtime}
        onRefreshRuntime={refreshRuntime}
        presets={presets}
      />

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5">
          {activeModality === 'character' ? (
            <CharacterStudioForm
              draft={characterDraft}
              onChange={setCharacterDraft}
              sessionName={preferredSession}
              gpuModel={selectedInstance?.acceleratorModel ?? null}
              comfyReady={Boolean(runtime?.comfyReady)}
              isMock={cliStatus?.mode === 'mock'}
              availableLoras={runtime?.availableModels?.loras ?? []}
              onJobCreated={(created) => {
                setJobs((prev) => [
                  created,
                  ...prev.filter((item) => item.id !== created.id),
                ]);
              }}
            />
          ) : activeModality === 'image' ? (
            <MiniMaxH3ImageForm
              draft={imageDraft}
              onChange={setImageDraft}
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
          ) : (
            <MiniMaxH3Form
              draft={draft}
              onChange={setDraft}
              sessionName={preferredSession}
              gpuModel={selectedInstance?.acceleratorModel ?? null}
              comfyReady={Boolean(runtime?.comfyReady)}
              isMock={cliStatus?.mode === 'mock'}
              availableLoras={runtime?.availableModels?.loras ?? []}
              onJobCreated={(created) => {
                setJobs((prev) => [
                  created,
                  ...prev.filter((item) => item.id !== created.id),
                ]);
              }}
            />
          )}
        </div>

        <div className="lg:col-span-7">
          <StudioGallery
            jobs={jobs}
            onRefreshJobs={refreshJobs}
            onReuseParams={handleReuseParams}
          />
        </div>
      </div>
    </div>
  );
}
