'use client';

import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type {
  MiniMaxH3StudioMode,
  PublicStudioAsset,
  PublicStudioJob,
} from '@/lib/schemas/studio';
import {
  MINIMAX_H3_DIRECTOR_LENGTHS,
  MINIMAX_H3_DIRECTOR_RESOLUTIONS,
} from '@/lib/studio/models/minimax-h3';
import type { SelectedReferenceItem } from '../project-asset-panel';

interface H3GenerationTabProps {
  projectId: string | null;
  prompt: string;
  refs: SelectedReferenceItem[];
  firstFrame: SelectedReferenceItem | null;
  lastFrame: SelectedReferenceItem | null;
  selectedSession: string | null;
  comfyReady: boolean;
  gpuModel?: string;
  autoSaveDaily: boolean;
  onH3JobSubmitted: (job: PublicStudioJob, autoSaveDaily: boolean) => void;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

export function H3GenerationTab({
  projectId,
  prompt,
  refs,
  firstFrame,
  lastFrame,
  selectedSession,
  comfyReady,
  gpuModel,
  autoSaveDaily,
  onH3JobSubmitted,
  notify,
}: H3GenerationTabProps) {
  const [h3Mode, setH3Mode] = useState<MiniMaxH3StudioMode>('ref2va');
  const [resolutionIdx, setResolutionIdx] = useState(0);
  const [length, setLength] = useState(124);
  const [turboMode, setTurboMode] = useState<
    'turbo-4step' | 'turbo-8step' | 'full'
  >('turbo-4step');
  const [attentionMode, setAttentionMode] = useState<
    'sdpa-flash' | 'scoped-sage'
  >('sdpa-flash');
  const [enableSwapLora, setEnableSwapLora] = useState(false);
  const [seedText, setSeedText] = useState('');
  const [submittingH3, setSubmittingH3] = useState(false);

  const stageRefToStudio = async (
    item: SelectedReferenceItem,
  ): Promise<string> => {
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
      notify({
        type: 'error',
        message: '请先在顶部选择或启动一个 Colab GPU 实例',
      });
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
        h3Mode === 'fl2va' && firstFrame
          ? await stageRefToStudio(firstFrame)
          : undefined;
      const lastFrameAssetId =
        h3Mode === 'fl2va' && lastFrame
          ? await stageRefToStudio(lastFrame)
          : undefined;

      const res =
        MINIMAX_H3_DIRECTOR_RESOLUTIONS[resolutionIdx] ??
        MINIMAX_H3_DIRECTOR_RESOLUTIONS[0];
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
        message:
          err instanceof ApiClientError
            ? err.message
            : err instanceof Error
              ? err.message
              : '提交视频任务失败',
      });
    } finally {
      setSubmittingH3(false);
    }
  };

  return (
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
            onChange={(e) =>
              setResolutionIdx(Number.parseInt(e.target.value, 10))
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
          >
            {MINIMAX_H3_DIRECTOR_RESOLUTIONS.map((r, i) => (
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
            {MINIMAX_H3_DIRECTOR_LENGTHS.map((l) => (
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
              setTurboMode(
                e.target.value as 'turbo-4step' | 'turbo-8step' | 'full',
              )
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
  );
}
