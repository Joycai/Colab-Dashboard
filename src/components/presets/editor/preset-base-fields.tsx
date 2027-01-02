'use client';

import {
  type AcceleratorType,
  GPU_MODELS,
  TPU_MODELS,
} from '@/lib/schemas/common';
import { isSingleShapeModel } from '@/lib/schemas/preset';

interface PresetBaseFieldsProps {
  name: string;
  description: string;
  sessionNamePrefix: string;
  acceleratorType: AcceleratorType;
  acceleratorModel: string;
  highMem: boolean;
  pinned: boolean;
  singleShapeDisabled: boolean;
  submitting: boolean;
  onChangeName: (value: string) => void;
  onChangeDescription: (value: string) => void;
  onChangePrefix: (value: string) => void;
  onChangeType: (nextType: AcceleratorType) => void;
  onChangeModel: (nextModel: string) => void;
  onChangeHighMem: (checked: boolean) => void;
  onChangePinned: (checked: boolean) => void;
}

export function PresetBaseFields({
  name,
  description,
  sessionNamePrefix,
  acceleratorType,
  acceleratorModel,
  highMem,
  pinned,
  singleShapeDisabled,
  submitting,
  onChangeName,
  onChangeDescription,
  onChangePrefix,
  onChangeType,
  onChangeModel,
  onChangeHighMem,
  onChangePinned,
}: PresetBaseFieldsProps) {
  return (
    <>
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
          onChange={(e) => onChangeName(e.target.value)}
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
          onChange={(e) => onChangeDescription(e.target.value)}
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
          onChange={(e) => onChangePrefix(e.target.value)}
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
                onClick={() => onChangeType(type)}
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
                onChangeModel(next);
                if (isSingleShapeModel(next)) onChangeHighMem(false);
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
            onChange={(e) => onChangeHighMem(e.target.checked)}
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
          onChange={(e) => onChangePinned(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-slate-300"
        />
        <span className="font-medium text-slate-800">
          置顶到首页「常用配置模板」快速启动区
        </span>
      </label>
    </>
  );
}
