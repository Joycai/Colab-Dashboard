'use client';

import { useEffect, useState } from 'react';
import { Clapperboard, Plug, X } from 'lucide-react';
import { H3GenerationTab } from '@/components/director/generation/h3-generation-tab';
import { McpGenerationTab } from '@/components/director/generation/mcp-generation-tab';
import type { PublicMcpServerConfig } from '@/lib/schemas/director';
import type { PublicStudioAsset, PublicStudioJob } from '@/lib/schemas/studio';
import type { SelectedReferenceItem } from './project-asset-panel';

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
  onSetFirstFrameFromStudioAsset: (
    asset: PublicStudioAsset,
    label: string,
  ) => void;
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

  return (
    <section className="flex h-full min-h-[560px] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xs">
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
            <span className="text-[11px] font-medium text-slate-700">
              提示词 (Prompt)
            </span>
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
            <span className="text-[11px] font-medium text-slate-700">
              负向提示词 (可选)
            </span>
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
                  <img
                    src={r.url}
                    alt={r.label}
                    className="h-full w-full object-cover"
                  />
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
                <img
                  src={firstFrame.url}
                  alt="首帧"
                  className="h-full w-full object-cover"
                />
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
                <img
                  src={lastFrame.url}
                  alt="尾帧"
                  className="h-full w-full object-cover"
                />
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

      <div className="flex-1 overflow-y-auto p-3.5">
        {engineTab === 'h3' ? (
          <H3GenerationTab
            projectId={projectId}
            prompt={prompt}
            refs={refs}
            firstFrame={firstFrame}
            lastFrame={lastFrame}
            selectedSession={selectedSession}
            comfyReady={comfyReady}
            gpuModel={gpuModel}
            autoSaveDaily={autoSaveDaily}
            onH3JobSubmitted={onH3JobSubmitted}
            notify={notify}
          />
        ) : (
          <McpGenerationTab
            projectId={projectId}
            activeShotId={activeShotId}
            prompt={prompt}
            refs={refs}
            autoSaveDaily={autoSaveDaily}
            mcpServers={mcpServers}
            onOpenMcpConfig={onOpenMcpConfig}
            onAddRefFromStudioAsset={onAddRefFromStudioAsset}
            onSetFirstFrameFromStudioAsset={onSetFirstFrameFromStudioAsset}
            onProjectMutated={onProjectMutated}
            notify={notify}
          />
        )}
      </div>
    </section>
  );
}
