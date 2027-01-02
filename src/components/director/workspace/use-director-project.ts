'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useConsoleActions,
  useConsoleData,
} from '@/components/console-provider';
import { ACTIVE_STUDIO_JOB_STATUSES } from '@/components/studio/forms/shared';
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
import type { ActivePrevisModel } from '../previs-3d-stage';
import type { SelectedReferenceItem } from '../project-asset-panel';

export function useDirectorProject() {
  const { instances, presets } = useConsoleData();
  const { notify } = useConsoleActions();

  const [workspace, setWorkspace] = useState<DirectorWorkspaceState | null>(
    null,
  );
  const [project, setProject] = useState<DirectorProjectDetail | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [openingProject, setOpeningProject] = useState(false);
  const [blenderStatus, setBlenderStatus] = useState<BlenderStatus | null>(
    null,
  );

  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<StudioRuntimeSnapshot | null>(null);

  const [activeModel, setActiveModel] = useState<ActivePrevisModel | null>(
    null,
  );
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [modelCameras, setModelCameras] = useState<BlenderCameraNote[]>([]);
  const [convertingModelRelPath, setConvertingModelRelPath] = useState<
    string | null
  >(null);

  const [activeShotId, setActiveShotId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [refs, setRefs] = useState<SelectedReferenceItem[]>([]);
  const [firstFrame, setFirstFrame] = useState<SelectedReferenceItem | null>(
    null,
  );
  const [lastFrame, setLastFrame] = useState<SelectedReferenceItem | null>(
    null,
  );

  const [mcpServers, setMcpServers] = useState<PublicMcpServerConfig[]>([]);
  const [videoJobs, setVideoJobs] = useState<PublicStudioJob[]>([]);

  const autoSaveJobsRef = useRef<
    Map<string, { projectId: string; shotId?: string }>
  >(new Map());
  const archivedJobIdsRef = useRef<Set<string>>(new Set());
  const prevProjectIdRef = useRef<string | null>(null);
  const projectLoadSeqRef = useRef(0);
  const modelLoadSeqRef = useRef(0);

  const applyProjectDetail = useCallback(
    (detail: DirectorProjectDetail, isExplicitOpen = false) => {
      const isSwitchingProject =
        prevProjectIdRef.current !== null &&
        prevProjectIdRef.current !== detail.summary.id;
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
          isExplicitOpen
            ? detail.styleBible.globalNegativePrompt
            : prev || detail.styleBible.globalNegativePrompt,
        );
      }
    },
    [],
  );

  const readyInstances = useMemo(
    () =>
      instances.filter(
        (i) =>
          i.sessionName !== '?' &&
          i.status !== 'provisioning' &&
          i.status !== 'failed',
      ),
    [instances],
  );

  useEffect(() => {
    if (readyInstances.length === 0) {
      setSelectedSession(null);
      return;
    }
    if (
      selectedSession &&
      readyInstances.some((i) => i.sessionName === selectedSession)
    ) {
      return;
    }
    const gpu = readyInstances.find((i) => i.acceleratorType === 'gpu');
    setSelectedSession((gpu ?? readyInstances[0]).sessionName);
  }, [readyInstances, selectedSession]);

  const runtimeSeqRef = useRef(0);
  const refreshRuntime = useCallback(
    async (session?: string) => {
      const seq = ++runtimeSeqRef.current;
      const target = session ?? selectedSession;
      try {
        const q = target ? `?sessionName=${encodeURIComponent(target)}` : '';
        const res = await apiRequest<StudioRuntimeSnapshot>(
          `/api/studio/runtime${q}`,
        );
        if (seq !== runtimeSeqRef.current) return;
        setRuntime(res);
      } catch {
        // ignore
      }
    },
    [selectedSession],
  );

  const refreshMcpServers = useCallback(async () => {
    try {
      const res = await apiRequest<PublicMcpServerConfig[]>(
        '/api/director/mcp/servers',
      );
      setMcpServers(res);
    } catch {
      // ignore
    }
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await apiRequest<PublicStudioJob[]>(
        '/api/studio/jobs?modality=video',
      );
      setVideoJobs(res);
    } catch {
      // ignore
    }
  }, []);

  const loadProjectById = useCallback(
    async (projectId: string) => {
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
    },
    [applyProjectDetail, notify],
  );

  const openProjectByPath = useCallback(
    async (rootPath: string) => {
      if (!rootPath.trim()) return;
      const seq = ++projectLoadSeqRef.current;
      setOpeningProject(true);
      try {
        const detail = await apiRequest<DirectorProjectDetail>(
          '/api/director/projects',
          {
            method: 'POST',
            body: JSON.stringify({ rootPath: rootPath.trim() }),
          },
        );
        if (seq !== projectLoadSeqRef.current) return;
        applyProjectDetail(detail, true);
        const ws = await apiRequest<DirectorWorkspaceState>(
          '/api/director/projects',
        );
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
          message:
            err instanceof ApiClientError ? err.message : '打开项目目录失败',
        });
      } finally {
        if (seq === projectLoadSeqRef.current) {
          setOpeningProject(false);
        }
      }
    },
    [applyProjectDetail, notify],
  );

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

  useEffect(() => {
    const hasActive = videoJobs.some((j) =>
      ACTIVE_STUDIO_JOB_STATUSES.has(j.status),
    );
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
              await apiRequest(
                `/api/director/projects/${target.projectId}/save-daily`,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    assetId: asset.id,
                    shotId: target.shotId,
                    label: 'h3',
                  }),
                },
              );
              savedCount += 1;
            } catch {
              failedCount += 1;
            }
          }
          if (savedCount > 0 && prevProjectIdRef.current === target.projectId) {
            await loadProjectById(target.projectId);
          }
          if (failedCount === 0 && savedCount > 0) {
            notify({
              type: 'success',
              message: 'H3 视频已自动归档至 05_outputs/dailies/',
            });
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

  const handlePickFolder = useCallback(async () => {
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
  }, [notify, openProjectByPath]);

  const handleLoadModel = useCallback(
    async (model: ProjectPrevisModel, entryId: string) => {
      if (!project) return;
      const seq = ++modelLoadSeqRef.current;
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
          message:
            err instanceof ApiClientError ? err.message : '转换 .blend 文件失败',
        });
      } finally {
        if (seq === modelLoadSeqRef.current) {
          setConvertingModelRelPath(null);
        }
      }
    },
    [notify, project],
  );

  const handleSnapshot = useCallback(
    async (dataUrl: string, target: 'ref' | 'firstFrame' | 'saveRender') => {
      if (!project) {
        notify({ type: 'error', message: '请先打开视频项目' });
        return;
      }
      const stamp = new Date()
        .toISOString()
        .replace(/[-:T.Z]/g, '')
        .slice(0, 14);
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
    },
    [activeEntryId, activeShotId, loadProjectById, notify, project],
  );

  const handleSaveCustomCamera = useCallback(
    async (cam: BlenderCameraNote) => {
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
    },
    [notify, project],
  );

  const handleSelectShot = useCallback((shot: DirectorShotItem) => {
    setActiveShotId(shot.id);
    if (shot.prompt) setPrompt(shot.prompt);
    else if (shot.summary) setPrompt(shot.summary);
    if (shot.negativePrompt) setNegativePrompt(shot.negativePrompt);
  }, []);

  const handleAddShot = useCallback(() => {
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
  }, [project]);

  const handleSyncShotList = useCallback(async () => {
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
      notify({
        type: 'success',
        message: '分镜表已保存并写回 01_project/shot_list.md',
      });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError
            ? err.message
            : '保存并写回分镜表失败',
      });
    }
  }, [activeShotId, negativePrompt, notify, project, prompt]);

  const allCameras = useMemo(() => {
    const byName = new Map<string, BlenderCameraNote>();
    for (const cam of modelCameras) {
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

  return {
    presets,
    notify,
    workspace,
    project,
    setProject,
    pathInput,
    setPathInput,
    openingProject,
    blenderStatus,
    readyInstances,
    selectedSession,
    setSelectedSession,
    selectedInstance,
    runtime,
    refreshRuntime,
    activeModel,
    convertingModelRelPath,
    allCameras,
    activeShotId,
    setActiveShotId,
    prompt,
    setPrompt,
    negativePrompt,
    setNegativePrompt,
    refs,
    setRefs,
    firstFrame,
    setFirstFrame,
    lastFrame,
    setLastFrame,
    mcpServers,
    refreshMcpServers,
    videoJobs,
    setVideoJobs,
    autoSaveJobsRef,
    loadProjectById,
    openProjectByPath,
    handlePickFolder,
    handleLoadModel,
    handleSnapshot,
    handleSaveCustomCamera,
    handleSelectShot,
    handleAddShot,
    handleSyncShotList,
  };
}
