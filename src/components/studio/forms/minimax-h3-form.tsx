'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Crop,
  Film,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type {
  MiniMaxH3AttentionMode,
  MiniMaxH3TurboMode,
} from '@/lib/schemas/deployment';
import type {
  MiniMaxH3GenerateParams,
  MiniMaxH3StudioMode,
  PublicStudioAsset,
  PublicStudioJob,
} from '@/lib/schemas/studio';
import {
  getMiniMaxH3LoraResolutionHint,
  isFarFromPixelBudget,
  MINIMAX_H3_ASPECT_PRESETS,
  MINIMAX_H3_DURATION_PRESETS,
  snapToMultipleOf32,
} from '@/lib/studio/models/minimax-h3';
import { useConsole } from '@/components/console-provider';
import { ImageCropperModal } from '@/components/studio/image-cropper-modal';

export interface MiniMaxH3FormDraft {
  mode: MiniMaxH3StudioMode;
  prompt: string;
  width: number;
  height: number;
  length: number;
  turboMode: MiniMaxH3TurboMode;
  attentionMode: MiniMaxH3AttentionMode;
  refImageSize: 'match' | 'max';
  seedText: string;
  cfg: number;
  refAssets: PublicStudioAsset[];
  refVideoAssets: PublicStudioAsset[];
  keepRefVideoAudio: boolean;
  enableCharacterSwapLora: boolean;
  characterSwapLoraStrength: number;
  firstFrameAsset: PublicStudioAsset | null;
  lastFrameAsset: PublicStudioAsset | null;
}

export function createDefaultMiniMaxH3Draft(): MiniMaxH3FormDraft {
  return {
    mode: 'ref2va',
    prompt: '',
    width: 896,
    height: 512,
    length: 124,
    turboMode: 'turbo-4step',
    attentionMode: 'sdpa-flash',
    refImageSize: 'match',
    seedText: '',
    cfg: 4.5,
    refAssets: [],
    refVideoAssets: [],
    keepRefVideoAudio: false,
    enableCharacterSwapLora: false,
    characterSwapLoraStrength: 1.0,
    firstFrameAsset: null,
    lastFrameAsset: null,
  };
}

function formatAspectRatio(width: number, height: number): string {
  let a = Math.abs(Math.round(width));
  let b = Math.abs(Math.round(height));
  if (a === 0 || b === 0) return '—';
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return `${Math.round(width) / a}:${Math.round(height) / a}`;
}

interface MiniMaxH3FormProps {
  draft: MiniMaxH3FormDraft;
  onChange: (next: MiniMaxH3FormDraft) => void;
  sessionName: string | null;
  gpuModel: string | null;
  comfyReady: boolean;
  isMock: boolean;
  availableLoras?: string[];
  onJobCreated: (job: PublicStudioJob) => void;
}

export function MiniMaxH3Form({
  draft,
  onChange,
  sessionName,
  gpuModel,
  comfyReady,
  isMock,
  availableLoras = [],
  onJobCreated,
}: MiniMaxH3FormProps) {
  const { notify } = useConsole();

  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customSizeOpen, setCustomSizeOpen] = useState(false);
  const [widthText, setWidthText] = useState(() => String(draft.width));
  const [heightText, setHeightText] = useState(() => String(draft.height));

  useEffect(() => {
    setWidthText(String(draft.width));
    setHeightText(String(draft.height));
  }, [draft.width, draft.height]);

  const loraHint = getMiniMaxH3LoraResolutionHint(draft.mode, draft.turboMode);
  const matchesPreset =
    MINIMAX_H3_ASPECT_PRESETS.some(
      (preset) => preset.width === draft.width && preset.height === draft.height,
    ) ||
    Boolean(
      loraHint?.presets.some(
        (preset) => preset.width === draft.width && preset.height === draft.height,
      ),
    );
  const showCustom = customSizeOpen || !matchesPreset;

  const commitCustomDimensions = (rawW = widthText, rawH = heightText) => {
    const parsedW = Number.parseInt(rawW.trim(), 10);
    const parsedH = Number.parseInt(rawH.trim(), 10);
    const nextWidth = Number.isFinite(parsedW)
      ? snapToMultipleOf32(parsedW)
      : snapToMultipleOf32(draft.width);
    const nextHeight = Number.isFinite(parsedH)
      ? snapToMultipleOf32(parsedH)
      : snapToMultipleOf32(draft.height);
    setWidthText(String(nextWidth));
    setHeightText(String(nextHeight));
    if (nextWidth !== draft.width || nextHeight !== draft.height) {
      onChange({ ...draft, width: nextWidth, height: nextHeight });
    }
  };

  const parsedCustomW = Number.parseInt(widthText.trim(), 10);
  const parsedCustomH = Number.parseInt(heightText.trim(), 10);
  const previewWidth =
    showCustom && Number.isFinite(parsedCustomW)
      ? snapToMultipleOf32(parsedCustomW)
      : draft.width;
  const previewHeight =
    showCustom && Number.isFinite(parsedCustomH)
      ? snapToMultipleOf32(parsedCustomH)
      : draft.height;

  const [cropSource, setCropSource] = useState<{
    url: string;
    filename: string;
    revokeOnClose: boolean;
    targetSlot: 'ref' | 'first' | 'last';
    replaceIndex?: number;
  } | null>(null);

  const cropUrlRef = useRef<string | null>(null);
  useEffect(() => {
    cropUrlRef.current = cropSource?.revokeOnClose ? cropSource.url : null;
  }, [cropSource]);
  useEffect(() => {
    return () => {
      if (cropUrlRef.current) {
        URL.revokeObjectURL(cropUrlRef.current);
      }
    };
  }, []);

  const uploadBlobAsAsset = async (
    blob: Blob,
    filename: string,
  ): Promise<PublicStudioAsset> => {
    const form = new FormData();
    form.append('file', blob, filename);
    return apiRequest<PublicStudioAsset>('/api/studio/uploads', {
      method: 'POST',
      body: form,
    });
  };

  const handleFileInput = async (
    file: File | undefined,
    slot: 'ref' | 'first' | 'last',
  ) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const uploaded = await uploadBlobAsAsset(file, file.name);
      if (slot === 'ref') {
        if (draft.refAssets.length >= 3) {
          notify({ type: 'error', message: 'Ref2VA 最多支持 3 张参考图。' });
          return;
        }
        onChange({
          ...draft,
          refAssets: [...draft.refAssets, uploaded],
        });
      } else if (slot === 'first') {
        onChange({ ...draft, firstFrameAsset: uploaded });
      } else {
        onChange({ ...draft, lastFrameAsset: uploaded });
      }
      notify({ type: 'success', message: `已上传 ${uploaded.filename}` });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '上传图片失败',
      });
    } finally {
      setUploadingSlot(null);
    }
  };

  const openLocalCropper = (
    file: File | undefined,
    targetSlot: 'ref' | 'first' | 'last',
  ) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCropSource({
      url,
      filename: file.name,
      revokeOnClose: true,
      targetSlot,
    });
  };

  const closeCropper = () => {
    if (cropSource?.revokeOnClose) {
      URL.revokeObjectURL(cropSource.url);
    }
    setCropSource(null);
  };

  const insertPictureTag = (indexOneBased: number) => {
    const tag = `<Picture ${indexOneBased}>`;
    const suffix = draft.prompt && !draft.prompt.endsWith(' ') ? ' ' : '';
    onChange({
      ...draft,
      prompt: `${draft.prompt}${suffix}${tag}`,
    });
  };

  const insertVideoTag = (indexOneBased: number) => {
    const tag = `<Video ${indexOneBased}>`;
    const suffix = draft.prompt && !draft.prompt.endsWith(' ') ? ' ' : '';
    onChange({
      ...draft,
      prompt: `${draft.prompt}${suffix}${tag}`,
    });
  };

  const handleVideoFileInput = async (file: File | undefined) => {
    if (!file) return;
    if (draft.refVideoAssets.length >= 3) {
      notify({ type: 'error', message: 'Ref2VA 最多支持 3 段参考视频。' });
      return;
    }
    setUploadingSlot('ref-video');
    try {
      const uploaded = await uploadBlobAsAsset(file, file.name);
      onChange({
        ...draft,
        refVideoAssets: [...draft.refVideoAssets, uploaded],
      });
      notify({
        type: 'success',
        message: `已上传参考视频 ${uploaded.filename}`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '上传参考视频失败',
      });
    } finally {
      setUploadingSlot(null);
    }
  };

  const hasCharacterSwapLora = availableLoras.some((name) =>
    /character_swap.*\.safetensors$/i.test(name),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionName) {
      notify({
        type: 'error',
        message: '请先在顶部选择一个运行中 GPU 实例。',
      });
      return;
    }

    if (!comfyReady && !isMock) {
      notify({
        type: 'error',
        message:
          '当前实例 ComfyUI 尚未连接，请先在顶部点击「一键准备环境」或「直连已有 ComfyUI」。',
      });
      return;
    }

    if (!draft.prompt.trim()) {
      notify({ type: 'error', message: '请输入视频描述提示词。' });
      return;
    }

    if (
      draft.mode === 'ref2va' &&
      draft.refAssets.length === 0 &&
      draft.refVideoAssets.length === 0
    ) {
      notify({
        type: 'error',
        message: 'Ref2VA 模式至少需要上传 1 张参考图或 1 段参考视频。',
      });
      return;
    }

    if (draft.mode === 'fl2va' && !draft.firstFrameAsset) {
      notify({
        type: 'error',
        message: 'FL2VA 模式必须上传首帧图片。',
      });
      return;
    }

    const parsedSeed = draft.seedText.trim()
      ? Number.parseInt(draft.seedText.trim(), 10)
      : undefined;

    const rawW = Number.parseInt(widthText.trim(), 10);
    const rawH = Number.parseInt(heightText.trim(), 10);
    const width = snapToMultipleOf32(
      showCustom && Number.isFinite(rawW) ? rawW : draft.width,
    );
    const height = snapToMultipleOf32(
      showCustom && Number.isFinite(rawH) ? rawH : draft.height,
    );
    if (width !== draft.width || height !== draft.height) {
      onChange({ ...draft, width, height });
    }

    const params: MiniMaxH3GenerateParams = {
      modelId: 'minimax-h3',
      mode: draft.mode,
      prompt: draft.prompt.trim(),
      width,
      height,
      length: draft.length,
      turboMode: draft.turboMode,
      attentionMode: draft.attentionMode,
      refImageSize: draft.refImageSize,
      ...(Number.isFinite(parsedSeed) && parsedSeed! >= 0
        ? { seed: parsedSeed }
        : {}),
      cfg: draft.cfg,
      refAssetIds: draft.refAssets.map((a) => a.id),
      refVideoAssetIds: draft.refVideoAssets.map((a) => a.id),
      keepRefVideoAudio: draft.keepRefVideoAudio,
      enableCharacterSwapLora: draft.enableCharacterSwapLora,
      characterSwapLoraStrength: draft.characterSwapLoraStrength,
      ...(draft.firstFrameAsset
        ? { firstFrameAssetId: draft.firstFrameAsset.id }
        : {}),
      ...(draft.lastFrameAsset
        ? { lastFrameAssetId: draft.lastFrameAsset.id }
        : {}),
    };

    setSubmitting(true);
    try {
      const created = await apiRequest<PublicStudioJob>('/api/studio/jobs', {
        method: 'POST',
        body: JSON.stringify({
          sessionName,
          ...(gpuModel &&
          ['T4', 'L4', 'G4', 'A100', 'H100'].includes(gpuModel.toUpperCase())
            ? { gpuModel: gpuModel.toUpperCase() }
            : {}),
          modality: 'video',
          params,
        }),
      });
      onJobCreated(created);
      notify({
        type: 'success',
        message: '视频生成任务已提交，请在右侧实时查看进度。',
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '提交生成任务失败',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Video className="h-4.5 w-4.5 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            MiniMax-H3 视频生成
          </h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          24fps · 32kHz 原生音画
        </span>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
        {(
          [
            { id: 'ref2va', label: 'Ref2VA 图/视频参考' },
            { id: 'fl2va', label: 'FL2VA 首尾帧' },
            { id: 't2va', label: 'T2VA 纯文生' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange({ ...draft, mode: item.id })}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              draft.mode === item.id
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Mode-specific image inputs */}
      {draft.mode === 'ref2va' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              参考图 ({draft.refAssets.length}/3)
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
              <Crop className="h-3 w-3" />
              <span>从设定图裁切导入</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  openLocalCropper(e.target.files?.[0], 'ref');
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {draft.refAssets.map((asset, index) => (
              <div
                key={asset.id}
                className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={asset.url}
                  alt={asset.filename}
                  className="h-24 w-full object-cover"
                />
                <div className="flex items-center justify-between gap-1 bg-white px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => insertPictureTag(index + 1)}
                    title="点击插入到提示词"
                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800 hover:bg-slate-200"
                  >
                    &lt;Picture {index + 1}&gt;
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCropSource({
                          url: asset.url,
                          filename: asset.filename,
                          revokeOnClose: false,
                          targetSlot: 'ref',
                        })
                      }
                      title="裁切此图"
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      <Crop className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...draft,
                          refAssets: draft.refAssets.filter(
                            (item) => item.id !== asset.id,
                          ),
                        })
                      }
                      title="移除"
                      className="rounded p-0.5 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {draft.refAssets.length < 3 && (
              <label className="flex h-[122px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-2 text-center text-[11px] text-slate-500 hover:border-slate-400 hover:bg-slate-100/70">
                {uploadingSlot === 'ref' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                ) : (
                  <ImagePlus className="h-4 w-4 text-slate-600" />
                )}
                <span>上传参考图</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleFileInput(e.target.files?.[0], 'ref');
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            提示：在 Prompt 中使用 <code className="font-mono">&lt;Picture 1&gt;</code>、
            <code className="font-mono">&lt;Picture 2&gt;</code> 指代对应参考图；点击标签可直接插入。
          </p>

          {/* Reference Videos (<Video 1..3>) */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                参考视频 ({draft.refVideoAssets.length}/3 · 复用动作/运镜/场景替换)
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.keepRefVideoAudio}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      keepRefVideoAudio: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>保留参考视频原音轨</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {draft.refVideoAssets.map((asset, index) => (
                <div
                  key={asset.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                >
                  <video
                    src={asset.url}
                    muted
                    playsInline
                    preload="metadata"
                    className="h-24 w-full bg-slate-950 object-cover"
                  />
                  <div className="flex items-center justify-between gap-1 bg-white px-1.5 py-1">
                    <button
                      type="button"
                      onClick={() => insertVideoTag(index + 1)}
                      title="点击插入到提示词"
                      className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      &lt;Video {index + 1}&gt;
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...draft,
                          refVideoAssets: draft.refVideoAssets.filter(
                            (item) => item.id !== asset.id,
                          ),
                        })
                      }
                      title="移除参考视频"
                      className="rounded p-0.5 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}

              {draft.refVideoAssets.length < 3 && (
                <label className="flex h-[122px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-2 text-center text-[11px] text-slate-500 hover:border-slate-400 hover:bg-slate-100/70">
                  {uploadingSlot === 'ref-video' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                  ) : (
                    <Film className="h-4 w-4 text-slate-600" />
                  )}
                  <span>上传参考视频</span>
                  <span className="text-[10px] text-slate-400">
                    MP4/MOV/WebM · 2–15s
                  </span>
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm"
                    className="hidden"
                    onChange={(e) => {
                      void handleVideoFileInput(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            <p className="text-[11px] text-slate-500">
              建议使用 2–15 秒（≥5 帧）参考视频，在 Prompt 中配合{' '}
              <code className="font-mono">&lt;Video 1&gt;</code>（动作/运镜）与{' '}
              <code className="font-mono">&lt;Picture 1&gt;</code>（新角色/新场景）实现基于视频参考的换人与重制。
            </p>
          </div>

          {/* Community Video Character-Swap LoRA & Quick Prompts */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.enableCharacterSwapLora}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      enableCharacterSwapLora: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <Users className="h-3.5 w-3.5 text-slate-700" />
                <span>启用视频换人 LoRA (h3_character_swap_v1.5)</span>
              </label>

              {availableLoras.length > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    hasCharacterSwapLora
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {hasCharacterSwapLora
                    ? '远端 LoRA 已就绪'
                    : '需在一键准备中开启 Swap LoRA'}
                </span>
              )}
            </div>

            {draft.enableCharacterSwapLora && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="minimax-swap-lora-strength"
                  className="text-[11px] text-slate-600"
                >
                  LoRA 权重强度:
                </label>
                <input
                  id="minimax-swap-lora-strength"
                  type="number"
                  step="any"
                  min={0}
                  max={2}
                  value={draft.characterSwapLoraStrength}
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    onChange({
                      ...draft,
                      characterSwapLoraStrength: Number.isFinite(parsed)
                        ? Math.min(2, Math.max(0, parsed))
                        : 1.0,
                    });
                  }}
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    enableCharacterSwapLora: true,
                    prompt:
                      'Replace the main character in <Video 1> with the character from <Picture 1>. Preserve the exact body motion, timing, camera movement, and lighting of <Video 1>, keeping <Picture 1> identity and outfit consistent.',
                  })
                }
                className="btn-press rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                动作复用 + 换角色
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    enableCharacterSwapLora: true,
                    prompt:
                      'Follow the human pose, motion trajectory, and camera movement from <Video 1>, starring the character from <Picture 1> inside the new environment shown in <Picture 2>. Match natural lighting and shadows.',
                  })
                }
                className="btn-press rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                动作复用 + 换角色与场景
              </button>
            </div>
          </div>
        </div>
      )}

      {draft.mode === 'fl2va' && (
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              {
                key: 'first' as const,
                label: '首帧（必填）',
                asset: draft.firstFrameAsset,
                clear: () => onChange({ ...draft, firstFrameAsset: null }),
              },
              {
                key: 'last' as const,
                label: '尾帧（可选）',
                asset: draft.lastFrameAsset,
                clear: () => onChange({ ...draft, lastFrameAsset: null }),
              },
            ] as const
          ).map((slot) => (
            <div key={slot.key} className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-800">
                {slot.label}
              </span>
              {slot.asset ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={slot.asset.url}
                    alt={slot.asset.filename}
                    className="h-24 w-full object-cover"
                  />
                  <div className="flex items-center justify-between bg-white px-2 py-1 text-[11px]">
                    <span className="truncate text-slate-600">
                      {slot.asset.filename}
                    </span>
                    <button
                      type="button"
                      onClick={slot.clear}
                      className="text-rose-600 hover:underline"
                    >
                      移除
                    </button>
                  </div>
                </div>
              ) : (
                <label className="flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-[11px] text-slate-500 hover:border-slate-400">
                  {uploadingSlot === slot.key ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                  <span>点击上传{slot.key === 'first' ? '首帧' : '尾帧'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleFileInput(e.target.files?.[0], slot.key);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Prompt */}
      <div className="space-y-1.5">
        <label
          htmlFor="studio-minimax-prompt"
          className="text-xs font-semibold text-slate-800"
        >
          画面与声音提示词（支持中英文）
        </label>
        <textarea
          id="studio-minimax-prompt"
          rows={4}
          value={draft.prompt}
          onChange={(e) => onChange({ ...draft, prompt: e.target.value })}
          placeholder="例如：电影感现代国风仙侠镜头。<Picture 1>中的少女漫步在青石板古镇长街，微风吹动薄纱与衣袖，自然古镇黄昏氛围音，隐约传来悠扬古筝声。"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />
      </div>

      {/* Aspect Ratio */}
      <div className="space-y-2">
        <span className="text-xs font-semibold text-slate-800">
          画幅与分辨率（预设 / 自定义，自动对齐 32 倍数）
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {MINIMAX_H3_ASPECT_PRESETS.map((preset) => {
            const active =
              !showCustom &&
              draft.width === preset.width &&
              draft.height === preset.height;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setCustomSizeOpen(false);
                  onChange({
                    ...draft,
                    width: preset.width,
                    height: preset.height,
                  });
                }}
                className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-[11px] font-semibold">{preset.label}</div>
                <div
                  className={`mt-0.5 text-[10px] ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {preset.note}
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setCustomSizeOpen(true)}
            className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
              showCustom
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <div className="text-[11px] font-semibold">自定义尺寸</div>
            <div
              className={`mt-0.5 text-[10px] ${
                showCustom ? 'text-slate-300' : 'text-slate-500'
              }`}
            >
              256–1920，自动对齐 32 倍数
            </div>
          </button>
        </div>

        {showCustom && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="studio-minimax-width"
                  className="text-[11px] font-medium text-slate-700"
                >
                  宽度（px）
                </label>
                <input
                  id="studio-minimax-width"
                  type="number"
                  min={256}
                  max={1920}
                  step={1}
                  value={widthText}
                  onChange={(e) => setWidthText(e.target.value)}
                  onBlur={() => commitCustomDimensions()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitCustomDimensions();
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="studio-minimax-height"
                  className="text-[11px] font-medium text-slate-700"
                >
                  高度（px）
                </label>
                <input
                  id="studio-minimax-height"
                  type="number"
                  min={256}
                  max={1920}
                  step={1}
                  value={heightText}
                  onChange={(e) => setHeightText(e.target.value)}
                  onBlur={() => commitCustomDimensions()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitCustomDimensions();
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="text-[11px] text-slate-600">
              {previewWidth}×{previewHeight} ·{' '}
              {formatAspectRatio(previewWidth, previewHeight)} ·{' '}
              {((previewWidth * previewHeight) / 1_000_000).toFixed(2)} MP
            </div>
          </div>
        )}

        {loraHint && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="text-[11px] font-semibold text-slate-800">
              Turbo LoRA 推荐：{loraHint.loraLabel}
            </div>
            {loraHint.presets.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5">
                {loraHint.presets.map((preset) => {
                  const active =
                    !showCustom &&
                    draft.width === preset.width &&
                    draft.height === preset.height;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCustomSizeOpen(false);
                        onChange({
                          ...draft,
                          width: preset.width,
                          height: preset.height,
                        });
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold">
                          {preset.label}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-medium ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          LoRA 推荐
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {preset.note}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="text-[10px] text-slate-500">{loraHint.note}</div>
            {loraHint.pixelBudget !== null &&
              loraHint.trainedResolution !== null &&
              isFarFromPixelBudget(
                draft.width,
                draft.height,
                loraHint.pixelBudget,
              ) && (
                <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    当前 {draft.width}×{draft.height}（
                    {((draft.width * draft.height) / 1_000_000).toFixed(2)} MP）偏离{' '}
                    {loraHint.trainedResolution} 训练像素预算（约{' '}
                    {(loraHint.pixelBudget / 1_000_000).toFixed(2)} MP），可能影响画质
                  </span>
                </div>
              )}
          </div>
        )}
      </div>

      {/* Duration & Turbo Mode */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label
            htmlFor="studio-minimax-length"
            className="text-xs font-semibold text-slate-800"
          >
            视频时长 (17k+5 帧)
          </label>
          <select
            id="studio-minimax-length"
            value={draft.length}
            onChange={(e) =>
              onChange({ ...draft, length: Number.parseInt(e.target.value, 10) })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            {MINIMAX_H3_DURATION_PRESETS.map((item) => (
              <option key={item.length} value={item.length}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="studio-minimax-turbo"
            className="text-xs font-semibold text-slate-800"
          >
            采样加速档位
          </label>
          <select
            id="studio-minimax-turbo"
            value={draft.turboMode}
            onChange={(e) =>
              onChange({
                ...draft,
                turboMode: e.target.value as MiniMaxH3TurboMode,
              })
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="turbo-4step">4-Step Turbo（极速推荐）</option>
            <option value="turbo-8step">8-Step Turbo（FL2VA 均衡）</option>
            <option value="base-30step">30-Step Base（原版质量）</option>
          </select>
        </div>
      </div>

      {/* Advanced section */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70">
        <button
          type="button"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-700"
        >
          <span>高级参数（Seed / Attention / Ref 尺寸）</span>
          <ChevronDown
            data-open={advancedOpen ? 'true' : 'false'}
            className="disclosure-chevron h-3.5 w-3.5"
          />
        </button>

        {advancedOpen && (
          <div className="disclosure-panel grid grid-cols-2 gap-3 border-t border-slate-200 p-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium text-slate-700">
                随机种子（留空随机）
              </label>
              <input
                type="number"
                min={0}
                max={2147483647}
                value={draft.seedText}
                onChange={(e) => onChange({ ...draft, seedText: e.target.value })}
                placeholder="自动随机"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium text-slate-700">Attention 引擎</label>
              <select
                value={draft.attentionMode}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    attentionMode: e.target.value as MiniMaxH3AttentionMode,
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="sdpa-flash">PyTorch SDPA（稳定优先）</option>
                <option value="scoped-sage">
                  Scoped SageAttention（不兼容自动降级 SDPA）
                </option>
              </select>
            </div>

            {draft.mode === 'ref2va' && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700">参考图缩放</label>
                <select
                  value={draft.refImageSize}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      refImageSize: e.target.value as 'match' | 'max',
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="match">match（按长短边自动匹配）</option>
                  <option value="max">max（保留更高细节）</option>
                </select>
              </div>
            )}

            {draft.turboMode === 'base-30step' && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700">CFG 强度</label>
                <input
                  type="number"
                  step="any"
                  min={1}
                  max={12}
                  value={draft.cfg}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      cfg: Number.parseFloat(e.target.value) || 4.5,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            )}
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting || !sessionName}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4" />
        )}
        <span>{submitting ? '正在提交任务…' : '生成音视频'}</span>
      </button>

      <ImageCropperModal
        open={Boolean(cropSource)}
        imageUrl={cropSource?.url ?? null}
        sourceFilename={cropSource?.filename ?? 'ref.png'}
        onClose={closeCropper}
        onCroppedUpload={async (blob, filename) => {
          const uploaded = await uploadBlobAsAsset(blob, filename);
          const targetSlot = cropSource?.targetSlot ?? 'ref';
          if (targetSlot === 'first') {
            onChange({ ...draft, firstFrameAsset: uploaded });
            notify({ type: 'success', message: '已裁切并设为首帧图' });
            return;
          }
          if (targetSlot === 'last') {
            onChange({ ...draft, lastFrameAsset: uploaded });
            notify({ type: 'success', message: '已裁切并设为尾帧图' });
            return;
          }
          const replaceIdx = cropSource?.replaceIndex;
          if (replaceIdx !== undefined && replaceIdx >= 0 && replaceIdx < draft.refAssets.length) {
            const nextRefs = [...draft.refAssets];
            nextRefs[replaceIdx] = uploaded;
            onChange({ ...draft, refAssets: nextRefs });
            notify({
              type: 'success',
              message: `已裁切并替换 <Picture ${replaceIdx + 1}>`,
            });
            return;
          }
          if (draft.refAssets.length < 3) {
            onChange({
              ...draft,
              refAssets: [...draft.refAssets, uploaded],
            });
          } else {
            onChange({
              ...draft,
              refAssets: [...draft.refAssets.slice(0, 2), uploaded],
            });
          }
          notify({
            type: 'success',
            message: `已裁切并添加到 <Picture ${Math.min(draft.refAssets.length + 1, 3)}>`,
          });
        }}
      />
    </form>
  );
}
