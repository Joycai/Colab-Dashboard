'use client';

import { useEffect, useState } from 'react';
import { Loader2, Sparkles, Video } from 'lucide-react';
import { useConsoleActions } from '@/components/console-provider';
import { H3AdvancedSection } from '@/components/studio/forms/minimax-h3/h3-advanced-section';
import { H3MediaInputs } from '@/components/studio/forms/minimax-h3/h3-media-inputs';
import { H3ResolutionControls } from '@/components/studio/forms/minimax-h3/h3-resolution-controls';
import { normalizeGpuModel } from '@/components/studio/forms/shared';
import {
  uploadStudioBlobAsAsset,
  useStudioCropper,
} from '@/components/studio/forms/use-studio-media';
import { ImageCropperModal } from '@/components/studio/image-cropper-modal';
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
  MINIMAX_H3_ASPECT_PRESETS,
  snapToMultipleOf32,
} from '@/lib/studio/models/minimax-h3';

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
  const { notify } = useConsoleActions();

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
        (preset) =>
          preset.width === draft.width && preset.height === draft.height,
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

  const { cropSource, setCropSource, closeCropper } = useStudioCropper<{
    url: string;
    filename: string;
    revokeOnClose: boolean;
    targetSlot: 'ref' | 'first' | 'last';
    replaceIndex?: number;
  }>();

  const handleFileInput = async (
    file: File | undefined,
    slot: 'ref' | 'first' | 'last',
  ) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const uploaded = await uploadStudioBlobAsAsset(file, file.name);
      if (slot === 'ref') {
        if (draft.refAssets.length >= 3) {
          notify({ type: 'error', message: 'Ref2VA 最多支持 3 张参考图。' });
          return;
        }
        onChange({ ...draft, refAssets: [...draft.refAssets, uploaded] });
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

  const handleVideoFileInput = async (file: File | undefined) => {
    if (!file) return;
    if (draft.refVideoAssets.length >= 3) {
      notify({ type: 'error', message: 'Ref2VA 最多支持 3 段参考视频。' });
      return;
    }
    setUploadingSlot('ref-video');
    try {
      const uploaded = await uploadStudioBlobAsAsset(file, file.name);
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
        message:
          err instanceof ApiClientError ? err.message : '上传参考视频失败',
      });
    } finally {
      setUploadingSlot(null);
    }
  };

  const insertTag = (tag: string) => {
    const suffix = draft.prompt && !draft.prompt.endsWith(' ') ? ' ' : '';
    onChange({ ...draft, prompt: `${draft.prompt}${suffix}${tag}` });
  };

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
      notify({ type: 'error', message: 'FL2VA 模式必须上传首帧图片。' });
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
          ...(gpuModel ? { gpuModel: normalizeGpuModel(gpuModel) } : {}),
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
        message:
          err instanceof ApiClientError ? err.message : '提交生成任务失败',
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

      <H3MediaInputs
        draft={draft}
        onChange={onChange}
        uploadingSlot={uploadingSlot}
        availableLoras={availableLoras}
        onFileInput={(file, slot) => void handleFileInput(file, slot)}
        onVideoFileInput={(file) => void handleVideoFileInput(file)}
        onOpenLocalCropper={(file, targetSlot) => {
          if (!file) return;
          setCropSource({
            url: URL.createObjectURL(file),
            filename: file.name,
            revokeOnClose: true,
            targetSlot,
          });
        }}
        onOpenAssetCropper={(asset) =>
          setCropSource({
            url: asset.url,
            filename: asset.filename,
            revokeOnClose: false,
            targetSlot: 'ref',
          })
        }
        onInsertPictureTag={(i) => insertTag(`<Picture ${i}>`)}
        onInsertVideoTag={(i) => insertTag(`<Video ${i}>`)}
      />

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

      <H3ResolutionControls
        draft={draft}
        onChange={onChange}
        showCustom={showCustom}
        onOpenCustom={() => setCustomSizeOpen(true)}
        onCloseCustom={() => setCustomSizeOpen(false)}
        widthText={widthText}
        heightText={heightText}
        onChangeWidthText={setWidthText}
        onChangeHeightText={setHeightText}
        onCommitCustomDimensions={() => commitCustomDimensions()}
        previewWidth={previewWidth}
        previewHeight={previewHeight}
        loraHint={loraHint}
      />

      <H3AdvancedSection
        draft={draft}
        onChange={onChange}
        open={advancedOpen}
        onToggle={() => setAdvancedOpen((prev) => !prev)}
      />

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
          const uploaded = await uploadStudioBlobAsAsset(blob, filename);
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
          if (
            replaceIdx !== undefined &&
            replaceIdx >= 0 &&
            replaceIdx < draft.refAssets.length
          ) {
            const nextRefs = [...draft.refAssets];
            nextRefs[replaceIdx] = uploaded;
            onChange({ ...draft, refAssets: nextRefs });
            notify({
              type: 'success',
              message: `已裁切并替换 <Picture ${replaceIdx + 1}>`,
            });
            return;
          }
          onChange({
            ...draft,
            refAssets:
              draft.refAssets.length < 3
                ? [...draft.refAssets, uploaded]
                : [...draft.refAssets.slice(0, 2), uploaded],
          });
          notify({
            type: 'success',
            message: `已裁切并添加到 <Picture ${Math.min(draft.refAssets.length + 1, 3)}>`,
          });
        }}
      />
    </form>
  );
}
