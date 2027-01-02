'use client';

import { Check, Copy, Image as ImageIcon, Loader2, Plus, Sparkles } from 'lucide-react';
import type {
  DirectorContinuationOption,
  DirectorContinuationResponse,
  DirectorProjectDetail,
} from '@/lib/schemas/director';
import type { SelectedReferenceItem } from '../project-asset-panel';

const FLOW_MODE_LABELS: Record<
  DirectorContinuationOption['recommendedFlowMode'],
  string
> = {
  extend: 'Flow · Extend',
  frames_to_video: 'Flow · Frames',
  ingredients_to_video: 'Flow · Ingredients',
};

const TRANSITION_LABELS: Record<
  DirectorContinuationOption['transitionType'],
  string
> = {
  extend: '顺延续拍',
  cut: '同场切镜',
  'reverse-shot': '正反打',
  'new-scene': '转场新场景',
};

interface StoryContinuationComposerProps {
  project: DirectorProjectDetail;
  selectedCharIds: string[];
  onToggleCharacter: (id: string) => void;
  selectedSceneId: string;
  onSelectSceneId: (id: string) => void;
  clipSummary: string;
  onChangeClipSummary: (value: string) => void;
  directionHint: string;
  onChangeDirectionHint: (value: string) => void;
  generating: boolean;
  onGenerate: () => void;
  result: DirectorContinuationResponse | null;
  copiedId: string | null;
  onCopyText: (key: string, text: string) => void;
  extractedFrames: SelectedReferenceItem[];
  firstFrame: SelectedReferenceItem | null;
  onApplyVideoPrompt: (
    prompt: string,
    ensureFrame?: SelectedReferenceItem | null,
  ) => void;
  onApplyRefImagePrompt: (prompt: string) => void;
  onAddShotFromOption: (opt: DirectorContinuationOption) => void;
}

export function StoryContinuationComposer({
  project,
  selectedCharIds,
  onToggleCharacter,
  selectedSceneId,
  onSelectSceneId,
  clipSummary,
  onChangeClipSummary,
  directionHint,
  onChangeDirectionHint,
  generating,
  onGenerate,
  result,
  copiedId,
  onCopyText,
  extractedFrames,
  firstFrame,
  onApplyVideoPrompt,
  onApplyRefImagePrompt,
  onAddShotFromOption,
}: StoryContinuationComposerProps) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-slate-500">角色：</span>
        {project.references.characters.map((c) => {
          const checked = selectedCharIds.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onToggleCharacter(c.id)}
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
            onChange={(e) => onSelectSceneId(e.target.value)}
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
        onChange={(e) => onChangeClipSummary(e.target.value)}
        placeholder="简述上一段 Google Flow 视频里发生了什么（例如：林知微推开藏宝阁二楼木门，月光洒在灰尘和木匣上，她停步看向发光的紫色吊坠…）"
        className="w-full rounded-xl border border-slate-300 p-2.5 text-xs focus:border-slate-900 focus:outline-none"
      />

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={directionHint}
          onChange={(e) => onChangeDirectionHint(e.target.value)}
          placeholder="期望发展方向（可选，如：更悬疑 / 触发变身 / 切特写反打）"
          className="min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
        />
        <button
          type="button"
          disabled={generating || !clipSummary.trim()}
          onClick={onGenerate}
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
                    onClick={() => onCopyText(`${opt.id}-v`, opt.flowVideoPrompt)}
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
                        onCopyText(`${opt.id}-img`, opt.referenceImagePrompt)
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
    </>
  );
}
