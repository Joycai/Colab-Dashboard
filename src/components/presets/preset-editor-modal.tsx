'use client';

import { useEffect, useRef, useState } from 'react';
import { Layers, Save, X } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  type AcceleratorType,
  GPU_MODELS,
  SESSION_NAME_REGEX,
  TPU_MODELS,
} from '@/lib/schemas/common';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
  DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
  type DeploymentConfig,
  type DeploymentTemplateId,
  HF_GGUF_QUANT_PREFERENCES,
  type HfGgufLlmDeploymentConfig,
  type MiniMaxH3DeploymentConfig,
  type MiniMaxH3ImageDeploymentConfig,
  type QwenImageEdit2511DeploymentConfig,
  driveModelDirSchema,
  hfGgufLlmDeploymentConfigSchema,
} from '@/lib/schemas/deployment';
import {
  type InstancePreset,
  isSingleShapeModel,
} from '@/lib/schemas/preset';

export interface PresetEditorState {
  mode: 'create' | 'edit' | 'duplicate';
  preset: InstancePreset | null;
}

type DeploymentKind = 'none' | DeploymentTemplateId;

interface PresetEditorModalProps {
  editor: PresetEditorState | null;
  onClose: () => void;
  onSaved: (preset: InstancePreset, mode: PresetEditorState['mode']) => Promise<void> | void;
}

export function PresetEditorModal({
  editor,
  onClose,
  onSaved,
}: PresetEditorModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sessionNamePrefix, setSessionNamePrefix] = useState('');
  const [acceleratorType, setAcceleratorType] =
    useState<AcceleratorType>('gpu');
  const [acceleratorModel, setAcceleratorModel] = useState<string>('T4');
  const [highMem, setHighMem] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [deploymentKind, setDeploymentKind] = useState<DeploymentKind>('none');
  const [miniMaxConfig, setMiniMaxConfig] = useState<MiniMaxH3DeploymentConfig>(
    DEFAULT_MINIMAX_H3_DEPLOYMENT,
  );
  const [miniMaxImageConfig, setMiniMaxImageConfig] =
    useState<MiniMaxH3ImageDeploymentConfig>(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
  const [qwenEditConfig, setQwenEditConfig] =
    useState<QwenImageEdit2511DeploymentConfig>(
      DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
    );
  const [llmConfig, setLlmConfig] = useState<HfGgufLlmDeploymentConfig>(
    DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (editor && !dialog.open) {
      setErrorMsg(null);
      if (editor.preset) {
        const src = editor.preset;
        setName(
          editor.mode === 'duplicate' ? `${src.name}（副本）` : src.name,
        );
        setDescription(src.description);
        setSessionNamePrefix(src.sessionNamePrefix ?? '');
        setAcceleratorType(src.acceleratorType);
        setAcceleratorModel(
          src.acceleratorModel ??
            (src.acceleratorType === 'gpu'
              ? 'T4'
              : src.acceleratorType === 'tpu'
                ? 'V5E1'
                : ''),
        );
        setHighMem(src.highMem);
        setPinned(editor.mode === 'duplicate' ? false : src.pinned);
        if (src.deployment?.templateId === 'minimax-h3') {
          setDeploymentKind('minimax-h3');
          setMiniMaxConfig(src.deployment);
          setMiniMaxImageConfig(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
          setQwenEditConfig(DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT);
          setLlmConfig(DEFAULT_HF_GGUF_LLM_DEPLOYMENT);
        } else if (src.deployment?.templateId === 'minimax-h3-image') {
          setDeploymentKind('minimax-h3-image');
          setMiniMaxImageConfig(src.deployment);
          setMiniMaxConfig(DEFAULT_MINIMAX_H3_DEPLOYMENT);
          setQwenEditConfig(DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT);
          setLlmConfig(DEFAULT_HF_GGUF_LLM_DEPLOYMENT);
        } else if (src.deployment?.templateId === 'qwen-image-edit-2511') {
          setDeploymentKind('qwen-image-edit-2511');
          setQwenEditConfig(src.deployment);
          setMiniMaxConfig(DEFAULT_MINIMAX_H3_DEPLOYMENT);
          setMiniMaxImageConfig(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
          setLlmConfig(DEFAULT_HF_GGUF_LLM_DEPLOYMENT);
        } else if (src.deployment?.templateId === 'hf-gguf-llm') {
          setDeploymentKind('hf-gguf-llm');
          setLlmConfig(src.deployment);
          setMiniMaxConfig(DEFAULT_MINIMAX_H3_DEPLOYMENT);
          setMiniMaxImageConfig(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
          setQwenEditConfig(DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT);
        } else {
          setDeploymentKind('none');
          setMiniMaxConfig(DEFAULT_MINIMAX_H3_DEPLOYMENT);
          setMiniMaxImageConfig(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
          setQwenEditConfig(DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT);
          setLlmConfig(DEFAULT_HF_GGUF_LLM_DEPLOYMENT);
        }
      } else {
        setName('');
        setDescription('');
        setSessionNamePrefix('');
        setAcceleratorType('gpu');
        setAcceleratorModel('T4');
        setHighMem(false);
        setPinned(false);
        setDeploymentKind('none');
        setMiniMaxConfig(DEFAULT_MINIMAX_H3_DEPLOYMENT);
        setMiniMaxImageConfig(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
        setQwenEditConfig(DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT);
        setLlmConfig(DEFAULT_HF_GGUF_LLM_DEPLOYMENT);
      }
      dialog.showModal();
    } else if (!editor && dialog.open) {
      dialog.close();
    }
  }, [editor]);

  const singleShapeDisabled =
    acceleratorType === 'tpu' ||
    (acceleratorType === 'gpu' && isSingleShapeModel(acceleratorModel));

  const handleTypeChange = (nextType: AcceleratorType) => {
    setAcceleratorType(nextType);
    if (nextType === 'cpu') {
      setAcceleratorModel('');
      setDeploymentKind('none');
    } else if (nextType === 'gpu') {
      setAcceleratorModel('T4');
    } else {
      setAcceleratorModel('V5E1');
      setHighMem(false);
      setDeploymentKind('none');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('请输入模板名称');
      return;
    }

    const trimmedPrefix = sessionNamePrefix.trim();
    if (trimmedPrefix && !SESSION_NAME_REGEX.test(trimmedPrefix)) {
      setErrorMsg(
        '会话名前缀必须以字母或数字开头，仅允许字母、数字、下划线或连字符，最长 64 字符',
      );
      return;
    }

    let nextDeployment: DeploymentConfig | null = null;
    if (acceleratorType === 'gpu' && deploymentKind === 'minimax-h3') {
      const validDir = driveModelDirSchema.safeParse(miniMaxConfig.driveModelDir);
      if (!validDir.success) {
        setErrorMsg(
          validDir.error.issues[0]?.message ?? 'Google Drive 目录格式无效',
        );
        return;
      }
      nextDeployment = {
        ...miniMaxConfig,
        driveModelDir: validDir.data,
      };
    } else if (
      acceleratorType === 'gpu' &&
      deploymentKind === 'minimax-h3-image'
    ) {
      const validDir = driveModelDirSchema.safeParse(
        miniMaxImageConfig.driveModelDir,
      );
      if (!validDir.success) {
        setErrorMsg(
          validDir.error.issues[0]?.message ?? 'Google Drive 目录格式无效',
        );
        return;
      }
      nextDeployment = {
        ...miniMaxImageConfig,
        driveModelDir: validDir.data,
      };
    } else if (
      acceleratorType === 'gpu' &&
      deploymentKind === 'qwen-image-edit-2511'
    ) {
      const validDir = driveModelDirSchema.safeParse(
        qwenEditConfig.driveModelDir,
      );
      if (!validDir.success) {
        setErrorMsg(
          validDir.error.issues[0]?.message ?? 'Google Drive 目录格式无效',
        );
        return;
      }
      nextDeployment = {
        ...qwenEditConfig,
        driveModelDir: validDir.data,
      };
    } else if (acceleratorType === 'gpu' && deploymentKind === 'hf-gguf-llm') {
      const validatedLlm = hfGgufLlmDeploymentConfigSchema.safeParse(llmConfig);
      if (!validatedLlm.success) {
        setErrorMsg(
          validatedLlm.error.issues[0]?.message ?? 'HF GGUF LLM 部署参数无效',
        );
        return;
      }
      nextDeployment = validatedLlm.data;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const payload = {
        name: trimmedName,
        description: description.trim(),
        sessionNamePrefix: trimmedPrefix || null,
        acceleratorType,
        acceleratorModel: acceleratorType === 'cpu' ? null : acceleratorModel,
        highMem: singleShapeDisabled ? false : highMem,
        pinned,
        deployment: nextDeployment,
      };

      const saved =
        editor.mode === 'edit' && editor.preset
          ? await apiRequest<InstancePreset>(
              `/api/presets/${encodeURIComponent(editor.preset.id)}`,
              {
                method: 'PATCH',
                body: JSON.stringify(payload),
              },
            )
          : await apiRequest<InstancePreset>('/api/presets', {
              method: 'POST',
              body: JSON.stringify(payload),
            });

      await onSaved(saved, editor.mode);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : '保存模板失败，请重试',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const titleText =
    editor?.mode === 'edit'
      ? '编辑配置模板'
      : editor?.mode === 'duplicate'
        ? '复制为新模板'
        : '新建硬件配置模板';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="preset-editor-title"
      onCancel={(e) => {
        if (submitting) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (!submitting) onClose();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2">
          <Layers className="h-4.5 w-4.5 text-slate-700" />
          <h1 id="preset-editor-title" className="text-base font-semibold">
            {titleText}
          </h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="关闭模板编辑器"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-h-[78vh] space-y-4 overflow-y-auto px-6 py-5 text-xs"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="preset-name-input"
            className="block font-medium text-slate-700"
          >
            模板名称
          </label>
          <input
            id="preset-name-input"
            type="text"
            required
            autoFocus
            value={name}
            disabled={submitting}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：T4 常规调试"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="preset-desc-input"
            className="block font-medium text-slate-700"
          >
            用途说明（可选）
          </label>
          <input
            id="preset-desc-input"
            type="text"
            value={description}
            disabled={submitting}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="适合中小模型推理、脚本验证等场景"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="preset-prefix-input"
            className="block font-medium text-slate-700"
          >
            默认会话名前缀（可选）
          </label>
          <input
            id="preset-prefix-input"
            type="text"
            value={sessionNamePrefix}
            disabled={submitting}
            onChange={(e) => setSessionNamePrefix(e.target.value)}
            placeholder="例如：dev-t4"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div>
            <span className="block font-medium text-slate-700">加速器类型</span>
            <div className="mt-1.5 grid grid-cols-3 gap-2 font-medium">
              {(['cpu', 'gpu', 'tpu'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleTypeChange(type)}
                  className={`rounded-lg border py-1.5 uppercase transition-colors ${
                    acceleratorType === type
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {acceleratorType !== 'cpu' && (
            <div>
              <label
                htmlFor="preset-model-select"
                className="block font-medium text-slate-700"
              >
                加速器型号
              </label>
              <select
                id="preset-model-select"
                value={acceleratorModel}
                disabled={submitting}
                onChange={(e) => {
                  const next = e.target.value;
                  setAcceleratorModel(next);
                  if (isSingleShapeModel(next)) setHighMem(false);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
              >
                {(acceleratorType === 'gpu' ? GPU_MODELS : TPU_MODELS).map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ),
                )}
              </select>
            </div>
          )}

          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={singleShapeDisabled ? false : highMem}
              disabled={singleShapeDisabled || submitting}
              onChange={(e) => setHighMem(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300"
            />
            <div>
              <span
                className={`font-medium ${
                  singleShapeDisabled ? 'text-slate-400' : 'text-slate-800'
                }`}
              >
                默认请求高内存（High-RAM）
              </span>
              <p className="text-[11px] text-slate-500">
                {singleShapeDisabled
                  ? 'L4 与 TPU 仅提供单内存规格，自动禁用高内存标记。'
                  : '适用于 CPU、T4、G4、A100、H100。'}
              </p>
            </div>
          </label>
        </div>

        <label className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={pinned}
            disabled={submitting}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300"
          />
          <span className="font-medium text-slate-800">
            置顶到首页「常用配置模板」快速启动区
          </span>
        </label>

        {acceleratorType === 'gpu' && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="space-y-1.5">
              <span className="block font-medium text-slate-800">
                绑定自动化部署模板（仅 GPU）
              </span>
              <div className="grid grid-cols-2 gap-1.5 font-medium sm:grid-cols-5">
                {(
                  [
                    { id: 'none', label: '不绑定' },
                    { id: 'minimax-h3', label: 'H3 视频' },
                    { id: 'minimax-h3-image', label: 'H3-Image 生图' },
                    { id: 'qwen-image-edit-2511', label: 'Qwen-2511 换装' },
                    { id: 'hf-gguf-llm', label: 'GGUF LLM' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => setDeploymentKind(opt.id)}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] transition-colors ${
                      deploymentKind === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {deploymentKind === 'minimax-h3' && (
              <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="preset-drive-dir"
                    className="block font-medium text-slate-700"
                  >
                    Drive 权重缓存目录
                  </label>
                  <input
                    id="preset-drive-dir"
                    type="text"
                    value={miniMaxConfig.driveModelDir}
                    disabled={submitting}
                    onChange={(e) =>
                      setMiniMaxConfig((prev) => ({
                        ...prev,
                        driveModelDir: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="preset-deploy-workflow"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      工作流
                    </label>
                    <select
                      id="preset-deploy-workflow"
                      value={miniMaxConfig.workflow}
                      disabled={submitting}
                      onChange={(e) =>
                        setMiniMaxConfig((prev) => ({
                          ...prev,
                          workflow: e.target
                            .value as MiniMaxH3DeploymentConfig['workflow'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="fl2va">FL2VA</option>
                      <option value="ref2va">Ref2VA</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-deploy-turbo"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Turbo 模式
                    </label>
                    <select
                      id="preset-deploy-turbo"
                      value={miniMaxConfig.turboMode}
                      disabled={submitting}
                      onChange={(e) =>
                        setMiniMaxConfig((prev) => ({
                          ...prev,
                          turboMode: e.target
                            .value as MiniMaxH3DeploymentConfig['turboMode'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="turbo-8step">8-Step Turbo</option>
                      <option value="turbo-4step">4-Step Turbo</option>
                      <option value="base-30step">原版 30 步</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-deploy-cache"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Drive 读取策略
                    </label>
                    <select
                      id="preset-deploy-cache"
                      value={miniMaxConfig.driveCacheMode}
                      disabled={submitting}
                      onChange={(e) =>
                        setMiniMaxConfig((prev) => ({
                          ...prev,
                          driveCacheMode: e.target
                            .value as MiniMaxH3DeploymentConfig['driveCacheMode'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="drive-symlink">Drive 直连</option>
                      <option value="nvme-sync">NVMe 暂存</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={miniMaxConfig.enableCharacterSwapLora}
                    disabled={submitting}
                    onChange={(e) =>
                      setMiniMaxConfig((prev) => ({
                        ...prev,
                        enableCharacterSwapLora: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>启用 Ref2VA 视频换人 LoRA (h3_character_swap_v1.5)</span>
                </label>
              </div>
            )}

            {deploymentKind === 'minimax-h3-image' && (
              <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="preset-img-drive-dir"
                    className="block font-medium text-slate-700"
                  >
                    Drive 权重缓存目录
                  </label>
                  <input
                    id="preset-img-drive-dir"
                    type="text"
                    value={miniMaxImageConfig.driveModelDir}
                    disabled={submitting}
                    onChange={(e) =>
                      setMiniMaxImageConfig((prev) => ({
                        ...prev,
                        driveModelDir: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="preset-img-workflow"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      默认工作流
                    </label>
                    <select
                      id="preset-img-workflow"
                      value={miniMaxImageConfig.workflow}
                      disabled={submitting}
                      onChange={(e) =>
                        setMiniMaxImageConfig((prev) => ({
                          ...prev,
                          workflow: e.target
                            .value as MiniMaxH3ImageDeploymentConfig['workflow'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="t2i">T2I 文生图</option>
                      <option value="edit">Edit 多图编辑</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-img-quant"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      DiT 量化精度
                    </label>
                    <select
                      id="preset-img-quant"
                      value={miniMaxImageConfig.quantPreset}
                      disabled={submitting}
                      onChange={(e) =>
                        setMiniMaxImageConfig((prev) => ({
                          ...prev,
                          quantPreset: e.target
                            .value as MiniMaxH3ImageDeploymentConfig['quantPreset'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="auto">auto</option>
                      <option value="int8_convrot">INT8 ConvRot</option>
                      <option value="w4a8">W4A8</option>
                      <option value="bf16">BF16</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-img-cache"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Drive 读取策略
                    </label>
                    <select
                      id="preset-img-cache"
                      value={miniMaxImageConfig.driveCacheMode}
                      disabled={submitting}
                      onChange={(e) =>
                        setMiniMaxImageConfig((prev) => ({
                          ...prev,
                          driveCacheMode: e.target
                            .value as MiniMaxH3ImageDeploymentConfig['driveCacheMode'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="nvme-sync">NVMe 暂存</option>
                      <option value="drive-symlink">Drive 直连</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {deploymentKind === 'qwen-image-edit-2511' && (
              <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="preset-qwen-drive-dir"
                    className="block font-medium text-slate-700"
                  >
                    Drive 权重缓存目录
                  </label>
                  <input
                    id="preset-qwen-drive-dir"
                    type="text"
                    value={qwenEditConfig.driveModelDir}
                    disabled={submitting}
                    onChange={(e) =>
                      setQwenEditConfig((prev) => ({
                        ...prev,
                        driveModelDir: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="preset-qwen-quant"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      DiT 量化精度
                    </label>
                    <select
                      id="preset-qwen-quant"
                      value={qwenEditConfig.quantPreset}
                      disabled={submitting}
                      onChange={(e) =>
                        setQwenEditConfig((prev) => ({
                          ...prev,
                          quantPreset: e.target
                            .value as QwenImageEdit2511DeploymentConfig['quantPreset'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="auto">auto (FP8Mixed)</option>
                      <option value="fp8mixed">FP8Mixed</option>
                      <option value="int8_convrot">INT8 ConvRot</option>
                      <option value="bf16">BF16</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-qwen-cache"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Drive 读取策略
                    </label>
                    <select
                      id="preset-qwen-cache"
                      value={qwenEditConfig.driveCacheMode}
                      disabled={submitting}
                      onChange={(e) =>
                        setQwenEditConfig((prev) => ({
                          ...prev,
                          driveCacheMode: e.target
                            .value as QwenImageEdit2511DeploymentConfig['driveCacheMode'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="nvme-sync">NVMe 暂存</option>
                      <option value="drive-symlink">Drive 直连</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {deploymentKind === 'hf-gguf-llm' && (
              <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="preset-llm-repo"
                    className="block font-medium text-slate-700"
                  >
                    Hugging Face GGUF 仓库 ID
                  </label>
                  <input
                    id="preset-llm-repo"
                    type="text"
                    value={llmConfig.hfRepoId}
                    disabled={submitting}
                    onChange={(e) =>
                      setLlmConfig((prev) => ({
                        ...prev,
                        hfRepoId: e.target.value,
                      }))
                    }
                    placeholder="AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="preset-llm-alias"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      OpenAI Model ID 别名
                    </label>
                    <input
                      id="preset-llm-alias"
                      type="text"
                      value={llmConfig.modelAlias}
                      disabled={submitting}
                      onChange={(e) =>
                        setLlmConfig((prev) => ({
                          ...prev,
                          modelAlias: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-llm-quant"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      量化档位偏好
                    </label>
                    <select
                      id="preset-llm-quant"
                      value={llmConfig.quantPreference}
                      disabled={submitting}
                      onChange={(e) =>
                        setLlmConfig((prev) => ({
                          ...prev,
                          quantPreference: e.target
                            .value as HfGgufLlmDeploymentConfig['quantPreference'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900"
                    >
                      {HF_GGUF_QUANT_PREFERENCES.map((q) => (
                        <option key={q} value={q}>
                          {q === 'auto' ? 'auto (按显卡自动匹配)' : q}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="preset-llm-ctx"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      上下文长度
                    </label>
                    <input
                      id="preset-llm-ctx"
                      type="number"
                      min={2048}
                      max={131072}
                      step={1}
                      value={llmConfig.ctxSize}
                      disabled={submitting}
                      onChange={(e) =>
                        setLlmConfig((prev) => ({
                          ...prev,
                          ctxSize: Number(e.target.value) || 16384,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-llm-port"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      本地端口
                    </label>
                    <input
                      id="preset-llm-port"
                      type="number"
                      min={1024}
                      max={65535}
                      value={llmConfig.localPort}
                      disabled={submitting}
                      onChange={(e) =>
                        setLlmConfig((prev) => ({
                          ...prev,
                          localPort: Number(e.target.value) || 8080,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="preset-llm-cache"
                      className="block text-[11px] font-medium text-slate-700"
                    >
                      Drive 读取策略
                    </label>
                    <select
                      id="preset-llm-cache"
                      value={llmConfig.driveCacheMode}
                      disabled={submitting}
                      onChange={(e) =>
                        setLlmConfig((prev) => ({
                          ...prev,
                          driveCacheMode: e.target
                            .value as HfGgufLlmDeploymentConfig['driveCacheMode'],
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                    >
                      <option value="nvme-sync">NVMe 暂存</option>
                      <option value="drive-symlink">Drive 直连</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="preset-llm-drive-dir"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    Drive 权重缓存根目录
                  </label>
                  <input
                    id="preset-llm-drive-dir"
                    type="text"
                    value={llmConfig.driveModelDir}
                    disabled={submitting}
                    onChange={(e) =>
                      setLlmConfig((prev) => ({
                        ...prev,
                        driveModelDir: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{submitting ? '保存中…' : '保存模板'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
