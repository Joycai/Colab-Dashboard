'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Clapperboard,
  Loader2,
  Plug,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type {
  McpCallResult,
  McpImageBinding,
  PublicMcpServerConfig,
} from '@/lib/schemas/director';
import type {
  MiniMaxH3StudioMode,
  PublicStudioAsset,
  PublicStudioJob,
} from '@/lib/schemas/studio';
import type { SelectedReferenceItem } from './project-asset-panel';

const H3_RESOLUTIONS = [
  { label: '896×512 (横屏)', width: 896, height: 512 },
  { label: '1280×736 (高清)', width: 1280, height: 736 },
  { label: '512×896 (竖屏)', width: 512, height: 896 },
  { label: '768×768 (方屏)', width: 768, height: 768 },
];

const H3_LENGTHS = [56, 73, 90, 107, 124, 141];

interface GenerationPanelProps {
  projectId: string | null;
  activeShotId: string | null;
  prompt: string;
  onPromptChange: (v: string) => void;
  negativePrompt: string;
  onNegativePromptChange: (v: string) => void;
  visualStyleAnchors: string;
  globalNegativePrompt: string;
  refs: SelectedReferenceItem[];
  onRemoveRef: (key: string) => void;
  firstFrame: SelectedReferenceItem | null;
  onClearFirstFrame: () => void;
  lastFrame: SelectedReferenceItem | null;
  onClearLastFrame: () => void;
  onAddRefFromStudioAsset: (asset: PublicStudioAsset, label: string) => void;
  onSetFirstFrameFromStudioAsset: (asset: PublicStudioAsset, label: string) => void;
  selectedSession: string | null;
  comfyReady: boolean;
  gpuModel?: string;
  mcpServers: PublicMcpServerConfig[];
  externalEngineTab?: { nonce: number; tab: 'h3' | 'mcp' } | null;
  onOpenMcpConfig: () => void;
  onH3JobSubmitted: (job: PublicStudioJob, autoSaveDaily: boolean) => void;
  onProjectMutated: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

export function GenerationPanel({
  projectId,
  activeShotId,
  prompt,
  onPromptChange,
  negativePrompt,
  onNegativePromptChange,
  visualStyleAnchors,
  globalNegativePrompt,
  refs,
  onRemoveRef,
  firstFrame,
  onClearFirstFrame,
  lastFrame,
  onClearLastFrame,
  onAddRefFromStudioAsset,
  onSetFirstFrameFromStudioAsset,
  selectedSession,
  comfyReady,
  gpuModel,
  mcpServers,
  externalEngineTab,
  onOpenMcpConfig,
  onH3JobSubmitted,
  onProjectMutated,
  notify,
}: GenerationPanelProps) {
  const [engineTab, setEngineTab] = useState<'h3' | 'mcp'>('h3');
  const [autoSaveDaily, setAutoSaveDaily] = useState(true);

  useEffect(() => {
    if (externalEngineTab) {
      setEngineTab(externalEngineTab.tab);
    }
  }, [externalEngineTab]);

  // H3 params
  const [h3Mode, setH3Mode] = useState<MiniMaxH3StudioMode>('ref2va');
  const [resolutionIdx, setResolutionIdx] = useState(0);
  const [length, setLength] = useState(124);
  const [turboMode, setTurboMode] = useState<'turbo-4step' | 'turbo-8step' | 'full'>('turbo-4step');
  const [attentionMode, setAttentionMode] = useState<'sdpa-flash' | 'scoped-sage'>('sdpa-flash');
  const [enableSwapLora, setEnableSwapLora] = useState(false);
  const [seedText, setSeedText] = useState('');
  const [submittingH3, setSubmittingH3] = useState(false);

  // MCP params
  const enabledMcpServers = useMemo(
    () => mcpServers.filter((s) => s.enabled),
    [mcpServers],
  );
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [selectedToolName, setSelectedToolName] = useState<string>('');
  const [toolArgs, setToolArgs] = useState<Record<string, unknown>>({});
  const [rawJsonOpen, setRawJsonOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('{}');
  const [imageFieldName, setImageFieldName] = useState<string>('');
  const [imageEncoding, setImageEncoding] = useState<'local_path' | 'data_uri' | 'base64'>('data_uri');
  const [callingMcp, setCallingMcp] = useState(false);
  const [mcpResult, setMcpResult] = useState<McpCallResult | null>(null);

  useEffect(() => {
    if (enabledMcpServers.length === 0) {
      if (selectedServerId !== '') {
        setSelectedServerId('');
        setToolArgs({});
      }
      return;
    }
    if (!enabledMcpServers.some((s) => s.id === selectedServerId)) {
      setSelectedServerId(enabledMcpServers[0].id);
      setToolArgs({});
    }
  }, [enabledMcpServers, selectedServerId]);

  const activeServer = useMemo(
    () => enabledMcpServers.find((s) => s.id === selectedServerId) ?? null,
    [enabledMcpServers, selectedServerId],
  );

  useEffect(() => {
    if (!activeServer) {
      setSelectedToolName('');
      return;
    }
    if (
      !activeServer.cachedTools.some((t) => t.name === selectedToolName)
    ) {
      setSelectedToolName(activeServer.cachedTools[0]?.name ?? '');
    }
  }, [activeServer, selectedToolName]);

  const activeTool = useMemo(
    () =>
      activeServer?.cachedTools.find((t) => t.name === selectedToolName) ?? null,
    [activeServer, selectedToolName],
  );

  const toolProperties = useMemo(() => {
    const schema = activeTool?.inputSchema as
      | { properties?: Record<string, Record<string, unknown>>; required?: string[] }
      | undefined;
    const props = schema?.properties ?? {};
    const requiredSet = new Set(schema?.required ?? []);
    return Object.entries(props).map(([name, meta]) => ({
      name,
      meta,
      required: requiredSet.has(name),
    }));
  }, [activeTool]);

  useEffect(() => {
    setRawJsonText(JSON.stringify(toolArgs, null, 2));
  }, [toolArgs]);

  // Auto-select likely image input field
  useEffect(() => {
    const guess = toolProperties.find((p) => /image|ref|frame/i.test(p.name));
    if (guess) {
      setImageFieldName(guess.name);
    } else {
      setImageFieldName('');
    }
  }, [toolProperties]);

  const stageRefToStudio = async (item: SelectedReferenceItem): Promise<string> => {
    if (item.source.type === 'studio_asset') {
      return item.source.assetId;
    }
    if (!projectId) {
      throw new Error('请先打开视频项目');
    }
    const res = await apiRequest<{ asset: PublicStudioAsset }>(
      `/api/director/projects/${projectId}/stage-asset`,
      {
        method: 'POST',
        body: JSON.stringify({
          source: 'project_file',
          relPath: item.source.relPath,
        }),
      },
    );
    return res.asset.id;
  };

  const handleSubmitH3 = async () => {
    if (!selectedSession) {
      notify({ type: 'error', message: '请先在顶部选择或启动一个 Colab GPU 实例' });
      return;
    }
    if (!prompt.trim()) {
      notify({ type: 'error', message: '请输入视频生成提示词' });
      return;
    }
    if (h3Mode === 'ref2va' && refs.length === 0) {
      notify({ type: 'error', message: 'Ref2VA 模式至少需要 1 张参考图' });
      return;
    }
    if (h3Mode === 'fl2va' && !firstFrame) {
      notify({ type: 'error', message: 'FL2VA 模式必须指定首帧图片' });
      return;
    }

    setSubmittingH3(true);
    try {
      const refAssetIds: string[] = [];
      if (h3Mode === 'ref2va') {
        for (const r of refs.slice(0, 3)) {
          refAssetIds.push(await stageRefToStudio(r));
        }
      }
      const firstFrameAssetId =
        h3Mode === 'fl2va' && firstFrame ? await stageRefToStudio(firstFrame) : undefined;
      const lastFrameAssetId =
        h3Mode === 'fl2va' && lastFrame ? await stageRefToStudio(lastFrame) : undefined;

      const res = H3_RESOLUTIONS[resolutionIdx] ?? H3_RESOLUTIONS[0];
      const parsedSeed =
        seedText.trim() && /^\d+$/.test(seedText.trim())
          ? Number.parseInt(seedText.trim(), 10)
          : undefined;

      const job = await apiRequest<PublicStudioJob>('/api/studio/jobs', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: selectedSession,
          gpuModel,
          modality: 'video',
          params: {
            modelId: 'minimax-h3',
            mode: h3Mode,
            prompt: prompt.trim(),
            width: res.width,
            height: res.height,
            length,
            turboMode,
            attentionMode,
            refImageSize: 'match',
            seed: parsedSeed,
            cfg: 4.5,
            refAssetIds,
            refVideoAssetIds: [],
            keepRefVideoAudio: false,
            enableCharacterSwapLora: enableSwapLora,
            characterSwapLoraStrength: 1.0,
            firstFrameAssetId,
            lastFrameAssetId,
          },
        }),
      });
      onH3JobSubmitted(job, autoSaveDaily);
      notify({
        type: 'success',
        message: `已提交 MiniMax-H3 视频任务（${job.id.slice(0, 8)}）`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : (err instanceof Error ? err.message : '提交视频任务失败'),
      });
    } finally {
      setSubmittingH3(false);
    }
  };

  const handleCallMcp = async () => {
    if (!activeServer || !selectedToolName) {
      notify({ type: 'error', message: '请先选择已配置并测试通过的 MCP 服务和工具' });
      return;
    }

    let parsedArgs: Record<string, unknown> = toolArgs;
    if (rawJsonOpen) {
      try {
        parsedArgs = JSON.parse(rawJsonText) as Record<string, unknown>;
      } catch {
        notify({ type: 'error', message: '原始 JSON 参数格式有误' });
        return;
      }
    }

    const imageBindings: McpImageBinding[] = [];
    if (imageFieldName && refs.length > 0 && projectId) {
      const targetMeta = toolProperties.find((p) => p.name === imageFieldName)?.meta;
      const isArray = targetMeta?.type === 'array';
      const toBind = isArray ? refs : refs.slice(0, 1);
      for (const r of toBind) {
        imageBindings.push({
          fieldName: imageFieldName,
          isArray,
          encoding: imageEncoding,
          source:
            r.source.type === 'project_file'
              ? { type: 'project_file', projectId, relPath: r.source.relPath }
              : { type: 'studio_asset', assetId: r.source.assetId },
        });
      }
    }

    setCallingMcp(true);
    setMcpResult(null);
    try {
      const res = await apiRequest<McpCallResult>('/api/director/mcp/call', {
        method: 'POST',
        body: JSON.stringify({
          serverId: activeServer.id,
          toolName: selectedToolName,
          args: parsedArgs,
          imageBindings,
          saveToProject:
            autoSaveDaily && projectId
              ? { projectId, shotId: activeShotId ?? undefined, targetDir: 'dailies' }
              : undefined,
        }),
      });
      setMcpResult(res);
      if (res.savedProjectFiles.length > 0) {
        await onProjectMutated();
      }
      notify({
        type: res.isError ? 'error' : 'success',
        message: res.isError
          ? 'MCP 工具返回错误，请查看下方输出'
          : `MCP 调用完成（${res.elapsedSec}s），获得 ${res.outputAssets.length} 个媒体产物`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '调用 MCP 工具失败',
      });
    } finally {
      setCallingMcp(false);
    }
  };

  return (
    <section className="flex h-full min-h-[560px] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xs">
      {/* Shared prompt & refs header */}
      <div className="space-y-3 border-b border-slate-200 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900">
            生成控制台
            {activeShotId && (
              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                {activeShotId}
              </span>
            )}
          </span>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={autoSaveDaily}
              onChange={(e) => setAutoSaveDaily(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            <span>自动存 dailies/</span>
          </label>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-slate-700">提示词 (Prompt)</span>
            {visualStyleAnchors && (
              <button
                type="button"
                onClick={() =>
                  onPromptChange(
                    prompt.trim()
                      ? `${prompt.trim()}, ${visualStyleAnchors}`
                      : visualStyleAnchors,
                  )
                }
                className="text-[10px] font-medium text-indigo-700 hover:underline"
              >
                + Style Bible 锚点
              </button>
            )}
          </div>
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            placeholder="描述画面构图、角色动作、运镜与光影；也可从左侧点击角色/场景的英文锁定词一键插入"
            className="w-full rounded-xl border border-slate-300 p-2.5 text-xs leading-relaxed focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-slate-700">负向提示词 (可选)</span>
            {globalNegativePrompt && (
              <button
                type="button"
                onClick={() => onNegativePromptChange(globalNegativePrompt)}
                className="text-[10px] font-medium text-slate-600 hover:underline"
              >
                填入全局负向词
              </button>
            )}
          </div>
          <input
            type="text"
            value={negativePrompt}
            onChange={(e) => onNegativePromptChange(e.target.value)}
            placeholder="3d clay render, mannequin, flickering face..."
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px]"
          />
        </div>

        {/* Active Reference images strip */}
        <div>
          <span className="mb-1 block text-[11px] font-medium text-slate-700">
            当前参考图 ({refs.length})
          </span>
          {refs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-400">
              从左侧素材库点击「+参考」或在 3D 预演台截帧添加
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {refs.map((r) => (
                <div
                  key={r.key}
                  className="relative h-14 w-14 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                  title={r.label}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.url} alt={r.label} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => onRemoveRef(r.key)}
                    aria-label="移除参考图"
                    className="absolute top-0.5 right-0.5 rounded-full bg-slate-900/75 p-0.5 text-white hover:bg-rose-600"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {(firstFrame || lastFrame) && (
          <div className="flex items-center gap-2">
            {firstFrame && (
              <div className="relative h-12 w-20 overflow-hidden rounded-lg border border-sky-300">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={firstFrame.url} alt="首帧" className="h-full w-full object-cover" />
                <span className="absolute bottom-0 left-0 bg-sky-600 px-1 text-[9px] text-white">
                  首帧
                </span>
                <button
                  type="button"
                  onClick={onClearFirstFrame}
                  className="absolute top-0.5 right-0.5 rounded-full bg-slate-900/75 p-0.5 text-white"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
            {lastFrame && (
              <div className="relative h-12 w-20 overflow-hidden rounded-lg border border-indigo-300">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={lastFrame.url} alt="尾帧" className="h-full w-full object-cover" />
                <span className="absolute bottom-0 left-0 bg-indigo-600 px-1 text-[9px] text-white">
                  尾帧
                </span>
                <button
                  type="button"
                  onClick={onClearLastFrame}
                  className="absolute top-0.5 right-0.5 rounded-full bg-slate-900/75 p-0.5 text-white"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Engine switcher */}
      <div className="grid grid-cols-2 gap-1 border-b border-slate-200 p-2">
        <button
          type="button"
          onClick={() => setEngineTab('h3')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
            engineTab === 'h3'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Clapperboard className="h-3.5 w-3.5" />
          <span>MiniMax-H3 视频</span>
        </button>
        <button
          type="button"
          onClick={() => setEngineTab('mcp')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
            engineTab === 'mcp'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Plug className="h-3.5 w-3.5" />
          <span>MCP 服务</span>
        </button>
      </div>

      {/* Engine body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {engineTab === 'h3' ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'ref2va', label: 'Ref2VA' },
                  { id: 'fl2va', label: 'FL2VA 首尾帧' },
                  { id: 't2va', label: 'T2VA 文生' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setH3Mode(m.id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                    h3Mode === m.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  分辨率
                </label>
                <select
                  value={resolutionIdx}
                  onChange={(e) => setResolutionIdx(Number.parseInt(e.target.value, 10))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  {H3_RESOLUTIONS.map((r, i) => (
                    <option key={r.label} value={i}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  帧数 (17k+5)
                </label>
                <select
                  value={length}
                  onChange={(e) => setLength(Number.parseInt(e.target.value, 10))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs"
                >
                  {H3_LENGTHS.map((l) => (
                    <option key={l} value={l}>
                      {l} 帧 (~{(l / 24).toFixed(1)}s)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  加速档位
                </label>
                <select
                  value={turboMode}
                  onChange={(e) =>
                    setTurboMode(e.target.value as 'turbo-4step' | 'turbo-8step' | 'full')
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <option value="turbo-4step">Turbo 4 步</option>
                  <option value="turbo-8step">Turbo 8 步</option>
                  <option value="full">完整质量</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  Seed (可选)
                </label>
                <input
                  type="text"
                  value={seedText}
                  onChange={(e) => setSeedText(e.target.value)}
                  placeholder="随机"
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={enableSwapLora}
                  onChange={(e) => setEnableSwapLora(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>启用换人 LoRA</span>
              </label>
              <select
                value={attentionMode}
                onChange={(e) =>
                  setAttentionMode(e.target.value as 'sdpa-flash' | 'scoped-sage')
                }
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
              >
                <option value="sdpa-flash">SDPA Flash</option>
                <option value="scoped-sage">SageAttention</option>
              </select>
            </div>

            <button
              type="button"
              disabled={submittingH3 || !selectedSession}
              onClick={() => void handleSubmitH3()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submittingH3 ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {submittingH3
                  ? '正在提交 H3 任务…'
                  : comfyReady
                    ? '提交 MiniMax-H3 生成视频'
                    : '提交 H3 视频（请先确保隧道就绪）'}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedServerId}
                onChange={(e) => {
                  setSelectedServerId(e.target.value);
                  setToolArgs({});
                }}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {enabledMcpServers.length === 0 ? (
                  <option value="">暂无已启用的 MCP 服务</option>
                ) : (
                  enabledMcpServers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.transport})
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={onOpenMcpConfig}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>配置</span>
              </button>
            </div>

            {activeServer && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-700">
                  MCP 工具
                </label>
                <select
                  value={selectedToolName}
                  onChange={(e) => {
                    setSelectedToolName(e.target.value);
                    setToolArgs({});
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                >
                  {activeServer.cachedTools.length === 0 ? (
                    <option value="">请先在配置中点击「测试发现」</option>
                  ) : (
                    activeServer.cachedTools.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name}
                      </option>
                    ))
                  )}
                </select>
                {activeTool?.description && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {activeTool.description}
                  </p>
                )}
              </div>
            )}

            {toolProperties.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
                {toolProperties.map(({ name, meta, required }) => {
                  const type = typeof meta.type === 'string' ? meta.type : 'string';
                  const enumVals = Array.isArray(meta.enum) ? meta.enum : null;
                  const val = toolArgs[name];
                  const isPromptField = /prompt|text|description/i.test(name);

                  return (
                    <div key={name}>
                      <div className="mb-0.5 flex items-center justify-between gap-1">
                        <label className="font-mono text-[10px] font-semibold text-slate-700">
                          {name}
                          {required && <span className="ml-0.5 text-rose-500">*</span>}
                        </label>
                        {isPromptField && (
                          <button
                            type="button"
                            onClick={() =>
                              setToolArgs((prev) => ({ ...prev, [name]: prompt }))
                            }
                            className="text-[10px] font-medium text-indigo-700 hover:underline"
                          >
                            填入当前提示词
                          </button>
                        )}
                      </div>
                      {enumVals ? (
                        <select
                          value={String(val ?? '')}
                          onChange={(e) =>
                            setToolArgs((prev) => ({ ...prev, [name]: e.target.value }))
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">默认</option>
                          {enumVals.map((ev) => (
                            <option key={String(ev)} value={String(ev)}>
                              {String(ev)}
                            </option>
                          ))}
                        </select>
                      ) : type === 'boolean' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(val)}
                          onChange={(e) =>
                            setToolArgs((prev) => ({ ...prev, [name]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300"
                        />
                      ) : type === 'number' || type === 'integer' ? (
                        <input
                          type="number"
                          step={type === 'integer' ? 1 : 'any'}
                          value={val === undefined ? '' : String(val)}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            setToolArgs((prev) => ({
                              ...prev,
                              [name]: e.target.value === '' ? undefined : num,
                            }));
                          }}
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                        />
                      ) : (
                        <input
                          type="text"
                          value={val === undefined ? '' : String(val)}
                          placeholder={
                            typeof meta.description === 'string'
                              ? meta.description.slice(0, 60)
                              : ''
                          }
                          onChange={(e) =>
                            setToolArgs((prev) => ({ ...prev, [name]: e.target.value }))
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Image binding */}
            {refs.length > 0 && toolProperties.length > 0 && (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-2">
                <div>
                  <label className="mb-0.5 block text-[10px] font-medium text-indigo-800">
                    绑定参考图到参数
                  </label>
                  <select
                    value={imageFieldName}
                    onChange={(e) => setImageFieldName(e.target.value)}
                    className="w-full rounded border border-indigo-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                  >
                    <option value="">不自动注入</option>
                    {toolProperties.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-medium text-indigo-800">
                    传输编码
                  </label>
                  <select
                    value={imageEncoding}
                    onChange={(e) =>
                      setImageEncoding(
                        e.target.value as 'local_path' | 'data_uri' | 'base64',
                      )
                    }
                    className="w-full rounded border border-indigo-200 bg-white px-1.5 py-1 text-[11px]"
                  >
                    <option value="data_uri">Data URI</option>
                    <option value="base64">纯 Base64</option>
                    <option value="local_path">本地绝对路径</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={() => setRawJsonOpen((o) => !o)}
                className="text-[11px] font-medium text-slate-600 hover:underline"
              >
                {rawJsonOpen ? '收起原始 JSON 参数' : '展开原始 JSON 参数编辑器'}
              </button>
              {rawJsonOpen && (
                <textarea
                  rows={5}
                  value={rawJsonText}
                  onChange={(e) => setRawJsonText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-950 p-2 font-mono text-[11px] text-slate-100"
                />
              )}
            </div>

            <button
              type="button"
              disabled={callingMcp || !activeServer || !selectedToolName}
              onClick={() => void handleCallMcp()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {callingMcp ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plug className="h-4 w-4" />
              )}
              <span>{callingMcp ? '正在调用 MCP 工具…' : '调用 MCP 生成图片 / 视频'}</span>
            </button>

            {mcpResult && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span className="font-semibold">
                    {mcpResult.serverName} · {mcpResult.toolName}
                  </span>
                  <span>{mcpResult.elapsedSec}s</span>
                </div>
                {mcpResult.outputAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                  >
                    {asset.kind === 'video' ? (
                      <video src={asset.url} controls className="max-h-48 w-full bg-black" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={asset.url} alt={asset.filename} className="max-h-48 w-full object-contain bg-slate-100" />
                    )}
                    <div className="flex gap-1 border-t border-slate-100 p-1.5">
                      <button
                        type="button"
                        onClick={() => onAddRefFromStudioAsset(asset, `MCP · ${asset.filename}`)}
                        className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white"
                      >
                        + 参考图
                      </button>
                      {asset.kind === 'image' && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetFirstFrameFromStudioAsset(asset, `MCP · ${asset.filename}`)
                          }
                          className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-800"
                        >
                          设为 H3 首帧
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {mcpResult.textOutputs.length > 0 && (
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-2 font-mono text-[10px] text-slate-700">
                    {mcpResult.textOutputs.join('\n\n')}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
