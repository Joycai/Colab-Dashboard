'use client';

import { useEffect, useRef, useState } from 'react';
import { Layers, Save, X } from 'lucide-react';
import {
  MiniMaxH3DeploymentFields,
  MiniMaxH3ImageDeploymentFields,
  QwenEditDeploymentFields,
} from '@/components/presets/editor/comfy-deployment-fields';
import { LlmDeploymentFields } from '@/components/presets/editor/llm-deployment-fields';
import { PresetBaseFields } from '@/components/presets/editor/preset-base-fields';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  type AcceleratorType,
  SESSION_NAME_REGEX,
} from '@/lib/schemas/common';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
  DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
  type DeploymentConfig,
  type DeploymentTemplateId,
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
  onSaved: (
    preset: InstancePreset,
    mode: PresetEditorState['mode'],
  ) => Promise<void> | void;
}

const DEPLOYMENT_KIND_OPTIONS = [
  { id: 'none', label: '不绑定' },
  { id: 'minimax-h3', label: 'H3 视频' },
  { id: 'minimax-h3-image', label: 'H3-Image 生图' },
  { id: 'qwen-image-edit-2511', label: 'Qwen-2511 换装' },
  { id: 'hf-gguf-llm', label: 'GGUF LLM' },
] as const;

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
    useState<MiniMaxH3ImageDeploymentConfig>(
      DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
    );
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
      setMiniMaxConfig(DEFAULT_MINIMAX_H3_DEPLOYMENT);
      setMiniMaxImageConfig(DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT);
      setQwenEditConfig(DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT);
      setLlmConfig(DEFAULT_HF_GGUF_LLM_DEPLOYMENT);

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
        } else if (src.deployment?.templateId === 'minimax-h3-image') {
          setDeploymentKind('minimax-h3-image');
          setMiniMaxImageConfig(src.deployment);
        } else if (src.deployment?.templateId === 'qwen-image-edit-2511') {
          setDeploymentKind('qwen-image-edit-2511');
          setQwenEditConfig(src.deployment);
        } else if (src.deployment?.templateId === 'hf-gguf-llm') {
          setDeploymentKind('hf-gguf-llm');
          setLlmConfig(src.deployment);
        } else {
          setDeploymentKind('none');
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
    if (acceleratorType === 'gpu' && deploymentKind !== 'none') {
      if (deploymentKind === 'hf-gguf-llm') {
        const validatedLlm =
          hfGgufLlmDeploymentConfigSchema.safeParse(llmConfig);
        if (!validatedLlm.success) {
          setErrorMsg(
            validatedLlm.error.issues[0]?.message ??
              'HF GGUF LLM 部署参数无效',
          );
          return;
        }
        nextDeployment = validatedLlm.data;
      } else {
        const targetCfg =
          deploymentKind === 'minimax-h3'
            ? miniMaxConfig
            : deploymentKind === 'minimax-h3-image'
              ? miniMaxImageConfig
              : qwenEditConfig;
        const validDir = driveModelDirSchema.safeParse(targetCfg.driveModelDir);
        if (!validDir.success) {
          setErrorMsg(
            validDir.error.issues[0]?.message ?? 'Google Drive 目录格式无效',
          );
          return;
        }
        nextDeployment = { ...targetCfg, driveModelDir: validDir.data };
      }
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
              { method: 'PATCH', body: JSON.stringify(payload) },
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
          <h2 id="preset-editor-title" className="text-base font-semibold">
            {titleText}
          </h2>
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
        <PresetBaseFields
          name={name}
          description={description}
          sessionNamePrefix={sessionNamePrefix}
          acceleratorType={acceleratorType}
          acceleratorModel={acceleratorModel}
          highMem={highMem}
          pinned={pinned}
          singleShapeDisabled={singleShapeDisabled}
          submitting={submitting}
          onChangeName={setName}
          onChangeDescription={setDescription}
          onChangePrefix={setSessionNamePrefix}
          onChangeType={handleTypeChange}
          onChangeModel={setAcceleratorModel}
          onChangeHighMem={setHighMem}
          onChangePinned={setPinned}
        />

        {acceleratorType === 'gpu' && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="space-y-1.5">
              <span className="block font-medium text-slate-800">
                绑定自动化部署模板（仅 GPU）
              </span>
              <div className="grid grid-cols-2 gap-1.5 font-medium sm:grid-cols-5">
                {DEPLOYMENT_KIND_OPTIONS.map((opt) => (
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
              <MiniMaxH3DeploymentFields
                config={miniMaxConfig}
                submitting={submitting}
                onChange={setMiniMaxConfig}
              />
            )}
            {deploymentKind === 'minimax-h3-image' && (
              <MiniMaxH3ImageDeploymentFields
                config={miniMaxImageConfig}
                submitting={submitting}
                onChange={setMiniMaxImageConfig}
              />
            )}
            {deploymentKind === 'qwen-image-edit-2511' && (
              <QwenEditDeploymentFields
                config={qwenEditConfig}
                submitting={submitting}
                onChange={setQwenEditConfig}
              />
            )}
            {deploymentKind === 'hf-gguf-llm' && (
              <LlmDeploymentFields
                config={llmConfig}
                submitting={submitting}
                onChange={setLlmConfig}
              />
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
