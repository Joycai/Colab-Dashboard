'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  Clapperboard,
  FolderOpen,
  FolderSearch,
  Image as ImageIcon,
  Loader2,
  Plug,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type {
  BlenderCameraNote,
  BlenderStatus,
  ConvertBlendResult,
  DirectorProjectDetail,
  DirectorShotItem,
  DirectorWorkspaceState,
  ProjectPrevisModel,
  PublicMcpServerConfig,
} from '@/lib/schemas/director';
import type {
  PublicStudioAsset,
  PublicStudioJob,
  StudioRuntimeSnapshot,
} from '@/lib/schemas/studio';
import { useConsole } from '@/components/console-provider';
import { RuntimeBar } from '@/components/studio/runtime-bar';
import { GenerationPanel } from './generation-panel';
import { FlowRelayPanel } from './flow-relay-panel';
import { McpConfigModal } from './mcp-config-modal';
import type { ActivePrevisModel } from './previs-3d-stage';
import {
  ProjectAssetPanel,
  type SelectedReferenceItem,
} from './project-asset-panel';

const Previs3DStage = dynamic(
  () => import('./previs-3d-stage').then((m) => m.Previs3DStage),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[430px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-950 text-xs text-slate-400">
        正在初始化 Three.js 3D 预演视口…
      </div>
    ),
  },
);

const ACTIVE_JOB_STATUSES = new Set([
  'queued',
  'uploading',
  'running',
  'downloading',
]);

export function DirectorWorkspace() {
  const { instances, presets, notify } = useConsole();

  const [workspace, setWorkspace] = useState<DirectorWorkspaceState | null>(null);
  const [project, setProject] = useState<DirectorProjectDetail | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [openingProject, setOpeningProject] = useState(false);
  const [blenderStatus, setBlenderStatus] = useState<BlenderStatus | null>(null);

  const [runtimeOpen, setRuntimeOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<StudioRuntimeSnapshot | null>(null);

  const [centerTab, setCenterTab] = useState<'3d' | 'flow' | 'refs' | 'outputs'>('3d');
  const [externalEngineTab, setExternalEngineTab] = useState<{ nonce: number; tab: 'h3' | 'mcp' } | null>(null);
  const [activeModel, setActiveModel] = useState<ActivePrevisModel | null>(null);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [modelCameras, setModelCameras] = useState<BlenderCameraNote[]>([]);
  const [convertingModelRelPath, setConvertingModelRelPath] = useState<string | null>(null);
  const [standeeReq, setStandeeReq] = useState<{ nonce: number; label: string; imageUrl: string } | null>(null);
  const [mannequinReq, setMannequinReq] = useState<{ nonce: number; label: string; heightMeters: number } | null>(null);

  const [activeShotId, setActiveShotId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [refs, setRefs] = useState<SelectedReferenceItem[]>([]);
  const [firstFrame, setFirstFrame] = useState<SelectedReferenceItem | null>(null);
  const [lastFrame, setLastFrame] = useState<SelectedReferenceItem | null>(null);

  const [mcpServers, setMcpServers] = useState<PublicMcpServerConfig[]>([]);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);

  const [videoJobs, setVideoJobs] = useState<PublicStudioJob[]>([]);
  const autoSaveJobsRef = useRef<Map<string, { projectId: string; shotId?: string }>>(new Map());
  const archivedJobIdsRef = useRef<Set<string>>(new Set());
  const prevProjectIdRef = useRef<string | null>(null);
  const projectLoadSeqRef = useRef(0);
  const modelLoadSeqRef = useRef(0);

  const applyProjectDetail = useCallback((detail: DirectorProjectDetail, isExplicitOpen = false) => {
    const isSwitchingProject =
      prevProjectIdRef.current !== null && prevProjectIdRef.current !== detail.summary.id;
    prevProjectIdRef.current = detail.summary.id;

    setProject(detail);
    setPathInput(detail.summary.rootPath);
    if (isSwitchingProject) {
      setActiveModel(null);
      setActiveEntryId(null);
      setModelCameras([]);
      setActiveShotId(null);
      setRefs([]);
      setFirstFrame(null);
      setLastFrame(null);
      setPrompt('');
      setNegativePrompt(detail.styleBible.globalNegativePrompt || '');
    } else if (detail.styleBible.globalNegativePrompt) {
      setNegativePrompt((prev) =>
        isExplicitOpen ? detail.styleBible.globalNegativePrompt : prev || detail.styleBible.globalNegativePrompt,
      );
    }
  }, []);

  const readyInstances = useMemo(
    () =>
      instances.filter(
        (i) => i.sessionName !== '?' && i.status !== 'provisioning' && i.status !== 'failed',
      ),
    [instances],
  );

  useEffect(() => {
    if (readyInstances.length === 0) {
      setSelectedSession(null);
      return;
    }
    if (selectedSession && readyInstances.some((i) => i.sessionName === selectedSession)) {
      return;
    }
    const gpu = readyInstances.find((i) => i.acceleratorType === 'gpu');
    setSelectedSession((gpu ?? readyInstances[0]).sessionName);
  }, [readyInstances, selectedSession]);

  const refreshRuntime = useCallback(
    async (session?: string) => {
      const target = session ?? selectedSession;
      try {
        const q = target ? `?sessionName=${encodeURIComponent(target)}` : '';
        const res = await apiRequest<StudioRuntimeSnapshot>(`/api/studio/runtime${q}`);
        setRuntime(res);
      } catch {
        // ignore
      }
    },
    [selectedSession],
  );

  const refreshMcpServers = useCallback(async () => {
    try {
      const res = await apiRequest<PublicMcpServerConfig[]>('/api/director/mcp/servers');
      setMcpServers(res);
    } catch {
      // ignore
    }
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await apiRequest<PublicStudioJob[]>('/api/studio/jobs?modality=video');
      setVideoJobs(res);
    } catch {
      // ignore
    }
  }, []);

  const loadProjectById = useCallback(async (projectId: string) => {
    const seq = ++projectLoadSeqRef.current;
    setOpeningProject(true);
    try {
      const detail = await apiRequest<DirectorProjectDetail>(
        `/api/director/projects/${projectId}`,
      );
      if (seq !== projectLoadSeqRef.current) return;
      applyProjectDetail(detail, false);
    } catch (err) {
      if (seq !== projectLoadSeqRef.current) return;
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '加载项目失败',
      });
    } finally {
      if (seq === projectLoadSeqRef.current) {
        setOpeningProject(false);
      }
    }
  }, [applyProjectDetail, notify]);

  const openProjectByPath = useCallback(
    async (rootPath: string) => {
      if (!rootPath.trim()) return;
      const seq = ++projectLoadSeqRef.current;
      setOpeningProject(true);
      try {
        const detail = await apiRequest<DirectorProjectDetail>('/api/director/projects', {
          method: 'POST',
          body: JSON.stringify({ rootPath: rootPath.trim() }),
        });
        if (seq !== projectLoadSeqRef.current) return;
        applyProjectDetail(detail, true);
        const ws = await apiRequest<DirectorWorkspaceState>('/api/director/projects');
        if (seq !== projectLoadSeqRef.current) return;
        setWorkspace(ws);
        notify({
          type: 'success',
          message: `已打开项目「${detail.summary.name}」（角色 ${detail.stats.characterCount} / 场景 ${detail.stats.sceneCount} / 模型 ${detail.stats.modelCount}）`,
        });
      } catch (err) {
        if (seq !== projectLoadSeqRef.current) return;
        notify({
          type: 'error',
          message: err instanceof ApiClientError ? err.message : '打开项目目录失败',
        });
      } finally {
        if (seq === projectLoadSeqRef.current) {
          setOpeningProject(false);
        }
      }
    },
    [applyProjectDetail, notify],
  );

  // Initial load
  useEffect(() => {
    void (async () => {
      try {
        const [ws, bl] = await Promise.all([
          apiRequest<DirectorWorkspaceState>('/api/director/projects'),
          apiRequest<BlenderStatus>('/api/director/blender/status'),
        ]);
        setWorkspace(ws);
        setBlenderStatus(bl);
        if (ws.activeProjectId) {
          await loadProjectById(ws.activeProjectId);
        }
      } catch {
        // ignore
      }
    })();
    void refreshMcpServers();
    void refreshJobs();
  }, [loadProjectById, refreshJobs, refreshMcpServers]);

  useEffect(() => {
    void refreshRuntime(selectedSession ?? undefined);
  }, [refreshRuntime, selectedSession]);

  // Poll active H3 video jobs and auto-save succeeded ones to dailies/
  useEffect(() => {
    const hasActive = videoJobs.some((j) => ACTIVE_JOB_STATUSES.has(j.status));
    if (!hasActive) return;
    const timer = setInterval(() => {
      void refreshJobs();
    }, 3_000);
    return () => clearInterval(timer);
  }, [refreshJobs, videoJobs]);

  useEffect(() => {
    for (const job of videoJobs) {
      const target = autoSaveJobsRef.current.get(job.id);
      if (
        job.status === 'succeeded' &&
        target &&
        !archivedJobIdsRef.current.has(job.id) &&
        job.outputAssets.length > 0
      ) {
        archivedJobIdsRef.current.add(job.id);
        void (async () => {
          let savedCount = 0;
          let failedCount = 0;
          for (const asset of job.outputAssets) {
            try {
              await apiRequest(`/api/director/projects/${target.projectId}/save-daily`, {
                method: 'POST',
                body: JSON.stringify({
                  assetId: asset.id,
                  shotId: target.shotId,
                  label: 'h3',
                }),
              });
              savedCount += 1;
            } catch {
              failedCount += 1;
            }
          }
          if (savedCount > 0 && prevProjectIdRef.current === target.projectId) {
            await loadProjectById(target.projectId);
          }
          if (failedCount === 0 && savedCount > 0) {
            notify({ type: 'success', message: 'H3 视频已自动归档至 05_outputs/dailies/' });
          } else if (savedCount > 0) {
            notify({
              type: 'error',
              message: `H3 视频部分归档成功（成功 ${savedCount}，失败 ${failedCount}）`,
            });
          } else if (failedCount > 0) {
            archivedJobIdsRef.current.delete(job.id);
            notify({
              type: 'error',
              message: 'H3 视频自动归档失败，请检查项目目录或稍后手动归档',
            });
          }
        })();
      }
    }
  }, [loadProjectById, notify, videoJobs]);

  const handlePickFolder = async () => {
    try {
      if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const picked = await open({
          directory: true,
          multiple: false,
          title: '选择视频项目工作目录',
        });
        if (typeof picked === 'string' && picked.trim()) {
          const normalized = picked.trim().replace(/\/+$/, '');
          setPathInput(normalized);
          await openProjectByPath(normalized);
        }
        return;
      }

      const res = await apiRequest<{ path: string }>(
        '/api/director/projects/pick-folder',
        { method: 'POST' },
      );
      setPathInput(res.path);
      await openProjectByPath(res.path);
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '未选择目录',
      });
    }
  };

  const handleLoadModel = async (model: ProjectPrevisModel, entryId: string) => {
    if (!project) return;
    const seq = ++modelLoadSeqRef.current;
    setCenterTab('3d');
    setActiveEntryId(entryId);
    if (model.format !== 'blend') {
      setConvertingModelRelPath(null);
      setActiveModel({
        name: model.name,
        url: model.url,
        format: model.format,
        sourceRelPath: model.relPath,
      });
      const entry = project.previs3d.find((e) => e.id === entryId);
      setModelCameras(entry?.cameras ?? []);
      return;
    }

    setConvertingModelRelPath(model.relPath);
    try {
      const res = await apiRequest<ConvertBlendResult>(
        `/api/director/projects/${project.summary.id}/previs/convert-blend`,
        {
          method: 'POST',
          body: JSON.stringify({ relPath: model.relPath }),
        },
      );
      if (seq !== modelLoadSeqRef.current) return;
      setActiveModel({
        name: `${model.name} (GLB)`,
        url: res.glbUrl,
        format: 'glb',
        sourceRelPath: model.relPath,
      });
      const entry = project.previs3d.find((e) => e.id === entryId);
      setModelCameras([...(entry?.cameras ?? []), ...res.cameras]);
      notify({
        type: 'success',
        message: res.cached
          ? `已从本地缓存加载 ${model.name}`
          : `Blender 已将 ${model.name} 转换为 GLB 并载入视口`,
      });
    } catch (err) {
      if (seq !== modelLoadSeqRef.current) return;
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '转换 .blend 文件失败',
      });
    } finally {
      if (seq === modelLoadSeqRef.current) {
        setConvertingModelRelPath(null);
      }
    }
  };

  const handleSnapshot = async (
    dataUrl: string,
    target: 'ref' | 'firstFrame' | 'saveRender',
  ) => {
    if (!project) {
      notify({ type: 'error', message: '请先打开视频项目' });
      return;
    }
    const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
    const filename = `previs_${activeShotId || activeEntryId || 'stage'}_${stamp}.png`;
    const saveSubdir =
      target === 'saveRender'
        ? activeShotId
          ? `03_previs_3d/shots/${activeShotId}/renders`
          : activeEntryId
            ? `03_previs_3d/scenes/${activeEntryId}/renders`
            : '03_previs_3d/scenes/snapshots/renders'
        : undefined;

    try {
      const res = await apiRequest<{
        asset: PublicStudioAsset;
        savedProjectRelPath: string | null;
      }>(`/api/director/projects/${project.summary.id}/stage-asset`, {
        method: 'POST',
        body: JSON.stringify({
          source: 'previs_snapshot',
          dataUrl,
          filename,
          saveToProjectSubdir: saveSubdir,
        }),
      });
      const item: SelectedReferenceItem = {
        key: `studio:${res.asset.id}`,
        label: `3D截帧 · ${filename}`,
        url: res.asset.url,
        source: { type: 'studio_asset', assetId: res.asset.id },
      };
      if (target === 'ref') {
        setRefs((prev) => [...prev, item]);
        notify({ type: 'success', message: '3D 预演截帧已加入参考图' });
      } else if (target === 'firstFrame') {
        setFirstFrame(item);
        notify({ type: 'success', message: '3D 预演截帧已设为 H3 首帧' });
      } else {
        await loadProjectById(project.summary.id);
        notify({
          type: 'success',
          message: `截帧已保存至 ${res.savedProjectRelPath ?? 'renders/'}`,
        });
      }
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '保存截帧失败',
      });
    }
  };

  const handleSaveCustomCamera = async (cam: BlenderCameraNote) => {
    if (!project) return;
    const nextCams = [...project.customCameras, cam];
    setProject({ ...project, customCameras: nextCams });
    try {
      await apiRequest(`/api/director/projects/${project.summary.id}/state`, {
        method: 'PUT',
        body: JSON.stringify({
          shots: project.shots,
          customCameras: nextCams,
          syncShotListMd: false,
        }),
      });
      notify({ type: 'success', message: `已保存机位 ${cam.name}` });
    } catch {
      notify({ type: 'error', message: '保存自定义机位失败' });
    }
  };

  const handleSelectShot = (shot: DirectorShotItem) => {
    setActiveShotId(shot.id);
    if (shot.prompt) setPrompt(shot.prompt);
    else if (shot.summary) setPrompt(shot.summary);
    if (shot.negativePrompt) setNegativePrompt(shot.negativePrompt);
  };

  const handleAddShot = () => {
    if (!project) return;
    const nextIndex = project.shots.length + 1;
    const id = `sh_${String(nextIndex).padStart(3, '0')}_new`;
    const newShot: DirectorShotItem = {
      id,
      sceneId: '',
      characterIds: [],
      framingAndMotion: '中景 / 缓推',
      durationSec: 5,
      summary: '新建分镜',
      previsStatus: 'todo',
      promptStatus: 'todo',
      outputStatus: 'todo',
      prompt: '',
      negativePrompt: '',
      refRelPaths: [],
      firstFrameRelPath: null,
      lastFrameRelPath: null,
      activeCameraName: null,
    };
    setProject({ ...project, shots: [...project.shots, newShot] });
    setActiveShotId(id);
  };

  const handleSyncShotList = async () => {
    if (!project) return;
    const updatedShots = project.shots.map((s) =>
      s.id === activeShotId ? { ...s, prompt, negativePrompt } : s,
    );
    try {
      await apiRequest(`/api/director/projects/${project.summary.id}/state`, {
        method: 'PUT',
        body: JSON.stringify({
          shots: updatedShots,
          customCameras: project.customCameras,
          syncShotListMd: true,
        }),
      });
      setProject({ ...project, shots: updatedShots });
      notify({ type: 'success', message: '分镜表已保存并写回 01_project/shot_list.md' });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '保存并写回分镜表失败',
      });
    }
  };

  const allCameras = useMemo(() => {
    const byName = new Map<string, BlenderCameraNote>();
    for (const cam of modelCameras) {
      // Prefer exact `.blend` camera metadata when sharing a name with camera_notes.
      if (!byName.has(cam.name) || cam.source === 'blend') {
        byName.set(cam.name, cam);
      }
    }
    for (const cam of project?.customCameras ?? []) {
      byName.set(cam.name, cam);
    }
    return Array.from(byName.values());
  }, [modelCameras, project?.customCameras]);

  const selectedInstance =
    readyInstances.find((i) => i.sessionName === selectedSession) ?? null;

  return (
    <div className="space-y-4">
      {/* Top Project Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="flex min-w-[260px] flex-1 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5">
              <FolderOpen className="h-4 w-4 shrink-0 text-slate-500" />
              <input
                type="text"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void openProjectByPath(pathInput);
                }}
                placeholder="输入或选择视频项目目录（如 .../video_project/chinese_girl）"
                className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void handlePickFolder()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>选择文件夹</span>
            </button>

            <button
              type="button"
              disabled={openingProject || !pathInput.trim()}
              onClick={() => void openProjectByPath(pathInput)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {openingProject ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{project ? '重新扫描' : '打开项目'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspace && workspace.recentProjects.length > 0 && (
              <select
                aria-label="最近项目"
                value={project?.summary.id ?? ''}
                onChange={(e) => {
                  if (e.target.value) void loadProjectById(e.target.value);
                }}
                className="max-w-[180px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">最近项目…</option>
                {workspace.recentProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            <span
              className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${
                blenderStatus?.available
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {blenderStatus?.available
                ? `Blender ${blenderStatus.version ?? 'OK'}`
                : '未检测到 Blender'}
            </span>

            <button
              type="button"
              onClick={() => setMcpModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>MCP 服务 ({mcpServers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setRuntimeOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  runtime?.comfyReady ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              <span>H3 运行时</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  runtimeOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {runtimeOpen && (
        <RuntimeBar
          activeModelId="minimax-h3"
          instances={readyInstances}
          selectedSession={selectedSession}
          onSelectSession={setSelectedSession}
          runtime={runtime}
          onRefreshRuntime={refreshRuntime}
          presets={presets}
        />
      )}

      {!project ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FolderOpen className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-sm font-semibold text-slate-800">
            打开一个本地视频项目目录开始导演工作台
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            支持标准的 `01_project/`、`02_references/`、`03_previs_3d/`、`04_prompts/`、`05_outputs/` 结构，会自动隔离 `99_archive/` 与 `00_inbox/`，也兼容扫描任意包含图片/视频/3D 模型的文件夹。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[310px_minmax(0,1fr)_390px]">
          <ProjectAssetPanel
            project={project}
            activeShotId={activeShotId}
            convertingModelRelPath={convertingModelRelPath}
            onSelectShot={handleSelectShot}
            onAddShot={handleAddShot}
            onSyncShotList={handleSyncShotList}
            onInsertPromptText={(txt) =>
              setPrompt((prev) => (prev.trim() ? `${prev.trim()}, ${txt}` : txt))
            }
            onAddReference={(item) => {
              setRefs((prev) =>
                prev.some((x) => x.key === item.key) ? prev : [...prev, item],
              );
              notify({ type: 'success', message: `已添加参考图：${item.label}` });
            }}
            onSetFirstFrame={(item) => {
              setFirstFrame(item);
              notify({ type: 'success', message: `已设为 H3 首帧：${item.label}` });
            }}
            onSetLastFrame={(item) => {
              setLastFrame(item);
              notify({ type: 'success', message: `已设为 H3 尾帧：${item.label}` });
            }}
            onSpawnStandee={(label, imageUrl) => {
              setCenterTab('3d');
              setStandeeReq({ nonce: Date.now(), label, imageUrl });
            }}
            onSpawnMannequin={(label, heightMeters) => {
              setCenterTab('3d');
              setMannequinReq({ nonce: Date.now(), label, heightMeters });
            }}
            onLoadModel={handleLoadModel}
          />

          {/* Center Stage */}
          <main className="flex min-h-[560px] flex-col rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: '3d', label: '3D 预演台', icon: Box },
                    { id: 'flow', label: 'Flow 续拍接力', icon: Sparkles },
                    { id: 'refs', label: `参考拼板 (${refs.length})`, icon: ImageIcon },
                    {
                      id: 'outputs',
                      label: `成片与队列 (${project.outputs.dailies.length + videoJobs.length})`,
                      icon: Clapperboard,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCenterTab(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        centerTab === item.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <span className="font-mono text-[11px] text-slate-500">
                {project.summary.name} · {project.layoutMode === 'standard' ? '标准工程' : '通用目录'}
              </span>
            </div>

            <div className={centerTab === '3d' ? '' : 'hidden'}>
              <Previs3DStage
                active={centerTab === '3d'}
                activeModel={activeModel}
                cameras={allCameras}
                loadingModel={Boolean(convertingModelRelPath)}
                standeeRequest={standeeReq}
                mannequinRequest={mannequinReq}
                onSaveCustomCamera={(cam) => void handleSaveCustomCamera(cam)}
                onSnapshot={handleSnapshot}
              />
            </div>

            {centerTab === 'flow' && (
              <FlowRelayPanel
                key={project.summary.id}
                project={project}
                activeShotId={activeShotId}
                readyInstances={readyInstances}
                activePrompt={prompt}
                refs={refs}
                firstFrame={firstFrame}
                onApplyVideoPrompt={(nextPrompt, ensureFrame) => {
                  setPrompt(nextPrompt);
                  if (ensureFrame) setFirstFrame(ensureFrame);
                  setExternalEngineTab({ nonce: Date.now(), tab: 'h3' });
                  notify({ type: 'success', message: '已填入视频 Prompt 至右侧生成台' });
                }}
                onApplyRefImagePrompt={(imgPrompt) => {
                  setPrompt(imgPrompt);
                  setExternalEngineTab({ nonce: Date.now(), tab: 'mcp' });
                  notify({ type: 'success', message: '已填入参考图 Prompt 并切至 MCP 生图' });
                }}
                onAddShotFromOption={(opt) => {
                  const id = `sh_${String(project.shots.length + 1).padStart(3, '0')}_${opt.id}`;
                  const newShot: DirectorShotItem = {
                    id,
                    sceneId: project.references.scenes[0]?.id ?? '',
                    characterIds: [],
                    framingAndMotion: opt.cameraAndMotion || opt.transitionType,
                    durationSec: 5,
                    summary: `${opt.title}：${opt.storyBeat}`.slice(0, 200),
                    previsStatus: 'todo',
                    promptStatus: 'wip',
                    outputStatus: 'todo',
                    prompt: opt.flowVideoPrompt,
                    negativePrompt,
                    refRelPaths: [],
                    firstFrameRelPath: null,
                    lastFrameRelPath: null,
                    activeCameraName: null,
                  };
                  setProject({ ...project, shots: [...project.shots, newShot] });
                  setActiveShotId(id);
                  notify({ type: 'success', message: `已添加分镜 ${id}` });
                }}
                onAddReference={(item) => {
                  setRefs((prev) =>
                    prev.some((x) => x.key === item.key) ? prev : [...prev, item],
                  );
                  notify({ type: 'success', message: `已添加参考图：${item.label}` });
                }}
                onSetFirstFrame={(item) => {
                  setFirstFrame(item);
                  notify({ type: 'success', message: `已设为首帧：${item.label}` });
                }}
                onSpawnStandee={(label, imageUrl) => {
                  setCenterTab('3d');
                  setStandeeReq({ nonce: Date.now(), label, imageUrl });
                }}
                onProjectMutated={() => loadProjectById(project.summary.id)}
                notify={notify}
              />
            )}

            {centerTab === 'refs' && (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {refs.length === 0 ? (
                  <div className="col-span-full rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-400">
                    暂未选入参考图，可从左侧设定库添加或从 3D 预演台截帧
                  </div>
                ) : (
                  refs.map((r) => (
                    <div
                      key={r.key}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.url} alt={r.label} className="h-44 w-full object-cover" />
                      <div className="flex items-center justify-between gap-2 p-2">
                        <span className="truncate text-[11px] text-slate-700">{r.label}</span>
                        <button
                          type="button"
                          onClick={() => setRefs((prev) => prev.filter((x) => x.key !== r.key))}
                          className="text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {centerTab === 'outputs' && (
              <div className="space-y-4">
                {videoJobs.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-800">
                      近期 MiniMax-H3 任务队列
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {videoJobs.slice(0, 6).map((job) => (
                        <div
                          key={job.id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-slate-700">
                              {job.id.slice(0, 8)}
                            </span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600">
                              {job.status}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-slate-500">
                            {job.progressText}
                          </p>
                          {job.outputAssets[0] && (
                            <video
                              src={job.outputAssets[0].url}
                              controls
                              className="mt-2 max-h-40 w-full rounded-lg bg-black"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-800">
                    项目 `05_outputs/dailies/` ({project.outputs.dailies.length})
                  </h3>
                  {project.outputs.dailies.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">
                      暂无已归档的 dailies 产物
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                      {project.outputs.dailies.map((item) => (
                        <div
                          key={item.relPath}
                          className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                        >
                          {item.kind === 'video' ? (
                            <video src={item.url} controls className="h-36 w-full bg-black" />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.url} alt={item.name} className="h-36 w-full object-cover" />
                          )}
                          <p className="truncate px-2 py-1 font-mono text-[10px] text-slate-600">
                            {item.name}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>

          <GenerationPanel
            projectId={project.summary.id}
            activeShotId={activeShotId}
            prompt={prompt}
            onPromptChange={setPrompt}
            negativePrompt={negativePrompt}
            onNegativePromptChange={setNegativePrompt}
            visualStyleAnchors={project.styleBible.visualStyleAnchors}
            globalNegativePrompt={project.styleBible.globalNegativePrompt}
            refs={refs}
            onRemoveRef={(key) => setRefs((prev) => prev.filter((r) => r.key !== key))}
            firstFrame={firstFrame}
            onClearFirstFrame={() => setFirstFrame(null)}
            lastFrame={lastFrame}
            onClearLastFrame={() => setLastFrame(null)}
            onAddRefFromStudioAsset={(asset, label) => {
              setRefs((prev) => [
                ...prev,
                {
                  key: `studio:${asset.id}`,
                  label,
                  url: asset.url,
                  source: { type: 'studio_asset', assetId: asset.id },
                },
              ]);
              notify({ type: 'success', message: '已加入参考图' });
            }}
            onSetFirstFrameFromStudioAsset={(asset, label) => {
              setFirstFrame({
                key: `studio:${asset.id}`,
                label,
                url: asset.url,
                source: { type: 'studio_asset', assetId: asset.id },
              });
              notify({ type: 'success', message: '已设为 H3 首帧' });
            }}
            selectedSession={selectedSession}
            comfyReady={Boolean(runtime?.comfyReady)}
            gpuModel={
              selectedInstance?.acceleratorType === 'gpu' && selectedInstance.acceleratorModel
                ? selectedInstance.acceleratorModel
                : undefined
            }
            mcpServers={mcpServers}
            externalEngineTab={externalEngineTab}
            onOpenMcpConfig={() => setMcpModalOpen(true)}
            onH3JobSubmitted={(job, autoSave) => {
              if (autoSave && project) {
                autoSaveJobsRef.current.set(job.id, {
                  projectId: project.summary.id,
                  shotId: activeShotId ?? undefined,
                });
              }
              setVideoJobs((prev) => [job, ...prev]);
              setCenterTab('outputs');
            }}
            onProjectMutated={() => loadProjectById(project.summary.id)}
            notify={notify}
          />
        </div>
      )}

      <McpConfigModal
        open={mcpModalOpen}
        servers={mcpServers}
        onClose={() => setMcpModalOpen(false)}
        onChanged={refreshMcpServers}
        notify={notify}
      />
    </div>
  );
}
