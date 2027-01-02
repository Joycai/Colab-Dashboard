'use client';

import type { Dispatch, SetStateAction } from 'react';
import {
  PresetDriveCacheModeSelect,
  PresetDriveDirField,
} from '@/components/presets/editor/drive-cache-fields';
import {
  HF_GGUF_QUANT_PREFERENCES,
  type HfGgufLlmDeploymentConfig,
} from '@/lib/schemas/deployment';

export function LlmDeploymentFields({
  config,
  submitting,
  onChange,
}: {
  config: HfGgufLlmDeploymentConfig;
  submitting: boolean;
  onChange: Dispatch<SetStateAction<HfGgufLlmDeploymentConfig>>;
}) {
  return (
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
          value={config.hfRepoId}
          disabled={submitting}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, hfRepoId: e.target.value }))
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
            value={config.modelAlias}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, modelAlias: e.target.value }))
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
            value={config.quantPreference}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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
            value={config.ctxSize}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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
            value={config.localPort}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                localPort: Number(e.target.value) || 8080,
              }))
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900"
          />
        </div>

        <PresetDriveCacheModeSelect
          id="preset-llm-cache"
          value={config.driveCacheMode}
          disabled={submitting}
          onChange={(driveCacheMode) =>
            onChange((prev) => ({ ...prev, driveCacheMode }))
          }
        />
      </div>

      <PresetDriveDirField
        id="preset-llm-drive-dir"
        label="Drive 权重缓存根目录"
        value={config.driveModelDir}
        disabled={submitting}
        onChange={(driveModelDir) =>
          onChange((prev) => ({ ...prev, driveModelDir }))
        }
      />
    </div>
  );
}
