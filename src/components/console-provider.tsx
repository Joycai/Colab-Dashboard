'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { formatHardwareLabel } from '@/lib/instance-format';
import type { AuthStatusResult } from '@/lib/schemas/auth';
import type { CliStatusResult } from '@/lib/schemas/cli';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { InstancePreset } from '@/lib/schemas/preset';
import type { BillingResponse, ComputeUsageResult } from '@/lib/schemas/usage';

export interface ConsoleNotice {
  type: 'success' | 'error';
  message: string;
}

export interface LaunchPresetOverride {
  gpuModel?: string;
  highMem?: boolean;
}

export interface DeploymentGuideTarget {
  preset: InstancePreset;
  sessionName?: string;
  gpuModel?: string;
  highMem?: boolean;
}

interface ConsoleContextValue {
  cliStatus: CliStatusResult | null;
  authStatus: AuthStatusResult | null;
  usage: ComputeUsageResult | null;
  usageError: { code: string; message: string } | null;
  instances: ColabInstance[];
  instancesError: { code: string; message: string } | null;
  presets: InstancePreset[];
  isRefreshing: boolean;
  usageLoading: boolean;
  instancesLoading: boolean;
  presetsLoading: boolean;
  billingLoading: boolean;
  billingUrl: string | null;
  notice: ConsoleNotice | null;
  cliDrawerOpen: boolean;
  loginModalOpen: boolean;
  logoutModalOpen: boolean;
  launchModalOpen: boolean;
  launchPreset: InstancePreset | null;
  launchOverride: LaunchPresetOverride | null;
  deploymentGuideTarget: DeploymentGuideTarget | null;
  stopModalInstance: ColabInstance | null;
  refreshAll: () => Promise<void>;
  refreshUsage: () => Promise<void>;
  refreshInstances: (options?: { silent?: boolean }) => Promise<void>;
  refreshPresets: () => Promise<void>;
  afterInstanceMutation: () => Promise<void>;
  registerAsyncCreation: (
    instance: ColabInstance,
    guideTarget?: DeploymentGuideTarget | null,
  ) => void;
  cancelInstanceCreation: (sessionName: string) => Promise<void>;
  retryInstanceCreation: (
    failedInstance: ColabInstance,
    options?: { disableHighMem?: boolean },
  ) => Promise<void>;
  openBilling: () => Promise<void>;
  notify: (notice: ConsoleNotice) => void;
  clearNotice: () => void;
  openCliDrawer: () => void;
  closeCliDrawer: () => void;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  openLogoutModal: () => void;
  closeLogoutModal: () => void;
  openLaunchModal: (
    preset?: InstancePreset | null,
    override?: LaunchPresetOverride | null,
  ) => void;
  closeLaunchModal: () => void;
  openDeploymentGuide: (target: DeploymentGuideTarget) => void;
  closeDeploymentGuide: () => void;
  openStopModal: (instance: ColabInstance) => void;
  closeStopModal: () => void;
  handleCliStatusUpdated: (next: CliStatusResult) => Promise<void>;
}

const ConsoleContext = createContext<ConsoleContextValue | null>(null);

export function ConsoleProvider({ children }: { children: React.ReactNode }) {
  const [cliStatus, setCliStatus] = useState<CliStatusResult | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResult | null>(null);
  const [usage, setUsage] = useState<ComputeUsageResult | null>(null);
  const [usageError, setUsageError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [instances, setInstances] = useState<ColabInstance[]>([]);
  const [instancesError, setInstancesError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [presets, setPresets] = useState<InstancePreset[]>([]);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [usageLoading, setUsageLoading] = useState(false);
  const [instancesLoading, setInstancesLoading] = useState(false);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingUrl, setBillingUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<ConsoleNotice | null>(null);

  const [cliDrawerOpen, setCliDrawerOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [launchPreset, setLaunchPreset] = useState<InstancePreset | null>(null);
  const [launchOverride, setLaunchOverride] =
    useState<LaunchPresetOverride | null>(null);
  const [deploymentGuideTarget, setDeploymentGuideTarget] =
    useState<DeploymentGuideTarget | null>(null);
  const [stopModalInstance, setStopModalInstance] =
    useState<ColabInstance | null>(null);

  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevProvisioningRef = useRef<Set<string>>(new Set());
  const pendingGuidesRef = useRef<Map<string, DeploymentGuideTarget>>(new Map());

  const clearNotice = useCallback(() => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  }, []);

  const notify = useCallback((next: ConsoleNotice) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(next);
    if (next.type === 'success') {
      noticeTimerRef.current = setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, 4500);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const refreshUsage = useCallback(async () => {
    setUsageLoading(true);
    setUsageError(null);
    try {
      const nextUsage = await apiRequest<ComputeUsageResult>('/api/usage');
      setUsage(nextUsage);
    } catch (err) {
      setUsage(null);
      if (err instanceof ApiClientError) {
        setUsageError({ code: err.code, message: err.message });
      } else {
        setUsageError({
          code: 'INTERNAL_ERROR',
          message: '查询算力积分失败',
        });
      }
    } finally {
      setUsageLoading(false);
    }
  }, []);

  const openDeploymentGuide = useCallback((target: DeploymentGuideTarget) => {
    setDeploymentGuideTarget(target);
  }, []);

  const instancesSeqRef = useRef(0);
  const refreshInstances = useCallback(
    async (options?: { silent?: boolean }) => {
      const seq = ++instancesSeqRef.current;
      if (!options?.silent) {
        setInstancesLoading(true);
      }
      setInstancesError(null);
      try {
        const list = await apiRequest<ColabInstance[]>('/api/instances');
        if (seq !== instancesSeqRef.current) return;
        const prevProvisioning = prevProvisioningRef.current;

        const newlyReady: ColabInstance[] = [];
        const newlyFailed: ColabInstance[] = [];

        for (const name of prevProvisioning) {
          const found = list.find((item) => item.sessionName === name);
          if (!found) continue;
          if (found.status === 'failed') {
            newlyFailed.push(found);
          } else if (found.status !== 'provisioning') {
            newlyReady.push(found);
          }
        }

        prevProvisioningRef.current = new Set(
          list
            .filter((item) => item.status === 'provisioning')
            .map((item) => item.sessionName),
        );

        setInstances(list);

        if (newlyReady.length > 0) {
          void refreshUsage();
          for (const ready of newlyReady) {
            const hwLabel = formatHardwareLabel(ready);
            notify({
              type: 'success',
              message: `实例 '${ready.sessionName}' 已就绪（${hwLabel}${ready.highMem ? ' · High-RAM' : ''}）。`,
            });
            const guide = pendingGuidesRef.current.get(ready.sessionName);
            if (guide) {
              pendingGuidesRef.current.delete(ready.sessionName);
              openDeploymentGuide({
                ...guide,
                sessionName: ready.sessionName,
                gpuModel: ready.acceleratorModel ?? guide.gpuModel,
                highMem: ready.highMem,
              });
            }
          }
        }

        for (const failed of newlyFailed) {
          pendingGuidesRef.current.delete(failed.sessionName);
          notify({
            type: 'error',
            message: `实例 '${failed.sessionName}' 创建失败：${failed.creationError ?? '请检查 Colab 配额或重试'}`,
          });
        }
      } catch (err) {
        if (seq !== instancesSeqRef.current) return;
        if (!options?.silent) {
          setInstances([]);
          if (err instanceof ApiClientError) {
            setInstancesError({ code: err.code, message: err.message });
          } else {
            setInstancesError({
              code: 'INTERNAL_ERROR',
              message: '获取运行实例列表失败',
            });
          }
        }
      } finally {
        if (seq === instancesSeqRef.current && !options?.silent) {
          setInstancesLoading(false);
        }
      }
    },
    [notify, openDeploymentGuide, refreshUsage],
  );

  const registerAsyncCreation = useCallback(
    (
      instance: ColabInstance,
      guideTarget?: DeploymentGuideTarget | null,
    ) => {
      prevProvisioningRef.current.add(instance.sessionName);
      if (guideTarget) {
        pendingGuidesRef.current.set(instance.sessionName, {
          ...guideTarget,
          sessionName: instance.sessionName,
        });
      }
      setInstances((prev) => [
        instance,
        ...prev.filter((item) => item.sessionName !== instance.sessionName),
      ]);
    },
    [],
  );

  const cancelInstanceCreation = useCallback(
    async (sessionName: string) => {
      const res = await apiRequest<{
        target: string;
        cancelled: boolean;
        dismissed: boolean;
      }>(`/api/instances/${encodeURIComponent(sessionName)}/cancel`, {
        method: 'POST',
      });
      prevProvisioningRef.current.delete(sessionName);
      pendingGuidesRef.current.delete(sessionName);
      setInstances((prev) =>
        prev.filter((item) => item.sessionName !== sessionName),
      );
      await refreshInstances({ silent: true });
      notify({
        type: 'success',
        message: res.dismissed
          ? `已移除失败记录 '${sessionName}'。`
          : `已取消实例 '${sessionName}' 的创建任务。`,
      });
    },
    [notify, refreshInstances],
  );

  const retryInstanceCreation = useCallback(
    async (
      failedInstance: ColabInstance,
      options?: { disableHighMem?: boolean },
    ) => {
      const nextHighMem = options?.disableHighMem
        ? false
        : failedInstance.highMem;
      const matchedPreset = failedInstance.presetId
        ? presets.find((p) => p.id === failedInstance.presetId) ?? null
        : null;

      const payload = matchedPreset
        ? {
            presetId: matchedPreset.id,
            sessionName: failedInstance.sessionName,
            ...(failedInstance.acceleratorType === 'gpu' &&
            failedInstance.acceleratorModel
              ? { acceleratorModel: failedInstance.acceleratorModel }
              : {}),
            highMem: nextHighMem,
            async: true,
          }
        : {
            sessionName: failedInstance.sessionName,
            acceleratorType: failedInstance.acceleratorType,
            acceleratorModel:
              failedInstance.acceleratorType === 'cpu'
                ? null
                : failedInstance.acceleratorModel,
            highMem: nextHighMem,
            async: true,
          };

      const created = await apiRequest<ColabInstance>('/api/instances', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const guideTarget =
        matchedPreset?.deployment
          ? {
              preset: matchedPreset,
              sessionName: created.sessionName,
              gpuModel:
                created.acceleratorModel ??
                failedInstance.acceleratorModel ??
                undefined,
              highMem: created.highMem,
            }
          : null;

      registerAsyncCreation(created, guideTarget);
      notify({
        type: 'success',
        message: `已重新提交实例 '${created.sessionName}' 的后台创建任务${options?.disableHighMem ? '（已关闭 High-RAM）' : ''}。`,
      });
    },
    [notify, presets, registerAsyncCreation],
  );

  const refreshPresets = useCallback(async () => {
    setPresetsLoading(true);
    try {
      const list = await apiRequest<InstancePreset[]>('/api/presets');
      setPresets(list);
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof Error ? err.message : '加载硬件配置模板失败',
      });
    } finally {
      setPresetsLoading(false);
    }
  }, [notify]);

  const afterInstanceMutation = useCallback(async () => {
    await Promise.all([refreshInstances(), refreshUsage()]);
  }, [refreshInstances, refreshUsage]);

  const refreshAll = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [nextCli, nextAuth] = await Promise.all([
        apiRequest<CliStatusResult>('/api/cli/status'),
        apiRequest<AuthStatusResult>('/api/auth/status'),
        refreshPresets(),
      ]);
      setCliStatus(nextCli);
      setAuthStatus(nextAuth);

      if (nextCli.status === 'ready' && nextAuth.status === 'authenticated') {
        await Promise.all([refreshUsage(), refreshInstances()]);
      } else {
        setUsage(null);
        setUsageError(null);
        setInstances([]);
        setInstancesError(null);
      }
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof Error ? err.message : '刷新控制台状态失败',
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [notify, refreshInstances, refreshPresets, refreshUsage]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const hasProvisioningInstances = instances.some(
    (item) => item.status === 'provisioning',
  );

  useEffect(() => {
    if (
      !hasProvisioningInstances ||
      cliStatus?.status !== 'ready' ||
      authStatus?.status !== 'authenticated'
    ) {
      return;
    }
    const timer = setInterval(() => {
      void refreshInstances({ silent: true });
    }, 2_500);
    return () => clearInterval(timer);
  }, [
    authStatus?.status,
    cliStatus?.status,
    hasProvisioningInstances,
    refreshInstances,
  ]);

  const openBilling = useCallback(async () => {
    setBillingLoading(true);
    try {
      const res = await apiRequest<BillingResponse>('/api/billing', {
        method: 'POST',
      });
      setBillingUrl(res.url);
      notify({ type: 'success', message: res.message });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError
            ? err.message
            : '打开 Colab 订阅充值页面失败',
      });
    } finally {
      setBillingLoading(false);
    }
  }, [notify]);

  const handleCliStatusUpdated = useCallback(
    async (next: CliStatusResult) => {
      setCliStatus(next);
      await refreshAll();
    },
    [refreshAll],
  );

  const openLaunchModal = useCallback(
    (
      preset: InstancePreset | null = null,
      override: LaunchPresetOverride | null = null,
    ) => {
      setLaunchPreset(preset);
      setLaunchOverride(override);
      setLaunchModalOpen(true);
    },
    [],
  );

  const closeLaunchModal = useCallback(() => {
    setLaunchModalOpen(false);
    setLaunchPreset(null);
    setLaunchOverride(null);
  }, []);

  const closeDeploymentGuide = useCallback(() => {
    setDeploymentGuideTarget(null);
  }, []);

  const openStopModal = useCallback((instance: ColabInstance) => {
    setStopModalInstance(instance);
  }, []);

  const closeStopModal = useCallback(() => {
    setStopModalInstance(null);
  }, []);

  const openCliDrawer = useCallback(() => setCliDrawerOpen(true), []);
  const closeCliDrawer = useCallback(() => setCliDrawerOpen(false), []);
  const openLoginModal = useCallback(() => setLoginModalOpen(true), []);
  const closeLoginModal = useCallback(() => setLoginModalOpen(false), []);
  const openLogoutModal = useCallback(() => setLogoutModalOpen(true), []);
  const closeLogoutModal = useCallback(() => setLogoutModalOpen(false), []);

  const value = useMemo<ConsoleContextValue>(
    () => ({
      cliStatus,
      authStatus,
      usage,
      usageError,
      instances,
      instancesError,
      presets,
      isRefreshing,
      usageLoading,
      instancesLoading,
      presetsLoading,
      billingLoading,
      billingUrl,
      notice,
      cliDrawerOpen,
      loginModalOpen,
      logoutModalOpen,
      launchModalOpen,
      launchPreset,
      launchOverride,
      deploymentGuideTarget,
      stopModalInstance,
      refreshAll,
      refreshUsage,
      refreshInstances,
      refreshPresets,
      afterInstanceMutation,
      registerAsyncCreation,
      cancelInstanceCreation,
      retryInstanceCreation,
      openBilling,
      notify,
      clearNotice,
      openCliDrawer,
      closeCliDrawer,
      openLoginModal,
      closeLoginModal,
      openLogoutModal,
      closeLogoutModal,
      openLaunchModal,
      closeLaunchModal,
      openDeploymentGuide,
      closeDeploymentGuide,
      openStopModal,
      closeStopModal,
      handleCliStatusUpdated,
    }),
    [
      cliStatus,
      authStatus,
      usage,
      usageError,
      instances,
      instancesError,
      presets,
      isRefreshing,
      usageLoading,
      instancesLoading,
      presetsLoading,
      billingLoading,
      billingUrl,
      notice,
      cliDrawerOpen,
      loginModalOpen,
      logoutModalOpen,
      launchModalOpen,
      launchPreset,
      launchOverride,
      deploymentGuideTarget,
      stopModalInstance,
      refreshAll,
      refreshUsage,
      refreshInstances,
      refreshPresets,
      afterInstanceMutation,
      registerAsyncCreation,
      cancelInstanceCreation,
      retryInstanceCreation,
      openBilling,
      notify,
      clearNotice,
      openCliDrawer,
      closeCliDrawer,
      openLoginModal,
      closeLoginModal,
      openLogoutModal,
      closeLogoutModal,
      openLaunchModal,
      closeLaunchModal,
      openDeploymentGuide,
      closeDeploymentGuide,
      openStopModal,
      closeStopModal,
      handleCliStatusUpdated,
    ],
  );

  return (
    <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>
  );
}

export function useConsole(): ConsoleContextValue {
  const ctx = useContext(ConsoleContext);
  if (!ctx) {
    throw new Error('useConsole must be used inside ConsoleProvider');
  }
  return ctx;
}
