'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Crop,
  ImageIcon,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { MiniMaxH3AttentionMode } from '@/lib/schemas/deployment';
import type {
  MiniMaxH3ImageGenerateParams,
  MiniMaxH3ImageStudioMode,
  PublicStudioAsset,
  PublicStudioJob,
} from '@/lib/schemas/studio';
import { MINIMAX_H3_IMAGE_RESOLUTION_PRESETS } from '@/lib/studio/models/minimax-h3-image';
import { useConsole } from '@/components/console-provider';
import { ImageCropperModal } from '@/components/studio/image-cropper-modal';

export interface MiniMaxH3ImageFormDraft {
  mode: MiniMaxH3ImageStudioMode;
  prompt: string;
  width: number;
  height: number;
  steps: number;
  shift: number;
  attentionMode: MiniMaxH3AttentionMode;
  seedText: string;
  refAssets: PublicStudioAsset[];
}

export function createDefaultMiniMaxH3ImageDraft(): MiniMaxH3ImageFormDraft {
  return {
    mode: 't2i',
    prompt: '',
    width: 2048,
    height: 2048,
    steps: 6,
    shift: 6,
    attentionMode: 'sdpa-flash',
    seedText: '',
    refAssets: [],
  };
}

interface MiniMaxH3ImageFormProps {
  draft: MiniMaxH3ImageFormDraft;
  onChange: (next: MiniMaxH3ImageFormDraft) => void;
  sessionName: string | null;
  gpuModel: string | null;
  comfyReady: boolean;
  isMock: boolean;
  onJobCreated: (job: PublicStudioJob) => void;
}

export function MiniMaxH3ImageForm({
  draft,
  onChange,
  sessionName,
  gpuModel,
  comfyReady,
  isMock,
  onJobCreated,
}: MiniMaxH3ImageFormProps) {
  const { notify } = useConsole();

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [cropSource, setCropSource] = useState<{
    url: string;
    filename: string;
    revokeOnClose: boolean;
  } | null>(null);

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

  const handleFilesInput = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = 16 - draft.refAssets.length;
    if (remaining <= 0) {
      notify({
        type: 'error',
        message: 'MiniMax-H3-Image 最多支持 16 张参考图。',
      });
      return;
    }

    const selected = Array.from(fileList).slice(0, remaining);
    if (fileList.length > remaining) {
      notify({
        type: 'error',
        message: `最多只能再上传 ${remaining} 张参考图（上限 16 张），已自动截取前 ${remaining} 张。`,
      });
    }

    setUploading(true);
    try {
      const uploadedItems: PublicStudioAsset[] = [];
      for (const file of selected) {
        const uploaded = await uploadBlobAsAsset(file, file.name);
        uploadedItems.push(uploaded);
      }
      onChange({
        ...draft,
        refAssets: [...draft.refAssets, ...uploadedItems],
      });
      notify({
        type: 'success',
        message: `已上传 ${uploadedItems.length} 张参考图`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '上传参考图失败',
      });
    } finally {
      setUploading(false);
    }
  };

  const openLocalCropper = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCropSource({
      url,
      filename: file.name,
      revokeOnClose: true,
    });
  };

  const closeCropper = () => {
    if (cropSource?.revokeOnClose) {
      URL.revokeObjectURL(cropSource.url);
    }
    setCropSource(null);
  };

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

  const insertPictureTag = (indexOneBased: number) => {
    const tag = `<Picture ${indexOneBased}>`;
    const suffix = draft.prompt && !draft.prompt.endsWith(' ') ? ' ' : '';
    onChange({
      ...draft,
      prompt: `${draft.prompt}${suffix}${tag}`,
    });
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
      notify({ type: 'error', message: '请输入图片描述提示词。' });
      return;
    }

    if (draft.mode === 'edit' && draft.refAssets.length === 0) {
      notify({
        type: 'error',
        message: '多图编辑模式至少需要上传 1 张主图或参考图。',
      });
      return;
    }

    const parsedSeed = draft.seedText.trim()
      ? Number.parseInt(draft.seedText.trim(), 10)
      : undefined;

    const params: MiniMaxH3ImageGenerateParams = {
      modelId: 'minimax-h3-image',
      mode: draft.mode,
      prompt: draft.prompt.trim(),
      width: draft.mode === 't2i' && draft.width === 0 ? 2048 : draft.width,
      height: draft.mode === 't2i' && draft.height === 0 ? 2048 : draft.height,
      steps: draft.steps,
      shift: draft.shift,
      attentionMode: draft.attentionMode,
      ...(Number.isFinite(parsedSeed) && parsedSeed! >= 0
        ? { seed: parsedSeed }
        : {}),
      refAssetIds:
        draft.mode === 'edit' ? draft.refAssets.map((a) => a.id) : [],
      loras: [],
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
          modality: 'image',
          params,
        }),
      });
      onJobCreated(created);
      notify({
        type: 'success',
        message: '生图任务已提交，请在右侧实时查看进度。',
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '提交生图任务失败',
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
          <ImageIcon className="h-4.5 w-4.5 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            MiniMax-H3-Image 生图
          </h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          原生 16MP / 4K · 6-Step CFG-1
        </span>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
        {(
          [
            { id: 't2i', label: 'T2I 文生图' },
            { id: 'edit', label: 'Edit 多图编辑与参考合成' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              const nextWidth =
                item.id === 't2i' && draft.width === 0 ? 2048 : draft.width;
              const nextHeight =
                item.id === 't2i' && draft.height === 0 ? 2048 : draft.height;
              onChange({
                ...draft,
                mode: item.id,
                width: nextWidth,
                height: nextHeight,
              });
            }}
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

      {/* Multi-reference image upload for Edit mode */}
      {draft.mode === 'edit' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              参考图 / 编辑主体 ({draft.refAssets.length}/16)
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
              <Crop className="h-3 w-3" />
              <span>裁切局部导入</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  openLocalCropper(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {draft.refAssets.map((asset, index) => (
              <div
                key={asset.id}
                className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={asset.url}
                  alt={asset.filename}
                  className="h-20 w-full object-cover"
                />
                {index === 0 && (
                  <span className="absolute top-1 left-1 rounded bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    主图
                  </span>
                )}
                <div className="flex items-center justify-between gap-1 bg-white px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => insertPictureTag(index + 1)}
                    title="点击插入到提示词"
                    className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-800 hover:bg-slate-200"
                  >
                    &lt;Picture {index + 1}&gt;
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setCropSource({
                          url: asset.url,
                          filename: asset.filename,
                          revokeOnClose: false,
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

            {draft.refAssets.length < 16 && (
              <label className="flex h-[106px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-2 text-center text-[11px] text-slate-500 hover:border-slate-400 hover:bg-slate-100/70">
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                ) : (
                  <ImagePlus className="h-4 w-4 text-slate-600" />
                )}
                <span>添加参考图</span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesInput(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            第 1 张（<code className="font-mono">&lt;Picture 1&gt;</code>）默认作为主编辑对象；在 Prompt 中使用{' '}
            <code className="font-mono">&lt;Picture 1&gt;</code>、<code className="font-mono">&lt;Picture 2&gt;</code> 指代对应参考图。
          </p>
        </div>
      )}

      {/* Prompt */}
      <div className="space-y-1.5">
        <label
          htmlFor="studio-minimax-img-prompt"
          className="text-xs font-semibold text-slate-800"
        >
          画面描述 / 编辑指令（支持中英文与复杂文字排版）
        </label>
        <textarea
          id="studio-minimax-img-prompt"
          rows={4}
          value={draft.prompt}
          onChange={(e) => onChange({ ...draft, prompt: e.target.value })}
          placeholder={
            draft.mode === 'edit'
              ? '例如：保持<Picture 1>中的人物面部特征与发型，换上<Picture 2>中的黑色刺绣礼服，背景替换为雨夜霓虹东京街头，胶片写实质感。'
              : '例如：中式水墨与现代赛博建筑结合的电影级视觉海报，画面中央写着清晰的毛笔汉字“山海浮生”，超精细建筑细节，85mm 镜头光影。'
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
        />
      </div>

      {/* Resolution Presets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            画幅与原生高分辨率（推荐 2K~4K）
          </span>
          <span className="text-[10px] text-slate-500">
            自动对齐 32 倍数
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {draft.mode === 'edit' && (
            <button
              type="button"
              onClick={() => onChange({ ...draft, width: 0, height: 0 })}
              className={`col-span-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                draft.width === 0 && draft.height === 0
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <div className="text-[11px] font-semibold">
                自动匹配 &lt;Picture 1&gt; 主图比例 (0×0)
              </div>
              <div
                className={`mt-0.5 text-[10px] ${
                  draft.width === 0 && draft.height === 0
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                ComfyUI MiniMaxH3ImageConditioning 原生自适应模式
              </div>
            </button>
          )}

          {MINIMAX_H3_IMAGE_RESOLUTION_PRESETS.map((preset) => {
            const active =
              draft.width === preset.width && draft.height === preset.height;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    width: preset.width,
                    height: preset.height,
                  })
                }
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
        </div>
      </div>

      {/* Advanced Parameters */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70">
        <button
          type="button"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-700"
        >
          <span>高级参数（采样步数 / Sigma Shift / Seed / Attention）</span>
          <ChevronDown
            data-open={advancedOpen ? 'true' : 'false'}
            className="disclosure-chevron h-3.5 w-3.5"
          />
        </button>

        {advancedOpen && (
          <div className="disclosure-panel grid grid-cols-2 gap-3 border-t border-slate-200 p-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium text-slate-700">
                采样步数（默认 6 步 CFG-1）
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={draft.steps}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    steps: Math.min(
                      30,
                      Math.max(1, Number.parseInt(e.target.value, 10) || 6),
                    ),
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium text-slate-700">
                AuraFlow Shift（默认 6.0）
              </label>
              <input
                type="number"
                step="any"
                min={1}
                max={15}
                value={draft.shift}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    shift: Math.min(
                      15,
                      Math.max(1, Number.parseFloat(e.target.value) || 6),
                    ),
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>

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
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting || !sessionName}
        className="btn-press flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4" />
        )}
        <span>{submitting ? '正在提交生图任务…' : '生成高清图片'}</span>
      </button>

      <ImageCropperModal
        open={Boolean(cropSource)}
        imageUrl={cropSource?.url ?? null}
        sourceFilename={cropSource?.filename ?? 'ref.png'}
        onClose={closeCropper}
        onCroppedUpload={async (blob, filename) => {
          const uploaded = await uploadBlobAsAsset(blob, filename);
          if (draft.refAssets.length < 16) {
            onChange({
              ...draft,
              refAssets: [...draft.refAssets, uploaded],
            });
          } else {
            onChange({
              ...draft,
              refAssets: [...draft.refAssets.slice(0, 15), uploaded],
            });
          }
          notify({
            type: 'success',
            message: `已裁切并添加到 <Picture ${Math.min(draft.refAssets.length + 1, 16)}>`,
          });
        }}
      />
    </form>
  );
}
