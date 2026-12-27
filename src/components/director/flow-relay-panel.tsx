'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  SECRET_KEEP_SENTINEL,
  type DirectorContinuationOption,
  type DirectorContinuationResponse,
  type DirectorLlmMode,
  type DirectorProjectDetail,
  type DownloadCandidate,
  type ProjectMediaFile,
  type PublicDirectorLlmConfig,
} from '@/lib/schemas/director';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { PublicStudioAsset } from '@/lib/schemas/studio';
import type { SelectedReferenceItem } from './project-asset-panel';

interface FlowRelayPanelProps {
  project: DirectorProjectDetail;
  activeShotId: string | null;
  readyInstances: ColabInstance[];
  activePrompt: string;
  refs: SelectedReferenceItem[];
  firstFrame: SelectedReferenceItem | null;
  onApplyVideoPrompt: (prompt: string, ensureFrame?: SelectedReferenceItem | null) => void;
  onApplyRefImagePrompt: (prompt: string) => void;
  onAddShotFromOption: (opt: DirectorContinuationOption) => void;
  onAddReference: (item: SelectedReferenceItem) => void;
  onSetFirstFrame: (item: SelectedReferenceItem) => void;
  onSpawnStandee: (label: string, imageUrl: string) => void;
  onProjectMutated: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

const FLOW_MODE_LABELS: Record<DirectorContinuationOption['recommendedFlowMode'], string> = {
  extend: 'Flow · Extend',
  frames_to_video: 'Flow · Frames',
  ingredients_to_video: 'Flow · Ingredients',
};

const TRANSITION_LABELS: Record<DirectorContinuationOption['transitionType'], string> = {
  extend: '顺延续拍',
  cut: '同场切镜',
  'reverse-shot': '正反打',
  'new-scene': '转场新场景',
};

export function FlowRelayPanel({
  project,
  activeShotId,
  readyInstances,
  activePrompt,
  refs,
  firstFrame,
  onApplyVideoPrompt,
  onApplyRefImagePrompt,
  onAddShotFromOption,
  onAddReference,
  onSetFirstFrame,
  onSpawnStandee,
  onProjectMutated,
  notify,
}: FlowRelayPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const projectVideos = useMemo(() => {
    const all = [
      ...project.outputs.dailies,
      ...project.outputs.selected,
      ...project.outputs.edits,
    ];
    return all.filter((item) => item.kind === 'video');
  }, [project.outputs]);

  const [selectedVideoRel, setSelectedVideoRel] = useState<string>('');
  const [downloads, setDownloads] = useState<DownloadCandidate[]>([]);
  const [selectedDownload, setSelectedDownload] = useState<string>('');
  const [importingClip, setImportingClip] = useState(false);
  const [capturingFrame, setCapturingFrame] = useState(false);
  const [extractedFrames, setExtractedFrames] = useState<SelectedReferenceItem[]>([]);

  // Story continuation state
  const [llmConfig, setLlmConfig] = useState<PublicDirectorLlmConfig | null>(null);
  const [llmMode, setLlmMode] = useState<DirectorLlmMode>('colab-llm');
  const [colabSession, setColabSession] = useState<string>('');
  const [showLlmSettings, setShowLlmSettings] = useState(false);
  const [draftBaseUrl, setDraftBaseUrl] = useState('');
  const [draftModel, setDraftModel] = useState('');
  const [draftApiKey, setDraftApiKey] = useState('');
  const [draftVision, setDraftVision] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);
  const [sendFramesToVision, setSendFramesToVision] = useState(false);

  const [selectedCharIds, setSelectedCharIds] = useState<string[]>(() =>
    project.references.characters.map((c) => c.id),
  );
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    project.references.scenes[0]?.id ?? '',
  );
  const [clipSummary, setClipSummary] = useState('');
  const [directionHint, setDirectionHint] = useState('');
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<DirectorContinuationResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);

  const selectedVideo = useMemo(
    () => projectVideos.find((v) => v.relPath === selectedVideoRel) ?? projectVideos[0] ?? null,
    [projectVideos, selectedVideoRel],
  );

  useEffect(() => {
    if (!selectedVideoRel && projectVideos.length > 0) {
      setSelectedVideoRel(projectVideos[0].relPath);
    }
  }, [projectVideos, selectedVideoRel]);

  useEffect(() => {
    if (!colabSession && readyInstances.length > 0) {
      setColabSession(readyInstances[0].sessionName);
    }
  }, [readyInstances, colabSession]);

  const refreshDownloads = useCallback(async () => {
    try {
      const items = await apiRequest<DownloadCandidate[]>('/api/director/flow/downloads');
      setDownloads(items);
      const firstVideo = items.find((i) => i.kind === 'video') ?? items[0];
      if (firstVideo) {
        setSelectedDownload((prev) => prev || firstVideo.filename);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshLlmConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest<PublicDirectorLlmConfig>('/api/director/flow/llm-config');
      setLlmConfig(cfg);
      setLlmMode(cfg.mode);
      setDraftBaseUrl(cfg.baseUrl);
      setDraftModel(cfg.model);
      setDraftVision(cfg.supportsVision);
      setDraftApiKey(cfg.hasApiKey ? SECRET_KEEP_SENTINEL : '');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshDownloads();
    void refreshLlmConfig();
  }, [refreshDownloads, refreshLlmConfig]);

  const handleImportDownload = async () => {
    if (!selectedDownload) return;
    setImportingClip(true);
    try {
      const saved = await apiRequest<ProjectMediaFile>('/api/director/flow/downloads', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.summary.id,
          filename: selectedDownload,
          shotId: activeShotId ?? undefined,
        }),
      });
      await onProjectMutated();
      setSelectedVideoRel(saved.relPath);
      notify({ type: 'success', message: `已从下载目录导入：${saved.name}` });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '导入下载文件失败',
      });
    } finally {
      setImportingClip(false);
    }
  };

  const handleUploadClip = async (file: File) => {
    setImportingClip(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('projectId', project.summary.id);
      if (activeShotId) form.append('shotId', activeShotId);
      const res = await fetch('/api/director/flow/downloads', {
        method: 'POST',
        body: form,
      });
      const json = (await res.json()) as { ok: boolean; data?: ProjectMediaFile; error?: { message: string } };
      if (!res.ok || !json.ok || !json.data) {
        throw new Error(json.error?.message ?? '上传片段失败');
      }
      await onProjectMutated();
      setSelectedVideoRel(json.data.relPath);
      notify({ type: 'success', message: `已导入 Flow 片段：${json.data.name}` });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof Error ? err.message : '上传片段失败',
      });
    } finally {
      setImportingClip(false);
    }
  };

  const captureVideoFrame = async (seekToEnd: boolean) => {
    const video = videoRef.current;
    if (!video || !selectedVideo) {
      notify({ type: 'error', message: '请先选择或导入一段视频' });
      return;
    }
    if (video.readyState < 2) {
      notify({ type: 'error', message: '视频尚未加载完毕，请稍后再试' });
      return;
    }

    setCapturingFrame(true);
    try {
      if (seekToEnd && Number.isFinite(video.duration) && video.duration > 0.1) {
        const targetTime = Math.max(0, video.duration - 0.08);
        if (Math.abs(video.currentTime - targetTime) > 0.05) {
          await new Promise<void>((resolve) => {
            const finish = () => {
              clearTimeout(timer);
              video.removeEventListener('seeked', finish);
              resolve();
            };
            const timer = setTimeout(finish, 5_000);
            video.addEventListener('seeked', finish, { once: true });
            video.currentTime = targetTime;
          });
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法创建画布上下文');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');

      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const label = seekToEnd ? 'tail' : 'key';
      const filename = `${activeShotId || 'flow'}_${label}_${stamp}.png`;

      const staged = await apiRequest<{
        asset: PublicStudioAsset;
        savedProjectRelPath: string | null;
      }>(`/api/director/projects/${project.summary.id}/stage-asset`, {
        method: 'POST',
        body: JSON.stringify({
          source: 'previs_snapshot',
          dataUrl,
          filename,
          saveToProjectSubdir: '05_outputs/dailies',
        }),
      });

      const item: SelectedReferenceItem = {
        key: `studio:${staged.asset.id}`,
        label: `${seekToEnd ? '尾帧' : '关键帧'} · ${filename}`,
        url: staged.asset.url,
        source: { type: 'studio_asset', assetId: staged.asset.id },
      };
      setExtractedFrames((prev) => [item, ...prev].slice(0, 6));
      if (seekToEnd) {
        onSetFirstFrame(item);
      }
      await onProjectMutated();
      notify({
        type: 'success',
        message: seekToEnd
          ? '已抽取尾帧并自动设为首帧，同时保存至 05_outputs/dailies/'
          : '已截取当前关键帧并保存至 05_outputs/dailies/',
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof Error ? err.message : '抽取视频帧失败',
      });
    } finally {
      setCapturingFrame(false);
    }
  };

  const handleSaveLlmConfig = async () => {
    setSavingCfg(true);
    try {
      const saved = await apiRequest<PublicDirectorLlmConfig>(
        '/api/director/flow/llm-config',
        {
          method: 'PUT',
          body: JSON.stringify({
            mode: llmMode,
            baseUrl: draftBaseUrl.trim(),
            model: draftModel.trim(),
            apiKey: draftApiKey,
            supportsVision: draftVision,
          }),
        },
      );
      setLlmConfig(saved);
      setDraftApiKey(saved.hasApiKey ? SECRET_KEEP_SENTINEL : '');
      setShowLlmSettings(false);
      notify({ type: 'success', message: '已保存导演推演 LLM API 配置' });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '保存 LLM 配置失败',
      });
    } finally {
      setSavingCfg(false);
    }
  };

  const handleGenerate = async () => {
    if (!clipSummary.trim()) {
      notify({ type: 'error', message: '请先简述上一段 Flow 片段发生了什么' });
      return;
    }
    if (llmMode === 'colab-llm' && !colabSession) {
      notify({ type: 'error', message: '请选择运行中的 Colab LLM 实例，或切换到外部 API' });
      return;
    }

    const frameAssetIds = extractedFrames
      .map((f) => (f.source.type === 'studio_asset' ? f.source.assetId : null))
      .filter((id): id is string => Boolean(id))
      .slice(0, 3);

    setGenerating(true);
    try {
      const res = await apiRequest<DirectorContinuationResponse>(
        '/api/director/flow/continue',
        {
          method: 'POST',
          body: JSON.stringify({
            projectId: project.summary.id,
            clipRelPath: selectedVideo?.relPath,
            clipSummary: clipSummary.trim(),
            directionHint: directionHint.trim() || undefined,
            characterIds: selectedCharIds,
            sceneId: selectedSceneId || undefined,
            extractedFrameAssetIds: frameAssetIds,
            sendFramesToVision: llmMode === 'openai-compatible' && sendFramesToVision,
            llmMode,
            colabSessionName: llmMode === 'colab-llm' ? colabSession : undefined,
            optionCount: 3,
          }),
        },
      );
      setResult(res);
      notify({
        type: 'success',
        message: `已生成 ${res.options.length} 个续拍方案（${(res.latencyMs / 1000).toFixed(1)}s${res.usedVisionFrames ? ' · 已看尾帧' : ''}）`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : 'AI 推演下一步失败',
      });
    } finally {
      setGenerating(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 1600);
      notify({ type: 'success', message: '已复制到剪贴板' });
    } catch {
      notify({ type: 'error', message: '复制失败，请手动选中复制' });
    }
  };

  const handleRevealInFinder = async () => {
    const relPaths: string[] = [];
    const assetIds: string[] = [];
    const candidates = [
      ...(firstFrame ? [firstFrame] : []),
      ...refs,
      ...extractedFrames.slice(0, 1),
    ];
    for (const item of candidates) {
      if (item.source.type === 'project_file') {
        relPaths.push(item.source.relPath);
      } else {
        assetIds.push(item.source.assetId);
      }
    }
    if (relPaths.length === 0 && assetIds.length === 0) {
      notify({ type: 'error', message: '当前没有选中的尾帧或参考图可标亮' });
      return;
    }

    setRevealing(true);
    try {
      const res = await apiRequest<{ revealedCount: number }>(
        '/api/director/flow/reveal',
        {
          method: 'POST',
          body: JSON.stringify({
            projectId: project.summary.id,
            relPaths: Array.from(new Set(relPaths)).slice(0, 6),
            assetIds: Array.from(new Set(assetIds)).slice(0, 6),
          }),
        },
      );
      notify({
        type: 'success',
        message: `已在 Finder 标亮 ${res.revealedCount} 个素材，可直接拖进 Google Flow`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : 'Finder 定位失败',
      });
    } finally {
      setRevealing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Import Flow clip & extract tail frame */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">
            1. 导入 Google Flow 片段并抽取尾帧
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadClip(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={importingClip}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <Upload className="h-3 w-3" />
              <span>上传视频</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshDownloads()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
              title="刷新 ~/Downloads 最近视频"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="下载目录最近视频"
            value={selectedDownload}
            onChange={(e) => setSelectedDownload(e.target.value)}
            className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
          >
            {downloads.length === 0 ? (
              <option value="">~/Downloads 暂无媒体文件</option>
            ) : (
              downloads.map((d) => (
                <option key={d.filename} value={d.filename}>
                  [{d.kind === 'video' ? '视频' : '图'}] {d.filename}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={importingClip || !selectedDownload}
            onClick={() => void handleImportDownload()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {importingClip && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>从下载导入 dailies/</span>
          </button>
        </div>

        {projectVideos.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="选择项目视频"
                value={selectedVideo?.relPath ?? ''}
                onChange={(e) => setSelectedVideoRel(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px]"
              >
                {projectVideos.map((v) => (
                  <option key={v.relPath} value={v.relPath}>
                    {v.relPath}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={capturingFrame || !selectedVideo}
                onClick={() => void captureVideoFrame(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {capturingFrame ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Camera className="h-3 w-3" />
                )}
                <span>一键抽取尾帧</span>
              </button>
              <button
                type="button"
                disabled={capturingFrame || !selectedVideo}
                onClick={() => void captureVideoFrame(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <span>截取当前帧</span>
              </button>
            </div>

            {selectedVideo && (
              <video
                ref={videoRef}
                key={selectedVideo.url}
                src={selectedVideo.url}
                controls
                crossOrigin="anonymous"
                className="max-h-56 w-full rounded-xl border border-slate-200 bg-black"
              />
            )}
          </div>
        )}

        {extractedFrames.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {extractedFrames.map((f) => (
              <div
                key={f.key}
                className="w-28 overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt={f.label} className="h-16 w-full object-cover" />
                <div className="flex gap-0.5 p-1">
                  <button
                    type="button"
                    onClick={() => onAddReference(f)}
                    className="flex-1 rounded bg-slate-900 px-1 py-0.5 text-[9px] text-white"
                  >
                    +参考
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetFirstFrame(f)}
                    className="rounded border border-slate-200 px-1 py-0.5 text-[9px] text-slate-700"
                  >
                    首帧
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpawnStandee('Flow帧', f.url)}
                    className="rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] text-indigo-700"
                  >
                    立牌
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. AI Story Continuation */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">
            2. AI 推演下一步剧情发展（基于项目设定）
          </h3>
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setLlmMode('colab-llm')}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  llmMode === 'colab-llm'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                Colab /llm
              </button>
              <button
                type="button"
                onClick={() => setLlmMode('openai-compatible')}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  llmMode === 'openai-compatible'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                外部 API / 视觉
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowLlmSettings((v) => !v)}
              className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50"
              title="配置外部 OpenAI / Gemini API"
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {llmMode === 'colab-llm' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="shrink-0 text-[11px] text-slate-500">LLM 实例：</span>
            <select
              value={colabSession}
              onChange={(e) => setColabSession(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            >
              {readyInstances.length === 0 ? (
                <option value="">无运行中 Colab 实例（可切至「外部 API」）</option>
              ) : (
                readyInstances.map((inst) => (
                  <option key={inst.endpoint} value={inst.sessionName}>
                    {inst.sessionName} · {inst.acceleratorModel ?? inst.acceleratorType.toUpperCase()}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {(showLlmSettings || llmMode === 'openai-compatible') && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
            {llmMode === 'openai-compatible' && (
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[10px] text-slate-600">
                  {llmConfig?.model ?? 'gemini-2.5-flash'} · {llmConfig?.hasApiKey ? '已配 Key' : '未配 Key'}
                </span>
                <label className="inline-flex items-center gap-1 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={sendFramesToVision}
                    onChange={(e) => setSendFramesToVision(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>将抽取尾帧发给视觉模型</span>
                </label>
              </div>
            )}

            {showLlmSettings && (
              <div className="space-y-2 border-t border-slate-200 pt-2">
                <input
                  type="url"
                  value={draftBaseUrl}
                  onChange={(e) => setDraftBaseUrl(e.target.value)}
                  placeholder="https://generativelanguage.googleapis.com/v1beta/openai"
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draftModel}
                    onChange={(e) => setDraftModel(e.target.value)}
                    placeholder="gemini-2.5-flash"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="password"
                      value={draftApiKey === SECRET_KEEP_SENTINEL ? '' : draftApiKey}
                      onChange={(e) => setDraftApiKey(e.target.value)}
                      placeholder={
                        llmConfig?.hasApiKey && draftApiKey === SECRET_KEEP_SENTINEL
                          ? `已保存 (${llmConfig.maskedApiKey})，留空保留`
                          : '输入 API Key'
                      }
                      className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                    />
                    {llmConfig?.hasApiKey && draftApiKey === SECRET_KEEP_SENTINEL && (
                      <button
                        type="button"
                        onClick={() => setDraftApiKey('')}
                        className="shrink-0 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-1 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                      >
                        清空
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                    <input
                      type="checkbox"
                      checked={draftVision}
                      onChange={(e) => setDraftVision(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    <span>支持视觉多模态 (image_url)</span>
                  </label>
                  <button
                    type="button"
                    disabled={savingCfg}
                    onClick={() => void handleSaveLlmConfig()}
                    className="rounded-md bg-slate-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingCfg ? '保存中…' : '保存配置'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Character & Scene selectors */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-500">角色：</span>
          {project.references.characters.map((c) => {
            const checked = selectedCharIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() =>
                  setSelectedCharIds((prev) =>
                    checked ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                  )
                }
                className={`rounded-full px-2 py-0.5 font-medium transition-colors ${
                  checked
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {c.displayName}
              </button>
            );
          })}
          {project.references.scenes.length > 0 && (
            <select
              aria-label="当前场景"
              value={selectedSceneId}
              onChange={(e) => setSelectedSceneId(e.target.value)}
              className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px]"
            >
              <option value="">自动场景</option>
              {project.references.scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </select>
          )}
        </div>

        <textarea
          rows={3}
          value={clipSummary}
          onChange={(e) => setClipSummary(e.target.value)}
          placeholder="简述上一段 Google Flow 视频里发生了什么（例如：林知微推开藏宝阁二楼木门，月光洒在灰尘和木匣上，她停步看向发光的紫色吊坠…）"
          className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-slate-900 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={directionHint}
            onChange={(e) => setDirectionHint(e.target.value)}
            placeholder="期望发展方向（可选，如：更悬疑 / 触发变身 / 切特写反打）"
            className="min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={generating || !clipSummary.trim()}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{generating ? '推演中…' : 'AI 推演下一步 (3 方案)'}</span>
          </button>
        </div>

        {result && (
          <div className="space-y-2.5 pt-2">
            {result.options.map((opt) => (
              <div
                key={opt.id}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{opt.title}</span>
                  <div className="flex items-center gap-1">
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                      {TRANSITION_LABELS[opt.transitionType]}
                    </span>
                    <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-800">
                      {FLOW_MODE_LABELS[opt.recommendedFlowMode]}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-700">
                  {opt.storyBeat}
                </p>
                {opt.cameraAndMotion && (
                  <p className="text-[11px] text-slate-500">
                    机位/运镜：{opt.cameraAndMotion}
                  </p>
                )}

                <div className="rounded-lg border border-slate-200 bg-white p-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-slate-600">
                      Google Flow / H3 视频 Prompt
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(`${opt.id}-v`, opt.flowVideoPrompt)}
                      className="inline-flex items-center gap-1 text-[10px] text-indigo-700 hover:underline"
                    >
                      {copiedId === `${opt.id}-v` ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>复制</span>
                    </button>
                  </div>
                  <p className="font-mono text-[10px] leading-relaxed text-slate-800">
                    {opt.flowVideoPrompt}
                  </p>
                  {opt.flowVideoPromptZh && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      {opt.flowVideoPromptZh}
                    </p>
                  )}
                </div>

                {opt.referenceImagePrompt && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-slate-600">
                        MCP 参考图 Prompt
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(`${opt.id}-img`, opt.referenceImagePrompt)
                        }
                        className="inline-flex items-center gap-1 text-[10px] text-indigo-700 hover:underline"
                      >
                        {copiedId === `${opt.id}-img` ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>复制</span>
                      </button>
                    </div>
                    <p className="font-mono text-[10px] leading-relaxed text-slate-700">
                      {opt.referenceImagePrompt}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onApplyVideoPrompt(
                        opt.flowVideoPrompt,
                        extractedFrames[0] ?? firstFrame,
                      )
                    }
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-slate-800"
                  >
                    采用视频 Prompt → 右侧生成台
                  </button>
                  {opt.referenceImagePrompt && (
                    <button
                      type="button"
                      onClick={() => onApplyRefImagePrompt(opt.referenceImagePrompt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10px] font-medium text-indigo-800 hover:bg-indigo-100"
                    >
                      <ImageIcon className="h-3 w-3" />
                      <span>参考图 Prompt → MCP 生图</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddShotFromOption(opt)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3 w-3" />
                    <span>加入分镜表</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Hand back to Google Flow */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-indigo-950">
            3. 送回 Google Flow 续拍资产包
          </p>
          <p className="truncate text-[11px] text-indigo-800/80">
            当前已备：首帧 {firstFrame ? '1' : '0'} 张 · 参考图 {refs.length} 张 · 提示词 {activePrompt.trim().length} 字
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!activePrompt.trim()}
            onClick={() => void copyText('relay-prompt', activePrompt)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>复制 Flow 提示词</span>
          </button>
          <button
            type="button"
            disabled={revealing}
            onClick={() => void handleRevealInFinder()}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Finder 标亮素材</span>
          </button>
          <a
            href="https://labs.google/fx/tools/flow"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
          >
            <span>打开 Google Flow</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
