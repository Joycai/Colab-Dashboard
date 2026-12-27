'use client';

import { useEffect, useState } from 'react';
import {
  ChevronDown,
  Cpu,
  ExternalLink,
  HardDrive,
  Loader2,
  PlugZap,
  Play,
  Power,
  Rocket,
  Terminal,
  Trash2,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { InstancePreset } from '@/lib/schemas/preset';
import type {
  StudioModelId,
  StudioRuntimeSnapshot,
  StudioTunnelStatus,
} from '@/lib/schemas/studio';
import { useConsole } from '@/components/console-provider';
import { DriveMountModal } from './drive-mount-modal';

interface RuntimeBarProps {
  activeModelId: StudioModelId;
  instances: ColabInstance[];
  selectedSession: string | null;
  onSelectSession: (sessionName: string) => void;
  runtime: StudioRuntimeSnapshot | null;
  onRefreshRuntime: (sessionName?: string) => Promise<void>;
  presets: InstancePreset[];
}

export function RuntimeBar({
  activeModelId,
  instances,
  selectedSession,
  onSelectSession,
  runtime,
  onRefreshRuntime,
  presets,
}: RuntimeBarProps) {
  const { openLaunchModal, openStopModal, usage, notify } = useConsole();

  const [useDriveCache, setUseDriveCache] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [actionBusy, setActionBusy] = useState<'prepare' | 'cancel' | 'tunnel' | null>(
    null,
  );

  const targetModelId = activeModelId;
  const targetModelLabel =
    targetModelId === 'qwen-image-edit-2511'
      ? 'Qwen-Image-Edit-2511'
      : targetModelId === 'minimax-h3-image'
        ? 'MiniMax-H3-Image'
        : 'MiniMax-H3';

  const selectedInstance =
    instances.find((item) => item.sessionName === selectedSession) ?? null;
  const activePreset =
    presets.find((item) => item.deployment?.templateId === targetModelId) ??
    presets.find((item) => item.deployment?.templateId === 'minimax-h3') ??
    null;

  const isPreparing = runtime?.prepareState === 'preparing';
  const comfyReady = Boolean(runtime?.comfyReady);

  useEffect(() => {
    if (runtime?.prepareState === 'error' && runtime.logTail.length > 0) {
      setLogsExpanded(true);
    }
  }, [runtime?.prepareState, runtime?.logTail.length]);

  const handlePrepare = async (force = false) => {
    if (!selectedSession) return;
    setActionBusy('prepare');
    try {
      await apiRequest<StudioRuntimeSnapshot>('/api/studio/runtime/prepare', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: selectedSession,
          modelId: targetModelId,
          gpuModel:
            selectedInstance?.acceleratorType === 'gpu' &&
            selectedInstance.acceleratorModel
              ? selectedInstance.acceleratorModel
              : undefined,
          workflow: 'ref2va',
          turboMode: 'turbo-4step',
          enableCharacterSwapLora: true,
          quantPreset: 'auto',
          promptEnhancer: 'none',
          attentionMode: 'sdpa-flash',
          useDriveCache,
          force,
        }),
      });
      setLogsExpanded(true);
      notify({
        type: 'success',
        message: force
          ? `已终止旧任务并重新初始化 ${targetModelLabel} 运行时，请在下方观察实时进度。`
          : `已开始初始化 ${targetModelLabel} 运行时，请在下方观察实时进度。`,
      });
      await onRefreshRuntime(selectedSession);
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '启动运行时初始化失败',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleCancelPrepare = async () => {
    if (!selectedSession) return;
    setActionBusy('cancel');
    try {
      await apiRequest<StudioRuntimeSnapshot>('/api/studio/runtime/prepare', {
        method: 'DELETE',
        body: JSON.stringify({ sessionName: selectedSession }),
      });
      notify({
        type: 'success',
        message: '已中止当前初始化任务，可重新初始化或切换其他服务。',
      });
      await onRefreshRuntime(selectedSession);
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '中止初始化失败',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleConnectTunnel = async () => {
    if (!selectedSession) return;
    setActionBusy('tunnel');
    try {
      const res = await apiRequest<StudioTunnelStatus>(
        '/api/studio/runtime/tunnel',
        {
          method: 'POST',
          body: JSON.stringify({ sessionName: selectedSession }),
        },
      );
      notify({
        type: res.comfyReady ? 'success' : 'error',
        message: res.comfyReady
          ? `已连接 ComfyUI 本地隧道：${res.localUrl}`
          : 'SSH 隧道已连通，但实例尚未启动 ComfyUI（可点击「一键准备环境」部署）。',
      });
      await onRefreshRuntime(selectedSession);
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '连接 ComfyUI 隧道失败',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleCloseTunnel = async () => {
    if (!selectedSession) return;
    setActionBusy('tunnel');
    try {
      await apiRequest('/api/studio/runtime/tunnel', {
        method: 'DELETE',
        body: JSON.stringify({ sessionName: selectedSession }),
      });
      await onRefreshRuntime(selectedSession);
      notify({ type: 'success', message: '已关闭本地 ComfyUI SSH 隧道。' });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '关闭隧道失败',
      });
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-slate-600" />
            <label
              htmlFor="studio-instance-select"
              className="text-xs font-semibold text-slate-800"
            >
              目标 Colab 实例
            </label>
          </div>

          {instances.length > 0 ? (
            <select
              id="studio-instance-select"
              value={selectedSession ?? ''}
              onChange={(e) => onSelectSession(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              {instances.map((inst) => (
                <option key={inst.endpoint} value={inst.sessionName}>
                  {inst.sessionName} · {inst.acceleratorModel ?? inst.acceleratorType.toUpperCase()}
                  {inst.highMem ? ' (High-RAM)' : ''}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1 text-xs text-slate-500">
              当前无运行中 GPU 实例
            </span>
          )}

          <button
            type="button"
            onClick={() => openLaunchModal(activePreset)}
            className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>启动 {targetModelLabel} 实例</span>
          </button>

          {selectedInstance && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-700">
              <span>{selectedInstance.acceleratorModel ?? 'CPU'}</span>
              {usage && usage.burnRatePerHour !== null && (
                <span>· {usage.burnRatePerHour.toFixed(2)} CU/hr</span>
              )}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setUseDriveCache(false)}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${
                !useDriveCache
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              NVMe 快速缓存
            </button>
            <button
              type="button"
              onClick={() => setUseDriveCache(true)}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${
                useDriveCache
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Google Drive 持久缓存
            </button>
          </div>

          {useDriveCache && (
            <button
              type="button"
              disabled={!selectedSession}
              onClick={() => setDriveModalOpen(true)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>
                {runtime?.driveMounted ? 'Drive 已挂载' : '挂载 Google Drive'}
              </span>
            </button>
          )}

          {isPreparing ? (
            <>
              <button
                type="button"
                disabled={!selectedSession || actionBusy !== null}
                onClick={() => void handleCancelPrepare()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                {actionBusy === 'cancel' && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>中止初始化</span>
              </button>
              <button
                type="button"
                disabled={!selectedSession || actionBusy !== null}
                onClick={() => void handlePrepare(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionBusy === 'prepare' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>强制重装</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!selectedSession || actionBusy !== null}
              onClick={() =>
                void handlePrepare(
                  runtime?.prepareState === 'error' ||
                    (comfyReady &&
                      Boolean(runtime?.preparedModelId) &&
                      runtime?.preparedModelId !== targetModelId),
                )
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {actionBusy === 'prepare' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {runtime?.prepareState === 'error'
                  ? '重新初始化'
                  : comfyReady &&
                      runtime?.preparedModelId &&
                      runtime.preparedModelId !== targetModelId
                    ? `切换部署 ${targetModelLabel}`
                    : '一键准备环境'}
              </span>
            </button>
          )}

          {runtime?.tunnel?.status === 'connected' ? (
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => void handleCloseTunnel()}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Power className="h-3.5 w-3.5 text-amber-600" />
              <span>断开隧道</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!selectedSession || actionBusy !== null}
              onClick={() => void handleConnectTunnel()}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <PlugZap className="h-3.5 w-3.5" />
              <span>直连已有 ComfyUI</span>
            </button>
          )}

          {comfyReady && runtime?.comfyUrl && (
            <a
              href={runtime.comfyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>原生 ComfyUI</span>
            </a>
          )}

          {selectedInstance && (
            <button
              type="button"
              onClick={() => openStopModal(selectedInstance)}
              title="用完及时销毁实例可节省算力积分"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>销毁实例</span>
            </button>
          )}
        </div>
      </div>

      {/* Status & progress row */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              comfyReady
                ? 'bg-emerald-500'
                : isPreparing
                  ? 'animate-pulse bg-sky-500'
                  : runtime?.prepareState === 'error'
                    ? 'bg-rose-500'
                    : 'bg-slate-300'
            }`}
          />
          <span className="truncate font-medium text-slate-700">
            {runtime?.stageText ?? '请先启动或选择一个 GPU 实例'}
          </span>
          {runtime?.tunnel?.localUrl && (
            <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 sm:inline">
              {runtime.tunnel.localUrl}
            </span>
          )}
        </div>

        {runtime && runtime.logTail.length > 0 && (
          <button
            type="button"
            aria-expanded={logsExpanded}
            onClick={() => setLogsExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{logsExpanded ? '收起部署日志' : '查看部署日志'}</span>
            <ChevronDown
              data-open={logsExpanded ? 'true' : 'false'}
              className="disclosure-chevron h-3.5 w-3.5"
            />
          </button>
        )}
      </div>

      {isPreparing && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-slate-900 transition-all duration-300"
            style={{ width: `${Math.max(8, runtime?.progressPercent ?? 10)}%` }}
          />
        </div>
      )}

      {logsExpanded && runtime && runtime.logTail.length > 0 && (
        <pre className="disclosure-panel mt-2.5 max-h-48 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
          {runtime.logTail.join('\n')}
        </pre>
      )}

      <DriveMountModal
        open={driveModalOpen}
        sessionName={selectedSession}
        onClose={() => setDriveModalOpen(false)}
        onMounted={() => void onRefreshRuntime(selectedSession ?? undefined)}
      />
    </section>
  );
}
