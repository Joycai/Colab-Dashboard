'use client';

import { useState } from 'react';
import { Loader2, Shirt, Sparkles, Wand2 } from 'lucide-react';
import { useConsoleActions } from '@/components/console-provider';
import { CharacterAdvancedSection } from '@/components/studio/forms/character-studio/character-advanced-section';
import { CharacterLoraSection } from '@/components/studio/forms/character-studio/character-lora-section';
import { CharacterMediaSlots } from '@/components/studio/forms/character-studio/character-media-slots';
import { normalizeGpuModel } from '@/components/studio/forms/shared';
import {
  uploadStudioBlobAsAsset,
  useStudioCropper,
} from '@/components/studio/forms/use-studio-media';
import { ImageCropperModal } from '@/components/studio/image-cropper-modal';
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
  const { notify } = useConsoleActions();

  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customLoraInput, setCustomLoraInput] = useState('');

  const { cropSource, setCropSource, closeCropper } = useStudioCropper<{
    url: string;
    filename: string;
    revokeOnClose: boolean;
    replaceIndex?: number;
  }>();

  const activeTaskMeta =
    TASK_TABS.find((item) => item.id === draft.task) ?? TASK_TABS[0];
  const maxRefs = draft.engine === 'qwen-image-edit-2511' ? 3 : 16;

  const handleUploadToSlot = async (
    file: File | undefined,
    slotIndex: number,
  ) => {
    if (!file) return;
    setUploadingSlot(String(slotIndex));
    try {
      const uploaded = await uploadStudioBlobAsAsset(file, file.name);
      const nextAssets = [...draft.refAssets];
      if (slotIndex < nextAssets.length) {
        nextAssets[slotIndex] = uploaded;
      } else {
        nextAssets.push(uploaded);
      }
      onChange({ ...draft, refAssets: nextAssets.slice(0, maxRefs) });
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
    const nextList = existing
      ? draft.qwenLoras.map((item) =>
          item.name === filename ? { ...item, enabled: !item.enabled } : item,
        )
      : [
          ...draft.qwenLoras,
          { name: filename, strength: defaultStrength, enabled: true },
        ];

    const isLightning = filename.includes('Lightning');
    const lightningNowEnabled = isLightning
      ? !existing?.enabled
      : (nextList.find((l) => l.name.includes('Lightning'))?.enabled ?? false);

    onChange({
      ...draft,
      qwenLoras: nextList,
      steps: isLightning ? (lightningNowEnabled ? 4 : 20) : draft.steps,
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
    if (
      draft.refAssets.length === 0 ||
      (needsTwo && draft.refAssets.length < 2)
    ) {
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
          ...(gpuModel ? { gpuModel: normalizeGpuModel(gpuModel) } : {}),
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
    (l) =>
      !l.toLowerCase().includes('minimax_h3_') &&
      !l.toLowerCase().includes('h3_character_swap'),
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

      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold text-slate-700">
          推理底座引擎
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              {
                id: 'qwen-image-edit-2511' as const,
                title: 'Qwen-Image-Edit-2511',
                note: 'L4 24GB 流畅 · 社区换头/多视角 LoRA 全',
              },
              {
                id: 'minimax-h3-image' as const,
                title: 'MiniMax-H3-Image 4K',
                note: '复用 H3 权重 · 16MP 直出 · 最多 16 图',
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleEngineSwitch(item.id)}
              className={`btn-press rounded-xl border px-3 py-2 text-left transition-colors ${
                draft.engine === item.id
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <div className="text-xs font-semibold">{item.title}</div>
              <div
                className={`mt-0.5 text-[10px] ${
                  draft.engine === item.id
                    ? 'text-emerald-300'
                    : 'text-slate-500'
                }`}
              >
                {item.note}
              </div>
            </button>
          ))}
        </div>
      </div>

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

      <CharacterMediaSlots
        draft={draft}
        onChange={onChange}
        slot1Label={activeTaskMeta.slot1Label}
        slot2Label={activeTaskMeta.slot2Label}
        maxRefs={maxRefs}
        uploadingSlot={uploadingSlot}
        onUploadToSlot={(file, slotIdx) => void handleUploadToSlot(file, slotIdx)}
        onOpenLocalCropper={(file) => {
          if (!file) return;
          setCropSource({
            url: URL.createObjectURL(file),
            filename: file.name,
            revokeOnClose: true,
          });
        }}
        onOpenAssetCropper={(asset, replaceIndex) =>
          setCropSource({
            url: asset.url,
            filename: asset.filename,
            revokeOnClose: false,
            replaceIndex,
          })
        }
      />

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

      <CharacterLoraSection
        draft={draft}
        onChange={onChange}
        compatibleRemoteLoras={compatibleRemoteLoras}
        customLoraInput={customLoraInput}
        onChangeCustomLoraInput={setCustomLoraInput}
        onToggleBuiltinQwenLora={toggleBuiltinQwenLora}
        onUpdateLoraStrength={updateLoraStrength}
        onAddCustomLora={addCustomLora}
      />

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

      <CharacterAdvancedSection
        draft={draft}
        onChange={onChange}
        open={advancedOpen}
        onToggle={() => setAdvancedOpen((prev) => !prev)}
      />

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
        <span>
          {submitting
            ? '正在提交换人/换装任务…'
            : `执行${activeTaskMeta.label}`}
        </span>
      </button>

      <ImageCropperModal
        open={Boolean(cropSource)}
        imageUrl={cropSource?.url ?? null}
        sourceFilename={cropSource?.filename ?? 'ref.png'}
        onClose={closeCropper}
        onCroppedUpload={async (blob, filename) => {
          const uploaded = await uploadStudioBlobAsAsset(blob, filename);
          const next = [...draft.refAssets];
          if (
            typeof cropSource?.replaceIndex === 'number' &&
            cropSource.replaceIndex < next.length
          ) {
            next[cropSource.replaceIndex] = uploaded;
          } else {
            next.push(uploaded);
          }
          onChange({ ...draft, refAssets: next.slice(0, maxRefs) });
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
