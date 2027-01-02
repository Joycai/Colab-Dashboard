import type { AuthStatusResult } from '@/lib/schemas/auth';
import type { CliStatusResult } from '@/lib/schemas/cli';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { InstancePreset } from '@/lib/schemas/preset';
import type { ComputeUsageResult } from '@/lib/schemas/usage';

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

export interface ConsoleDataContextValue {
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
}

export interface ConsoleUiContextValue {
  notice: ConsoleNotice | null;
  cliDrawerOpen: boolean;
  loginModalOpen: boolean;
  logoutModalOpen: boolean;
  launchModalOpen: boolean;
  launchPreset: InstancePreset | null;
  launchOverride: LaunchPresetOverride | null;
  deploymentGuideTarget: DeploymentGuideTarget | null;
  stopModalInstance: ColabInstance | null;
}

export interface ConsoleActionsContextValue {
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

export interface ConsoleContextValue
  extends ConsoleDataContextValue,
    ConsoleUiContextValue,
    ConsoleActionsContextValue {}
