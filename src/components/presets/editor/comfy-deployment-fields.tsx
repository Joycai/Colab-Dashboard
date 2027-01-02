'use client';

import type { Dispatch, SetStateAction } from 'react';
import {
  PresetDriveCacheModeSelect,
  PresetDriveDirField,
} from '@/components/presets/editor/drive-cache-fields';
import type {
  MiniMaxH3DeploymentConfig,
  MiniMaxH3ImageDeploymentConfig,
  QwenImageEdit2511DeploymentConfig,
} from '@/lib/schemas/deployment';

export function MiniMaxH3DeploymentFields({
  config,
  submitting,
  onChange,
}: {
  config: MiniMaxH3DeploymentConfig;
  submitting: boolean;
  onChange: Dispatch<SetStateAction<MiniMaxH3DeploymentConfig>>;
}) {
  return (
    <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
      <PresetDriveDirField
        id="preset-drive-dir"
        value={config.driveModelDir}
        disabled={submitting}
        onChange={(driveModelDir) =>
          onChange((prev) => ({ ...prev, driveModelDir }))
        }
      />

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
            value={config.workflow}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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
            value={config.turboMode}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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

        <PresetDriveCacheModeSelect
          id="preset-deploy-cache"
          value={config.driveCacheMode}
          disabled={submitting}
          symlinkFirst
          onChange={(driveCacheMode) =>
            onChange((prev) => ({ ...prev, driveCacheMode }))
          }
        />
      </div>

      <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
        <input
          type="checkbox"
          checked={config.enableCharacterSwapLora}
          disabled={submitting}
          onChange={(e) =>
            onChange((prev) => ({
              ...prev,
              enableCharacterSwapLora: e.target.checked,
            }))
          }
          className="h-3.5 w-3.5 rounded border-slate-300"
        />
        <span>启用 Ref2VA 视频换人 LoRA (h3_character_swap_v1.5)</span>
      </label>
    </div>
  );
}

export function MiniMaxH3ImageDeploymentFields({
  config,
  submitting,
  onChange,
}: {
  config: MiniMaxH3ImageDeploymentConfig;
  submitting: boolean;
  onChange: Dispatch<SetStateAction<MiniMaxH3ImageDeploymentConfig>>;
}) {
  return (
    <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
      <PresetDriveDirField
        id="preset-img-drive-dir"
        value={config.driveModelDir}
        disabled={submitting}
        onChange={(driveModelDir) =>
          onChange((prev) => ({ ...prev, driveModelDir }))
        }
      />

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
            value={config.workflow}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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
            value={config.quantPreset}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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

        <PresetDriveCacheModeSelect
          id="preset-img-cache"
          value={config.driveCacheMode}
          disabled={submitting}
          onChange={(driveCacheMode) =>
            onChange((prev) => ({ ...prev, driveCacheMode }))
          }
        />
      </div>
    </div>
  );
}

export function QwenEditDeploymentFields({
  config,
  submitting,
  onChange,
}: {
  config: QwenImageEdit2511DeploymentConfig;
  submitting: boolean;
  onChange: Dispatch<SetStateAction<QwenImageEdit2511DeploymentConfig>>;
}) {
  return (
    <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5">
      <PresetDriveDirField
        id="preset-qwen-drive-dir"
        value={config.driveModelDir}
        disabled={submitting}
        onChange={(driveModelDir) =>
          onChange((prev) => ({ ...prev, driveModelDir }))
        }
      />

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
            value={config.quantPreset}
            disabled={submitting}
            onChange={(e) =>
              onChange((prev) => ({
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

        <PresetDriveCacheModeSelect
          id="preset-qwen-cache"
          value={config.driveCacheMode}
          disabled={submitting}
          onChange={(driveCacheMode) =>
            onChange((prev) => ({ ...prev, driveCacheMode }))
          }
        />
      </div>
    </div>
  );
}
