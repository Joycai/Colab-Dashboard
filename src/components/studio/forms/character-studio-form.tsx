'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Crop,
  ImagePlus,
  Loader2,
  Plus,
  Shirt,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { MiniMaxH3AttentionMode } from '@/lib/schemas/deployment';
import type {
  CharacterStudioTask,
  MiniMaxH3ImageGenerateParams,
  PublicStudioAsset,
  PublicStudioJob,
  QwenImageEdit2511GenerateParams,
  StudioLoraSelection,
} from '@/lib/schemas/studio';
import { MINIMAX_H3_IMAGE_RESOLUTION_PRESETS } from '@/lib/studio/models/minimax-h3-image';
import {
  CONSISTENCY_ANGLE_PRESETS,
  QWEN_EDIT_2511_COMMUNITY_LORAS,
  QWEN_EDIT_2511_RESOLUTION_PRESETS,
  buildCharacterTaskPromptTemplate,
  getRecommendedQwenLorasForTask,
} from '@/lib/studio/models/qwen-image-edit-2511';
import { useConsole } from '@/components/console-provider';
import { ImageCropperModal } from '@/components/studio/image-cropper-modal';

export type CharacterStudioEngine = 'qwen-image-edit-2511' | 'minimax-h3-image';

export interface CharacterStudioFormDraft {
  engine: CharacterStudioEngine;
  task: CharacterStudioTask;
  prompt: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  shift: number;
  attentionMode: MiniMaxH3AttentionMode;
  seedText: string;
  lockBackground: boolean;
  headOnlyKeepOutfit: boolean;
  refAssets: PublicStudioAsset[];
  qwenLoras: StudioLoraSelection[];
  minimaxLoras: StudioLoraSelection[];
}

export function createDefaultCharacterStudioDraft(): CharacterStudioFormDraft {
  return {
    engine: 'qwen-image-edit-2511',
    task: 'outfit-swap',
    prompt: buildCharacterTaskPromptTemplate(
      'qwen-image-edit-2511',
      'outfit-swap',
    ),
    width: 0,
    height: 0,
    steps: 4,
    cfg: 1.0,
    shift: 3.1,
    attentionMode: 'sdpa-flash',
    seedText: '',
    lockBackground: true,
    headOnlyKeepOutfit: true,
    refAssets: [],
    qwenLoras: getRecommendedQwenLorasForTask('outfit-swap', true),
    minimaxLoras: [],
  };
}

interface CharacterStudioFormProps {
  draft: CharacterStudioFormDraft;
  onChange: (next: CharacterStudioFormDraft) => void;
  sessionName: string | null;
  gpuModel: string | null;
  comfyReady: boolean;
  isMock: boolean;
  availableLoras: string[];
  onJobCreated: (job: PublicStudioJob) => void;
}

const TASK_TABS: readonly {
  id: CharacterStudioTask;
  label: string;
  slot1Label: string;
  slot2Label: string | null;
}[] = [
  {
    id: 'outfit-swap',
    label: '换装 / 试穿',
    slot1Label: '人物底图（锁定长相/姿势/背景）',
    slot2Label: '目标服装参考图（平铺或上身图）',
  },
  {
    id: 'character-swap',
    label: '换人 / 换头',
    slot1Label: '原场景底图（保留动作/光影/构图）',
    slot2Label: '目标角色参考图（人脸与特征）',
  },
  {
    id: 'consistency',
    label: '一致性 / 多视角',
    slot1Label: '主角色设定参考图',
    slot2Label: '辅助服装/角度图（可选）',
  },
  {
    id: 'extract-outfit',
    label: '服装提取平铺',
    slot1Label: '含穿搭人物原图',
    slot2Label: null,
  },
] as const;

export function CharacterStudioForm({
  draft,
  onChange,
  sessionName,
  gpuModel,
  comfyReady,
  isMock,
  availableLoras,
  onJobCreated,
}: CharacterStudioFormProps) {
  const { notify } = useConsole();

  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customLoraInput, setCustomLoraInput] = useState('');

  const [cropSource, setCropSource] = useState<{
    url: string;
    filename: string;
    revokeOnClose: boolean;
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

  const activeTaskMeta =
    TASK_TABS.find((item) => item.id === draft.task) ?? TASK_TABS[0];
  const maxRefs = draft.engine === 'qwen-image-edit-2511' ? 3 : 16;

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

  const handleUploadToSlot = async (
    file: File | undefined,
    slotIndex: number,
  ) => {
    if (!file) return;
    setUploadingSlot(String(slotIndex));
    try {
      const uploaded = await uploadBlobAsAsset(file, file.name);
      const nextAssets = [...draft.refAssets];
      if (slotIndex < nextAssets.length) {
        nextAssets[slotIndex] = uploaded;
      } else {
        nextAssets.push(uploaded);
      }
      onChange({
        ...draft,
        refAssets: nextAssets.slice(0, maxRefs),
      });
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

  const handleEngineSwitch = (nextEngine: CharacterStudioEngine) => {
    if (nextEngine === draft.engine) return;
    const isPrevTemplate =
      draft.prompt.trim() ===
      buildCharacterTaskPromptTemplate(draft.engine, draft.task, {
        lockBackground: draft.lockBackground,
        headOnlyKeepOutfit: draft.headOnlyKeepOutfit,
      });

    const nextPrompt =
      !draft.prompt.trim() || isPrevTemplate
        ? buildCharacterTaskPromptTemplate(nextEngine, draft.task, {
            lockBackground: draft.lockBackground,
            headOnlyKeepOutfit: draft.headOnlyKeepOutfit,
          })
        : draft.prompt;

    const clampSteps = nextEngine === 'minimax-h3-image' ? 30 : 50;
    const clampedSteps = Math.min(
      clampSteps,
      nextEngine === 'qwen-image-edit-2511' ? 4 : 6,
    );
    const shouldResetDims =
      nextEngine === 'qwen-image-edit-2511' &&
      (draft.width > 2048 || draft.height > 2048);

    onChange({
      ...draft,
      engine: nextEngine,
      prompt: nextPrompt,
      width: shouldResetDims ? 0 : draft.width,
      height: shouldResetDims ? 0 : draft.height,
      steps: clampedSteps,
      shift: nextEngine === 'qwen-image-edit-2511' ? 3.1 : 6.0,
      cfg: 1.0,
      refAssets:
        nextEngine === 'qwen-image-edit-2511'
          ? draft.refAssets.slice(0, 3)
          : draft.refAssets,
    });
  };

  const handleTaskSwitch = (nextTask: CharacterStudioTask) => {
    const isPrevTemplate =
      draft.prompt.trim() ===
      buildCharacterTaskPromptTemplate(draft.engine, draft.task, {
        lockBackground: draft.lockBackground,
        headOnlyKeepOutfit: draft.headOnlyKeepOutfit,
      });

    const lightningEnabled =
      draft.qwenLoras.find((l) => l.name.includes('Lightning'))?.enabled ??
      true;

    const customUserQwenLoras = draft.qwenLoras.filter(
      (l) => !QWEN_EDIT_2511_COMMUNITY_LORAS.some((c) => c.filename === l.name),
    );

    const nextPrompt =
      !draft.prompt.trim() || isPrevTemplate
        ? buildCharacterTaskPromptTemplate(draft.engine, nextTask, {
            lockBackground: draft.lockBackground,
            headOnlyKeepOutfit: draft.headOnlyKeepOutfit,
          })
        : draft.prompt;

    onChange({
      ...draft,
      task: nextTask,
      prompt: nextPrompt,
      qwenLoras: [
        ...getRecommendedQwenLorasForTask(nextTask, lightningEnabled),
        ...customUserQwenLoras,
      ],
    });
  };

  const applyTemplatePrompt = (overrides?: {
    lockBackground?: boolean;
    headOnlyKeepOutfit?: boolean;
  }) => {
    const lockBg = overrides?.lockBackground ?? draft.lockBackground;
    const headOnly = overrides?.headOnlyKeepOutfit ?? draft.headOnlyKeepOutfit;
    onChange({
      ...draft,
      lockBackground: lockBg,
      headOnlyKeepOutfit: headOnly,
      prompt: buildCharacterTaskPromptTemplate(draft.engine, draft.task, {
        lockBackground: lockBg,
        headOnlyKeepOutfit: headOnly,
      }),
    });
  };

  const toggleBuiltinQwenLora = (filename: string, defaultStrength: number) => {
    const existing = draft.qwenLoras.find((item) => item.name === filename);
    let nextList: StudioLoraSelection[];
    if (existing) {
      nextList = draft.qwenLoras.map((item) =>
        item.name === filename ? { ...item, enabled: !item.enabled } : item,
      );
    } else {
      nextList = [
        ...draft.qwenLoras,
        { name: filename, strength: defaultStrength, enabled: true },
      ];
    }

    const isLightning = filename.includes('Lightning');
    const lightningNowEnabled = isLightning
      ? !existing?.enabled
      : (nextList.find((l) => l.name.includes('Lightning'))?.enabled ?? false);

    onChange({
      ...draft,
      qwenLoras: nextList,
      steps: isLightning
        ? lightningNowEnabled
          ? 4
          : 20
        : draft.steps,
      cfg: isLightning ? (lightningNowEnabled ? 1.0 : 4.0) : draft.cfg,
    });
  };

  const updateLoraStrength = (filename: string, strength: number) => {
    if (draft.engine === 'qwen-image-edit-2511') {
      onChange({
        ...draft,
        qwenLoras: draft.qwenLoras.map((item) =>
          item.name === filename ? { ...item, strength } : item,
        ),
      });
    } else {
      onChange({
        ...draft,
        minimaxLoras: draft.minimaxLoras.map((item) =>
          item.name === filename ? { ...item, strength } : item,
        ),
      });
    }
  };

  const addCustomLora = () => {
    const trimmed = customLoraInput.trim();
    if (!trimmed) return;
    if (trimmed.includes('..') || trimmed.startsWith('/')) {
      notify({
        type: 'error',
        message: 'LoRA 文件名不能包含 .. 或以 / 开头。',
      });
      return;
    }
    if (!trimmed.toLowerCase().endsWith('.safetensors')) {
      notify({
        type: 'error',
        message: 'LoRA 文件名必须以 .safetensors 结尾。',
      });
      return;
    }
    const currentList =
      draft.engine === 'qwen-image-edit-2511'
        ? draft.qwenLoras
        : draft.minimaxLoras;
    if (currentList.some((l) => l.name === trimmed)) {
      setCustomLoraInput('');
      return;
    }
    const nextEntry: StudioLoraSelection = {
      name: trimmed,
      strength: 1.0,
      enabled: true,
    };
    if (draft.engine === 'qwen-image-edit-2511') {
      onChange({
        ...draft,
        qwenLoras: [...draft.qwenLoras, nextEntry].slice(0, 6),
      });
    } else {
      onChange({
        ...draft,
        minimaxLoras: [...draft.minimaxLoras, nextEntry].slice(0, 4),
      });
    }
    setCustomLoraInput('');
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
          '当前实例 ComfyUI 尚未连接，请先点击顶部「一键准备环境」或「直连已有 ComfyUI」。',
      });
      return;
    }

    if (!draft.prompt.trim()) {
      notify({ type: 'error', message: '请输入编辑或一致性指令。' });
      return;
    }

    const needsTwo =
      draft.task === 'character-swap' || draft.task === 'outfit-swap';
    if (draft.refAssets.length === 0 || (needsTwo && draft.refAssets.length < 2)) {
      notify({
        type: 'error',
        message: needsTwo
          ? `${activeTaskMeta.label}模式至少需要上传「主底图」和「目标参考图」2 张图片。`
          : '请至少上传 1 张主参考图。',
      });
      return;
    }

    const parsedSeed = draft.seedText.trim()
      ? Number.parseInt(draft.seedText.trim(), 10)
      : undefined;

    const effectiveRefs =
      draft.task === 'extract-outfit'
        ? draft.refAssets.slice(0, 1)
        : draft.refAssets;

    const params: QwenImageEdit2511GenerateParams | MiniMaxH3ImageGenerateParams =
      draft.engine === 'qwen-image-edit-2511'
        ? {
            modelId: 'qwen-image-edit-2511',
            mode: draft.task,
            prompt: draft.prompt.trim(),
            width: draft.width,
            height: draft.height,
            steps: draft.steps,
            cfg: draft.cfg,
            shift: draft.shift,
            attentionMode: draft.attentionMode,
            ...(Number.isFinite(parsedSeed) && parsedSeed! >= 0
              ? { seed: parsedSeed }
              : {}),
            refAssetIds: effectiveRefs.slice(0, 3).map((a) => a.id),
            loras: draft.qwenLoras,
          }
        : {
            modelId: 'minimax-h3-image',
            mode: 'edit',
            characterTask: draft.task,
            prompt: draft.prompt.trim(),
            width: draft.width,
            height: draft.height,
            steps: draft.steps,
            shift: draft.shift,
            attentionMode: draft.attentionMode,
            ...(Number.isFinite(parsedSeed) && parsedSeed! >= 0
              ? { seed: parsedSeed }
              : {}),
            refAssetIds: effectiveRefs.slice(0, 16).map((a) => a.id),
            loras: draft.minimaxLoras,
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
          modality: 'character',
          params,
        }),
      });
      onJobCreated(created);
      notify({
        type: 'success',
        message: '换人/换装任务已提交，请在右侧画廊查看实时生成进度。',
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

  const compatibleRemoteLoras = availableLoras.filter(
    (l) => !l.toLowerCase().includes('minimax_h3_') && !l.toLowerCase().includes('h3_character_swap'),
  );

  const resolutionPresets =
    draft.engine === 'qwen-image-edit-2511'
      ? QWEN_EDIT_2511_RESOLUTION_PRESETS
      : MINIMAX_H3_IMAGE_RESOLUTION_PRESETS;

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shirt className="h-4.5 w-4.5 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            换人 / 换装 / 一致性工作台
          </h2>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          免 SAM 遮罩 · 社区 LoRA 驱动
        </span>
      </div>

      {/* Dual Engine Selector */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-slate-700">
          推理底座引擎
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => handleEngineSwitch('qwen-image-edit-2511')}
            className={`btn-press rounded-xl border px-3 py-2 text-left transition-colors ${
              draft.engine === 'qwen-image-edit-2511'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <div className="text-xs font-semibold">Qwen-Image-Edit-2511</div>
            <div
              className={`mt-0.5 text-[10px] ${
                draft.engine === 'qwen-image-edit-2511'
                  ? 'text-emerald-300'
                  : 'text-slate-500'
              }`}
            >
              L4 24GB 流畅 · 社区换头/多视角 LoRA 全
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleEngineSwitch('minimax-h3-image')}
            className={`btn-press rounded-xl border px-3 py-2 text-left transition-colors ${
              draft.engine === 'minimax-h3-image'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <div className="text-xs font-semibold">MiniMax-H3-Image 4K</div>
            <div
              className={`mt-0.5 text-[10px] ${
                draft.engine === 'minimax-h3-image'
                  ? 'text-emerald-300'
                  : 'text-slate-500'
              }`}
            >
              复用 H3 权重 · 16MP 直出 · 最多 16 图
            </div>
          </button>
        </div>
      </div>

      {/* Task Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 sm:grid-cols-4">
        {TASK_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTaskSwitch(tab.id)}
            className={`rounded-lg px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              draft.task === tab.id
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Structured Input Image Slots */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            结构化参考图槽位 ({draft.refAssets.length}/{maxRefs})
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100">
            <Crop className="h-3 w-3" />
            <span>从设定图裁切导入</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setCropSource({
                    url: URL.createObjectURL(file),
                    filename: file.name,
                    revokeOnClose: true,
                  });
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {[0, 1].map((slotIdx) => {
            if (slotIdx === 1 && activeTaskMeta.slot2Label === null) {
              return null;
            }
            const slotAsset = draft.refAssets[slotIdx] ?? null;
            const slotLabel =
              slotIdx === 0
                ? activeTaskMeta.slot1Label
                : (activeTaskMeta.slot2Label ?? '补充参考图');
            const refTag =
              draft.engine === 'qwen-image-edit-2511'
                ? `image${slotIdx + 1}`
                : `<Picture ${slotIdx + 1}>`;

            return (
              <div key={slotIdx} className="space-y-1">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="truncate font-medium text-slate-700">
                    {slotLabel}
                  </span>
                  <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-700">
                    {refTag}
                  </code>
                </div>

                {slotAsset ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={slotAsset.url}
                      alt={slotAsset.filename}
                      className="h-28 w-full object-cover"
                    />
                    <div className="flex items-center justify-between gap-1 bg-white px-2 py-1 text-[11px]">
                      <span className="truncate text-slate-600">
                        {slotAsset.filename}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCropSource({
                              url: slotAsset.url,
                              filename: slotAsset.filename,
                              revokeOnClose: false,
                              replaceIndex: slotIdx,
                            })
                          }
                          title="裁切重传"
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
                                (_, i) => i !== slotIdx,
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
                ) : slotIdx === 1 && draft.refAssets.length === 0 ? (
                  <div className="flex h-32 cursor-not-allowed flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/40 px-2 text-center text-[11px] text-slate-400">
                    <ImagePlus className="h-4 w-4 text-slate-300" />
                    <span>请先上传槽位 #1</span>
                  </div>
                ) : (
                  <label className="flex h-32 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-2 text-center text-[11px] text-slate-500 hover:border-slate-400 hover:bg-slate-100/70">
                    {uploadingSlot === String(slotIdx) ? (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-slate-600" />
                    )}
                    <span>上传槽位 #{slotIdx + 1}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadToSlot(e.target.files?.[0], slotIdx);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>

        {/* Extra Reference Slots (Slot 3+) */}
        {((activeTaskMeta.slot2Label !== null && draft.refAssets.length >= 2) ||
          draft.refAssets.length > 2) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {draft.refAssets.slice(2).map((asset, extraIdx) => (
              <div
                key={asset.id}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
              >
                <span className="font-mono text-[10px] font-semibold text-slate-700">
                  {draft.engine === 'qwen-image-edit-2511'
                    ? `image${extraIdx + 3}`
                    : `<Picture ${extraIdx + 3}>`}
                </span>
                <span className="max-w-[90px] truncate text-slate-600">
                  {asset.filename}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...draft,
                      refAssets: draft.refAssets.filter(
                        (_, i) => i !== extraIdx + 2,
                      ),
                    })
                  }
                  className="text-rose-500 hover:text-rose-700"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}

            {activeTaskMeta.slot2Label !== null &&
              draft.refAssets.length < maxRefs && (
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50">
                  <Plus className="h-3 w-3" />
                  <span>追加配饰/补充参考图</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadToSlot(
                        e.target.files?.[0],
                        draft.refAssets.length,
                      );
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
          </div>
        )}
      </div>

      {/* Consistency Options & Quick Prompt Builder */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {draft.task === 'outfit-swap' && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.lockBackground}
                  onChange={(e) =>
                    applyTemplatePrompt({ lockBackground: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>严格锁定原背景与光影</span>
              </label>
            )}
            {draft.task === 'character-swap' && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.headOnlyKeepOutfit}
                  onChange={(e) =>
                    applyTemplatePrompt({
                      headOnlyKeepOutfit: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>仅换头/换脸（保留原图穿搭）</span>
              </label>
            )}
          </div>

          <button
            type="button"
            onClick={() => applyTemplatePrompt()}
            className="btn-press inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Wand2 className="h-3 w-3" />
            <span>重置推荐指令</span>
          </button>
        </div>

        {draft.task === 'consistency' && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {CONSISTENCY_ANGLE_PRESETS.map((angle) => (
              <button
                key={angle.id}
                type="button"
                onClick={() =>
                  onChange({
                    ...draft,
                    prompt:
                      draft.engine === 'qwen-image-edit-2511'
                        ? angle.qwenClause
                        : angle.minimaxClause,
                  })
                }
                className="btn-press rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-slate-400"
              >
                {angle.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Prompt */}
      <div className="space-y-1.5">
        <label
          htmlFor="studio-character-prompt"
          className="text-xs font-semibold text-slate-800"
        >
          编辑与一致性指令
        </label>
        <textarea
          id="studio-character-prompt"
          rows={3}
          value={draft.prompt}
          onChange={(e) => onChange({ ...draft, prompt: e.target.value })}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-slate-500 focus:outline-none"
        />
      </div>

      {/* Community LoRA Panel */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">
            社区 LoRA 适配器挂载
          </span>
          <span className="text-[10px] text-slate-500">
            {draft.engine === 'qwen-image-edit-2511'
              ? '自动按任务勾选推荐 LoRA'
              : '仅支持图像兼容 LoRA'}
          </span>
        </div>

        {draft.engine === 'qwen-image-edit-2511' ? (
          <div className="space-y-2">
            {QWEN_EDIT_2511_COMMUNITY_LORAS.map((item) => {
              const state = draft.qwenLoras.find(
                (l) => l.name === item.filename,
              );
              const enabled = Boolean(state?.enabled);
              const strength = state?.strength ?? item.defaultStrength;
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() =>
                          toggleBuiltinQwenLora(
                            item.filename,
                            item.defaultStrength,
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                      <span>{item.label}</span>
                    </label>
                    {enabled && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500">强度</span>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          max={2}
                          value={strength}
                          onChange={(e) => {
                            const parsed = Number.parseFloat(e.target.value);
                            updateLoraStrength(
                              item.filename,
                              Number.isFinite(parsed)
                                ? Math.min(2, Math.max(0, parsed))
                                : 1.0,
                            );
                          }}
                          className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono text-[10px]"
                        />
                      </div>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>
              MiniMax-H3-Image 主要依赖原生 <code className="font-mono">&lt;Picture N&gt;</code> 多图注意力。请勿挂载视频版{' '}
              <code className="font-mono">h3_character_swap_v1.5</code> LoRA（仅用于 H3 视频模型）。
            </span>
          </div>
        )}

        {/* Custom LoRA List & Picker */}
        {(draft.engine === 'qwen-image-edit-2511'
          ? draft.qwenLoras.filter(
              (l) =>
                !QWEN_EDIT_2511_COMMUNITY_LORAS.some(
                  (c) => c.filename === l.name,
                ),
            )
          : draft.minimaxLoras
        ).map((lora) => (
          <div
            key={lora.name}
            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
          >
            <span className="truncate font-mono text-slate-700">
              {lora.name}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="any"
                min={0}
                max={2}
                value={lora.strength}
                onChange={(e) => {
                  const parsed = Number.parseFloat(e.target.value);
                  updateLoraStrength(
                    lora.name,
                    Number.isFinite(parsed)
                      ? Math.min(2, Math.max(0, parsed))
                      : 1.0,
                  );
                }}
                className="w-14 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono text-[10px]"
              />
              <button
                type="button"
                onClick={() =>
                  draft.engine === 'qwen-image-edit-2511'
                    ? onChange({
                        ...draft,
                        qwenLoras: draft.qwenLoras.filter(
                          (item) => item.name !== lora.name,
                        ),
                      })
                    : onChange({
                        ...draft,
                        minimaxLoras: draft.minimaxLoras.filter(
                          (item) => item.name !== lora.name,
                        ),
                      })
                }
                className="text-rose-500 hover:text-rose-700"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}

        <div className="flex items-center gap-1.5 pt-1">
          <input
            type="text"
            list="studio-remote-loras"
            value={customLoraInput}
            onChange={(e) => setCustomLoraInput(e.target.value)}
            placeholder="可选：输入或选择远端自定义图像 LoRA (.safetensors)"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
          />
          <datalist id="studio-remote-loras">
            {compatibleRemoteLoras.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <button
            type="button"
            onClick={addCustomLora}
            className="btn-press inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" />
            <span>挂载 LoRA</span>
          </button>
        </div>
      </div>

      {/* Resolution Presets */}
      <div className="space-y-1.5">
        <span className="text-xs font-semibold text-slate-800">
          输出分辨率（默认自动匹配底图）
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {draft.engine === 'minimax-h3-image' && (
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
                自动匹配 &lt;Picture 1&gt; 主底图尺寸 (0×0)
              </div>
            </button>
          )}
          {resolutionPresets.slice(0, 4).map((preset) => {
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
                  className={`mt-0.5 truncate text-[10px] ${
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

      {/* Advanced Section */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70">
        <button
          type="button"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-700"
        >
          <span>高级参数（步数 / CFG / Shift / Seed）</span>
          <ChevronDown
            data-open={advancedOpen ? 'true' : 'false'}
            className="disclosure-chevron h-3.5 w-3.5"
          />
        </button>

        {advancedOpen && (
          <div className="disclosure-panel grid grid-cols-2 gap-3 border-t border-slate-200 p-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium text-slate-700">采样步数</label>
              <input
                type="number"
                min={1}
                max={draft.engine === 'minimax-h3-image' ? 30 : 50}
                value={draft.steps}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    steps: Math.min(
                      draft.engine === 'minimax-h3-image' ? 30 : 50,
                      Math.max(1, Number.parseInt(e.target.value, 10) || 4),
                    ),
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>

            {draft.engine === 'qwen-image-edit-2511' && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700">
                  CFG 引导（Lightning 用 1.0）
                </label>
                <input
                  type="number"
                  step="any"
                  min={1}
                  max={10}
                  value={draft.cfg}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      cfg: Math.min(
                        10,
                        Math.max(1, Number.parseFloat(e.target.value) || 1),
                      ),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="font-medium text-slate-700">AuraFlow Shift</label>
              <input
                type="number"
                step="any"
                min={1}
                max={draft.engine === 'qwen-image-edit-2511' ? 10 : 15}
                value={draft.shift}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    shift: Math.min(
                      draft.engine === 'qwen-image-edit-2511' ? 10 : 15,
                      Math.max(1, Number.parseFloat(e.target.value) || 3.1),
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
                onChange={(e) =>
                  onChange({ ...draft, seedText: e.target.value })
                }
                placeholder="自动随机"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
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
        <span>{submitting ? '正在提交换人/换装任务…' : `执行${activeTaskMeta.label}`}</span>
      </button>

      <ImageCropperModal
        open={Boolean(cropSource)}
        imageUrl={cropSource?.url ?? null}
        sourceFilename={cropSource?.filename ?? 'ref.png'}
        onClose={() => {
          if (cropSource?.revokeOnClose) {
            URL.revokeObjectURL(cropSource.url);
          }
          setCropSource(null);
        }}
        onCroppedUpload={async (blob, filename) => {
          const uploaded = await uploadBlobAsAsset(blob, filename);
          const next = [...draft.refAssets];
          if (
            typeof cropSource?.replaceIndex === 'number' &&
            cropSource.replaceIndex < next.length
          ) {
            next[cropSource.replaceIndex] = uploaded;
          } else {
            next.push(uploaded);
          }
          onChange({
            ...draft,
            refAssets: next.slice(0, maxRefs),
          });
          notify({
            type: 'success',
            message: `已裁切并写入槽位 #${
              typeof cropSource?.replaceIndex === 'number'
                ? cropSource.replaceIndex + 1
                : Math.min(draft.refAssets.length + 1, maxRefs)
            }`,
          });
        }}
      />
    </form>
  );
}
