'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, FolderOpen, Settings2 } from 'lucide-react';
import { ClipFrameExtractor } from '@/components/director/flow-relay/clip-frame-extractor';
import { LlmSettingsPopover } from '@/components/director/flow-relay/llm-settings-popover';
import { StoryContinuationComposer } from '@/components/director/flow-relay/story-continuation-composer';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { useCopyFeedback } from '@/lib/hooks/use-copy-feedback';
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
  onApplyVideoPrompt: (
    prompt: string,
    ensureFrame?: SelectedReferenceItem | null,
  ) => void;
  onApplyRefImagePrompt: (prompt: string) => void;
  onAddShotFromOption: (opt: DirectorContinuationOption) => void;
  onAddReference: (item: SelectedReferenceItem) => void;
  onSetFirstFrame: (item: SelectedReferenceItem) => void;
  onSpawnStandee: (label: string, imageUrl: string) => void;
  onProjectMutated: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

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

  const projectVideos = useMemo(
    () =>
      [
        ...project.outputs.dailies,
        ...project.outputs.selected,
        ...project.outputs.edits,
      ].filter((item) => item.kind === 'video'),
    [project.outputs],
  );

  const [selectedVideoRel, setSelectedVideoRel] = useState<string>('');
  const [downloads, setDownloads] = useState<DownloadCandidate[]>([]);
  const [selectedDownload, setSelectedDownload] = useState<string>('');
  const [importingClip, setImportingClip] = useState(false);
  const [capturingFrame, setCapturingFrame] = useState(false);
  const [extractedFrames, setExtractedFrames] = useState<
    SelectedReferenceItem[]
  >([]);

  const [llmConfig, setLlmConfig] = useState<PublicDirectorLlmConfig | null>(
    null,
  );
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
  const [result, setResult] = useState<DirectorContinuationResponse | null>(
    null,
  );
  const { copiedKey: copiedId, copyText: copyWithFeedback } =
    useCopyFeedback(1_600);
  const [revealing, setRevealing] = useState(false);

  const selectedVideo = useMemo(
    () =>
      projectVideos.find((v) => v.relPath === selectedVideoRel) ??
      projectVideos[0] ??
      null,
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
      const items = await apiRequest<DownloadCandidate[]>(
        '/api/director/flow/downloads',
      );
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
      const cfg = await apiRequest<PublicDirectorLlmConfig>(
        '/api/director/flow/llm-config',
      );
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
      const saved = await apiRequest<ProjectMediaFile>(
        '/api/director/flow/downloads',
        {
          method: 'POST',
          body: JSON.stringify({
            projectId: project.summary.id,
            filename: selectedDownload,
            shotId: activeShotId ?? undefined,
          }),
        },
      );
      await onProjectMutated();
      setSelectedVideoRel(saved.relPath);
      notify({ type: 'success', message: `已从下载目录导入：${saved.name}` });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '导入下载文件失败',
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
      const uploaded = await apiRequest<ProjectMediaFile>(
        '/api/director/flow/downloads',
        { method: 'POST', body: form },
      );
      await onProjectMutated();
      setSelectedVideoRel(uploaded.relPath);
      notify({ type: 'success', message: `已导入 Flow 片段：${uploaded.name}` });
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
      if (
        seekToEnd &&
        Number.isFinite(video.duration) &&
        video.duration > 0.1
      ) {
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

      const stamp = new Date()
        .toISOString()
        .replace(/[-:T.Z]/g, '')
        .slice(0, 14);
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
      if (seekToEnd) onSetFirstFrame(item);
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
        message:
          err instanceof ApiClientError ? err.message : '保存 LLM 配置失败',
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
      notify({
        type: 'error',
        message: '请选择运行中的 Colab LLM 实例，或切换到外部 API',
      });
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
            sendFramesToVision:
              llmMode === 'openai-compatible' && sendFramesToVision,
            llmMode,
            colabSessionName:
              llmMode === 'colab-llm' ? colabSession : undefined,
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
        message:
          err instanceof ApiClientError ? err.message : 'AI 推演下一步失败',
      });
    } finally {
      setGenerating(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    const ok = await copyWithFeedback(key, text);
    notify(
      ok
        ? { type: 'success', message: '已复制到剪贴板' }
        : { type: 'error', message: '复制失败，请手动选中复制' },
    );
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
      <ClipFrameExtractor
        downloads={downloads}
        selectedDownload={selectedDownload}
        onSelectDownload={setSelectedDownload}
        importingClip={importingClip}
        onRefreshDownloads={() => void refreshDownloads()}
        onImportDownload={() => void handleImportDownload()}
        onUploadClip={(file) => void handleUploadClip(file)}
        projectVideos={projectVideos}
        selectedVideo={selectedVideo}
        onSelectVideoRel={setSelectedVideoRel}
        videoRef={videoRef}
        capturingFrame={capturingFrame}
        onCaptureFrame={(seekToEnd) => void captureVideoFrame(seekToEnd)}
        extractedFrames={extractedFrames}
        onAddReference={onAddReference}
        onSetFirstFrame={onSetFirstFrame}
        onSpawnStandee={onSpawnStandee}
      />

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
            <span className="shrink-0 text-[11px] text-slate-500">
              LLM 实例：
            </span>
            <select
              value={colabSession}
              onChange={(e) => setColabSession(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            >
              {readyInstances.length === 0 ? (
                <option value="">
                  无运行中 Colab 实例（可切至「外部 API」）
                </option>
              ) : (
                readyInstances.map((inst) => (
                  <option key={inst.endpoint} value={inst.sessionName}>
                    {inst.sessionName} ·{' '}
                    {inst.acceleratorModel ??
                      inst.acceleratorType.toUpperCase()}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        <LlmSettingsPopover
          llmMode={llmMode}
          llmConfig={llmConfig}
          showLlmSettings={showLlmSettings}
          sendFramesToVision={sendFramesToVision}
          onToggleSendFrames={setSendFramesToVision}
          draftBaseUrl={draftBaseUrl}
          onChangeBaseUrl={setDraftBaseUrl}
          draftModel={draftModel}
          onChangeModel={setDraftModel}
          draftApiKey={draftApiKey}
          onChangeApiKey={setDraftApiKey}
          draftVision={draftVision}
          onChangeVision={setDraftVision}
          savingCfg={savingCfg}
          onSaveConfig={() => void handleSaveLlmConfig()}
        />

        <StoryContinuationComposer
          project={project}
          selectedCharIds={selectedCharIds}
          onToggleCharacter={(id) =>
            setSelectedCharIds((prev) =>
              prev.includes(id)
                ? prev.filter((item) => item !== id)
                : [...prev, id],
            )
          }
          selectedSceneId={selectedSceneId}
          onSelectSceneId={setSelectedSceneId}
          clipSummary={clipSummary}
          onChangeClipSummary={setClipSummary}
          directionHint={directionHint}
          onChangeDirectionHint={setDirectionHint}
          generating={generating}
          onGenerate={() => void handleGenerate()}
          result={result}
          copiedId={copiedId}
          onCopyText={(key, text) => void copyText(key, text)}
          extractedFrames={extractedFrames}
          firstFrame={firstFrame}
          onApplyVideoPrompt={onApplyVideoPrompt}
          onApplyRefImagePrompt={onApplyRefImagePrompt}
          onAddShotFromOption={onAddShotFromOption}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-indigo-950">
            3. 送回 Google Flow 续拍资产包
          </p>
          <p className="truncate text-[11px] text-indigo-800/80">
            当前已备：首帧 {firstFrame ? '1' : '0'} 张 · 参考图 {refs.length}{' '}
            张 · 提示词 {activePrompt.trim().length} 字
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
