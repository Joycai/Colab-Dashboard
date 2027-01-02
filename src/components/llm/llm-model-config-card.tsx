'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Terminal,
  Unplug,
} from 'lucide-react';
import {
  type HfGgufLlmGpuProfile,
  resolveEffectiveQuant,
} from '@/lib/deployments/hf-gguf-llm';
import {
  HF_GGUF_QUANT_PREFERENCES,
  type HfGgufLlmDeploymentConfig,
  LLM_KV_CACHE_TYPES,
  LLM_MOE_OFFLOAD_MODES,
} from '@/lib/schemas/deployment';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { LlmRuntimeSnapshot } from '@/lib/schemas/llm';

interface LlmModelConfigCardProps {
  activeInstance: ColabInstance | null;
  activeGpuProfile: HfGgufLlmGpuProfile;
  config: HfGgufLlmDeploymentConfig;
  onChangeConfig: React.Dispatch<
    React.SetStateAction<HfGgufLlmDeploymentConfig>
  >;
  useDriveCache: boolean;
  onChangeUseDriveCache: (checked: boolean) => void;
  validationError: string | null;
  snapshot: LlmRuntimeSnapshot | null;
  canInteract: boolean;
  selectedSession: string;
  preparing: boolean;
  cancelling: boolean;
  togglingTunnel: boolean;
  showLogs: boolean;
  onToggleLogs: () => void;
  onPrepare: (options?: { force?: boolean }) => void;
  onCancelPrepare: () => void;
  onTunnelAction: (action: 'connect' | 'disconnect') => void;
}

export function LlmModelConfigCard({
  activeInstance,
  activeGpuProfile,
  config,
  onChangeConfig,
  useDriveCache,
  onChangeUseDriveCache,
  validationError,
  snapshot,
  canInteract,
  selectedSession,
  preparing,
  cancelling,
  togglingTunnel,
  showLogs,
  onToggleLogs,
  onPrepare,
  onCancelPrepare,
  onTunnelAction,
}: LlmModelConfigCardProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const isPreparing = snapshot?.prepareState === 'preparing';
  const tunnelConnected = snapshot?.tunnel?.status === 'connected';
  const serverReady = Boolean(snapshot?.serverReady);
  const validationValid = validationError === null;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            1. Hugging Face 模型与量化部署参数
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            当前实例显卡：
            {activeInstance?.acceleratorModel ?? 'A100（未选中实例按 A100 预览）'}{' '}
            · 自动匹配量化：
            <span className="font-mono font-semibold text-slate-700">
              {resolveEffectiveQuant(activeInstance?.acceleratorModel, config)}
            </span>
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
          {activeGpuProfile.vramLabel}
        </span>
      </div>

      {activeGpuProfile.warning && activeInstance && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>{activeGpuProfile.warning}</span>
        </div>
      )}

      <div className="space-y-3 text-xs">
        <div className="space-y-1">
          <label
            htmlFor="llm-hf-repo"
            className="block font-medium text-slate-700"
          >
            Hugging Face GGUF 仓库 ID
          </label>
          <input
            id="llm-hf-repo"
            type="text"
            value={config.hfRepoId}
            onChange={(e) =>
              onChangeConfig((prev) => ({ ...prev, hfRepoId: e.target.value }))
            }
            placeholder="AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
          />
          <p className="text-[11px] text-slate-500">
            支持任意公开 GGUF 仓库；若需拉取私有/受限仓库，可在 Colab 实例内执行一次{' '}
            <code className="rounded bg-slate-100 px-1 font-mono">
              hf auth login
            </code>
            （Token 不经过或落盘本工具）。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="llm-quant-pref"
              className="block font-medium text-slate-700"
            >
              量化档位匹配
            </label>
            <select
              id="llm-quant-pref"
              value={config.quantPreference}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  quantPreference: e.target
                    .value as HfGgufLlmDeploymentConfig['quantPreference'],
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
            >
              {HF_GGUF_QUANT_PREFERENCES.map((q) => (
                <option key={q} value={q}>
                  {q === 'auto'
                    ? `auto (当前卡推荐 ${activeGpuProfile.recommendedQuant})`
                    : q}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="llm-model-alias"
              className="block font-medium text-slate-700"
            >
              OpenAI Model ID 别名
            </label>
            <input
              id="llm-model-alias"
              type="text"
              value={config.modelAlias}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  modelAlias: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <label
              htmlFor="llm-ctx-size"
              className="block font-medium text-slate-700"
            >
              上下文 (-c)
            </label>
            <input
              id="llm-ctx-size"
              type="number"
              min={2048}
              max={131072}
              step={1}
              value={config.ctxSize}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  ctxSize: Number(e.target.value) || 16384,
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="llm-local-port"
              className="block font-medium text-slate-700"
            >
              本地映射端口
            </label>
            <input
              id="llm-local-port"
              type="number"
              min={1024}
              max={65535}
              value={config.localPort}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  localPort: Number(e.target.value) || 8080,
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="llm-kv-type"
              className="block font-medium text-slate-700"
            >
              KV Cache 精度
            </label>
            <select
              id="llm-kv-type"
              value={config.kvCacheType}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  kvCacheType: e.target
                    .value as HfGgufLlmDeploymentConfig['kvCacheType'],
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900"
            >
              {LLM_KV_CACHE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={useDriveCache}
                onChange={(e) => onChangeUseDriveCache(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              <span>持久化权重到 Google Drive（防重复下载）</span>
            </label>
            {useDriveCache && (
              <select
                aria-label="Google Drive 缓存读取策略"
                value={config.driveCacheMode}
                onChange={(e) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    driveCacheMode: e.target
                      .value as HfGgufLlmDeploymentConfig['driveCacheMode'],
                  }))
                }
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
              >
                <option value="nvme-sync">NVMe 暂存（rsync 后高速加载）</option>
                <option value="drive-symlink">Drive 直连加载（免复制秒启）</option>
              </select>
            )}
          </div>

          {useDriveCache && (
            <input
              aria-label="Google Drive LLM 缓存根目录"
              type="text"
              value={config.driveModelDir}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  driveModelDir: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
            />
          )}
        </div>

        <div>
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
          >
            <ChevronDown
              data-open={showAdvanced ? 'true' : 'false'}
              className="disclosure-chevron h-3.5 w-3.5"
            />
            <span>高级引擎选项（精确文件 / MoE 卸载 / Bearer Key）</span>
          </button>

          {showAdvanced && (
            <div className="disclosure-panel mt-2.5 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="llm-custom-file"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    指定精确 .gguf 文件（可选）
                  </label>
                  <input
                    id="llm-custom-file"
                    type="text"
                    value={config.customGgufFile ?? ''}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        customGgufFile: e.target.value || undefined,
                      }))
                    }
                    placeholder="留空则按量化档位自动选择"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="llm-mmproj-file"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    多模态 mmproj 文件（可选）
                  </label>
                  <input
                    id="llm-mmproj-file"
                    type="text"
                    value={config.mmprojFile ?? ''}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        mmprojFile: e.target.value || undefined,
                      }))
                    }
                    placeholder="如 mmproj-F16.gguf"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="llm-moe-offload"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    MoE 专家层策略
                  </label>
                  <select
                    id="llm-moe-offload"
                    value={config.moeOffloadMode}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        moeOffloadMode: e.target
                          .value as HfGgufLlmDeploymentConfig['moeOffloadMode'],
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px]"
                  >
                    {LLM_MOE_OFFLOAD_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m === 'auto'
                          ? 'auto (T4 自动启用 CPU 专家卸载)'
                          : m === 'cpu-experts'
                            ? 'cpu-experts (-ot .ffn_.*_exps.=CPU)'
                            : 'none (全层常驻 GPU)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="llm-remote-port"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    远端 llama-server 端口
                  </label>
                  <input
                    id="llm-remote-port"
                    type="number"
                    min={1024}
                    max={65535}
                    value={config.remotePort}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        remotePort: Number(e.target.value) || 18080,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-[11px] text-slate-700">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={config.enableFlashAttention}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        enableFlashAttention: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>FlashAttention (-fa on)</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={config.enableJinja}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        enableJinja: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>Jinja Tool Calling (--jinja)</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={config.requireApiKey}
                    onChange={(e) =>
                      onChangeConfig((prev) => ({
                        ...prev,
                        requireApiKey: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>生成会话随机 Bearer API Key（不落盘）</span>
                </label>
              </div>
            </div>
          )}
        </div>

        {validationError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
            {validationError}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-3">
        {snapshot?.prepareState === 'error' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
            <div className="flex min-w-0 items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              <span className="truncate font-medium">{snapshot.stageText}</span>
            </div>
            <button
              type="button"
              disabled={
                !canInteract || !selectedSession || preparing || !validationValid
              }
              onClick={() => onPrepare({ force: true })}
              className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              重试初始化
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {isPreparing ? (
            <>
              <button
                type="button"
                disabled={cancelling || !selectedSession}
                onClick={onCancelPrepare}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>中止部署</span>
              </button>
              <button
                type="button"
                disabled={
                  !canInteract ||
                  !selectedSession ||
                  preparing ||
                  !validationValid
                }
                onClick={() => onPrepare({ force: true })}
                className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${preparing ? 'animate-spin' : ''}`}
                />
                <span>强制重新初始化</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={
                !canInteract ||
                !selectedSession ||
                preparing ||
                !validationValid
              }
              onClick={() =>
                onPrepare({
                  force: snapshot?.prepareState === 'error' || serverReady,
                })
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {preparing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>正在部署并拉起 OpenAI API…</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>
                    {snapshot?.prepareState === 'error'
                      ? '重新初始化并启动 OpenAI API'
                      : serverReady &&
                          (config.hfRepoId !== snapshot?.config.hfRepoId ||
                            config.modelAlias !== snapshot?.config.modelAlias)
                        ? '切换部署该模型'
                        : serverReady
                          ? '重新初始化 / 重启服务'
                          : '一键部署并启动 OpenAI API'}
                  </span>
                </>
              )}
            </button>
          )}

          {tunnelConnected ? (
            <button
              type="button"
              disabled={togglingTunnel || !selectedSession}
              onClick={() => onTunnelAction('disconnect')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <Unplug className="h-3.5 w-3.5" />
              <span>断开隧道</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canInteract || togglingTunnel || !selectedSession}
              onClick={() => onTunnelAction('connect')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>仅连本机隧道</span>
            </button>
          )}
        </div>

        {snapshot && (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-800">
                {snapshot.stageText}
              </span>
              <span className="font-mono text-[11px] font-semibold text-slate-600">
                {snapshot.progressPercent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full transition-all duration-300 ${
                  snapshot.prepareState === 'error'
                    ? 'bg-rose-500'
                    : serverReady
                      ? 'bg-emerald-500'
                      : 'bg-slate-900'
                }`}
                style={{ width: `${snapshot.progressPercent}%` }}
              />
            </div>
            {snapshot.logTail.length > 0 && (
              <div>
                <button
                  type="button"
                  aria-expanded={showLogs}
                  onClick={onToggleLogs}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                >
                  <Terminal className="h-3 w-3" />
                  <span>
                    {showLogs
                      ? '隐藏远端部署日志'
                      : `查看远端部署日志 (${snapshot.logTail.length} 行)`}
                  </span>
                  <ChevronDown
                    data-open={showLogs ? 'true' : 'false'}
                    className="disclosure-chevron h-3.5 w-3.5"
                  />
                </button>
                {showLogs && (
                  <pre className="disclosure-panel mt-2 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100">
                    {snapshot.logTail.join('\n')}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
