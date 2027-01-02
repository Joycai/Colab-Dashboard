'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useConsoleActions,
  useConsoleData,
} from '@/components/console-provider';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { getHfGgufLlmGpuProfile } from '@/lib/deployments/hf-gguf-llm';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  type HfGgufLlmDeploymentConfig,
  hfGgufLlmDeploymentConfigSchema,
} from '@/lib/schemas/deployment';
import type { LlmRuntimeSnapshot } from '@/lib/schemas/llm';

export function useLlmGatewayRuntime(params: {
  requestedPresetId: string | null;
  requestedSession: string | null;
}) {
  const { requestedPresetId, requestedSession } = params;
  const { cliStatus, authStatus, usage, instances, presets } = useConsoleData();
  const { openLaunchModal, notify } = useConsoleActions();

  const llmPresets = useMemo(
    () => presets.filter((p) => p.deployment?.templateId === 'hf-gguf-llm'),
    [presets],
  );

  const gpuInstances = useMemo(
    () =>
      instances.filter(
        (inst) =>
          inst.sessionName !== '?' &&
          inst.acceleratorType === 'gpu' &&
          inst.status !== 'provisioning' &&
          inst.status !== 'failed',
      ),
    [instances],
  );

  const [selectedSession, setSelectedSession] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    'preset-hf-gguf-llm-deploy',
  );
  const [useDriveCache, setUseDriveCache] = useState<boolean>(true);
  const [config, setConfig] = useState<HfGgufLlmDeploymentConfig>(
    DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  );
  const [snapshot, setSnapshot] = useState<LlmRuntimeSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [togglingTunnel, setTogglingTunnel] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const hydratedPresetRef = useRef<string | null>(null);

  useEffect(() => {
    if (llmPresets.length === 0) return;
    const targetId = requestedPresetId || 'preset-hf-gguf-llm-deploy';
    if (hydratedPresetRef.current === targetId) return;
    const matched = llmPresets.find((p) => p.id === targetId) ?? llmPresets[0];
    if (matched?.deployment?.templateId === 'hf-gguf-llm') {
      setSelectedPresetId(matched.id);
      setConfig(matched.deployment);
      hydratedPresetRef.current = targetId;
    }
  }, [llmPresets, requestedPresetId]);

  useEffect(() => {
    if (
      requestedSession &&
      gpuInstances.some((i) => i.sessionName === requestedSession)
    ) {
      setSelectedSession(requestedSession);
      return;
    }
    if (
      selectedSession &&
      gpuInstances.some((i) => i.sessionName === selectedSession)
    ) {
      return;
    }
    const llmFirst =
      gpuInstances.find((i) => i.sessionName.startsWith('llm')) ??
      gpuInstances[0];
    setSelectedSession(llmFirst?.sessionName ?? '');
  }, [gpuInstances, requestedSession, selectedSession]);

  const activeInstance = useMemo(
    () => gpuInstances.find((i) => i.sessionName === selectedSession) ?? null,
    [gpuInstances, selectedSession],
  );

  const activeGpuProfile = useMemo(
    () => getHfGgufLlmGpuProfile(activeInstance?.acceleratorModel ?? 'A100'),
    [activeInstance],
  );

  const validation = useMemo(
    () => hfGgufLlmDeploymentConfigSchema.safeParse(config),
    [config],
  );

  const fetchSeqRef = useRef(0);
  const fetchSnapshot = useCallback(async (session: string) => {
    const seq = ++fetchSeqRef.current;
    if (!session) {
      setSnapshot(null);
      return;
    }
    setLoadingSnapshot(true);
    try {
      const data = await apiRequest<LlmRuntimeSnapshot>(
        `/api/llm/runtime?sessionName=${encodeURIComponent(session)}`,
      );
      if (seq !== fetchSeqRef.current) return;
      setSnapshot(data);
    } catch {
      // ignore transient errors
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoadingSnapshot(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedSession) {
      fetchSeqRef.current += 1;
      setSnapshot(null);
      setLoadingSnapshot(false);
      return;
    }
    void fetchSnapshot(selectedSession);
  }, [selectedSession, fetchSnapshot]);

  useEffect(() => {
    if (!selectedSession || snapshot?.prepareState !== 'preparing') {
      return;
    }
    const timer = setInterval(() => {
      if (document.hidden) return;
      void fetchSnapshot(selectedSession);
    }, 2_000);
    return () => clearInterval(timer);
  }, [selectedSession, snapshot?.prepareState, fetchSnapshot]);

  useEffect(() => {
    if (snapshot?.prepareState === 'error' && snapshot.logTail.length > 0) {
      setShowLogs(true);
    }
  }, [snapshot?.prepareState, snapshot?.logTail.length]);

  const canInteract =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      setSelectedPresetId(presetId);
      const matched = llmPresets.find((p) => p.id === presetId);
      if (matched?.deployment?.templateId === 'hf-gguf-llm') {
        setConfig(matched.deployment);
        notify({
          type: 'success',
          message: `已载入模板「${matched.name}」参数`,
        });
      }
    },
    [llmPresets, notify],
  );

  const handlePrepare = useCallback(
    async (options?: { force?: boolean }) => {
      if (!selectedSession || preparing) return;
      if (!validation.success) {
        notify({
          type: 'error',
          message: validation.error.issues[0]?.message ?? '部署参数格式无效',
        });
        return;
      }

      setPreparing(true);
      setShowLogs(true);
      try {
        const next = await apiRequest<LlmRuntimeSnapshot>(
          '/api/llm/runtime/prepare',
          {
            method: 'POST',
            body: JSON.stringify({
              sessionName: selectedSession,
              gpuModel: activeInstance?.acceleratorModel ?? null,
              useDriveCache,
              force: Boolean(options?.force),
              config: validation.data,
            }),
          },
        );
        setSnapshot(next);
        notify({
          type: 'success',
          message: options?.force
            ? '已终止旧任务并重新下发 Hugging Face GGUF 部署流程'
            : '已下发 Hugging Face GGUF 部署与 llama-server 启动任务',
        });
      } catch (err) {
        notify({
          type: 'error',
          message:
            err instanceof ApiClientError ? err.message : '启动 LLM 部署失败',
        });
      } finally {
        setPreparing(false);
      }
    },
    [
      activeInstance?.acceleratorModel,
      notify,
      preparing,
      selectedSession,
      useDriveCache,
      validation,
    ],
  );

  const handleCancelPrepare = useCallback(async () => {
    if (!selectedSession || cancelling) return;
    setCancelling(true);
    try {
      const next = await apiRequest<LlmRuntimeSnapshot>(
        '/api/llm/runtime/prepare',
        {
          method: 'DELETE',
          body: JSON.stringify({ sessionName: selectedSession }),
        },
      );
      setSnapshot(next);
      notify({
        type: 'success',
        message: '已中止当前 LLM 部署，可重新初始化或切换其他服务。',
      });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '中止部署失败',
      });
    } finally {
      setCancelling(false);
    }
  }, [cancelling, notify, selectedSession]);

  const handleTunnelAction = useCallback(
    async (action: 'connect' | 'disconnect') => {
      if (!selectedSession || togglingTunnel) return;
      setTogglingTunnel(true);
      try {
        const next = await apiRequest<LlmRuntimeSnapshot>('/api/llm/tunnel', {
          method: 'POST',
          body: JSON.stringify({
            sessionName: selectedSession,
            action,
            remotePort: validation.success ? validation.data.remotePort : 18080,
            localPort: validation.success ? validation.data.localPort : 8080,
          }),
        });
        setSnapshot(next);
        notify({
          type: 'success',
          message:
            action === 'connect'
              ? next.serverReady
                ? `OpenAI API 隧道已就绪：${next.baseUrl}`
                : `SSH 隧道已连通 (${next.baseUrl})，等待远端 llama-server /health`
              : '已断开本机 OpenAI API 隧道',
        });
      } catch (err) {
        notify({
          type: 'error',
          message:
            err instanceof ApiClientError ? err.message : '操作本机隧道失败',
        });
      } finally {
        setTogglingTunnel(false);
      }
    },
    [notify, selectedSession, togglingTunnel, validation],
  );

  const launchDefaultPreset =
    llmPresets.find((p) => p.id === selectedPresetId) ?? llmPresets[0] ?? null;

  return {
    usage,
    llmPresets,
    gpuInstances,
    selectedSession,
    setSelectedSession,
    selectedPresetId,
    useDriveCache,
    setUseDriveCache,
    config,
    setConfig,
    snapshot,
    loadingSnapshot,
    preparing,
    cancelling,
    togglingTunnel,
    showLogs,
    setShowLogs,
    activeInstance,
    activeGpuProfile,
    validation,
    canInteract,
    launchDefaultPreset,
    openLaunchModal,
    fetchSnapshot,
    handleApplyPreset,
    handlePrepare,
    handleCancelPrepare,
    handleTunnelAction,
  };
}
