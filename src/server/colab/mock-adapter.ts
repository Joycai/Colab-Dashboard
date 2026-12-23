import 'server-only';
import { randomUUID } from 'node:crypto';
import type {
  AuthGcpResponse,
  AuthLoginResponse,
  AuthStatusResult,
} from '@/lib/schemas/auth';
import type { CliStatusResult } from '@/lib/schemas/cli';
import type {
  AdoptInstanceInput,
  ColabInstance,
  CreateInstanceInput,
} from '@/lib/schemas/instance';
import type { BillingResponse, ComputeUsageResult } from '@/lib/schemas/usage';
import { readSettings } from '@/server/config/settings-store';
import { resetCreationManagerState } from './creation-manager';
import { ColabAdapterError } from './errors';
import type { ColabCliAdapter } from './real-adapter';

interface MockStoreState {
  authStatus: AuthStatusResult['status'];
  accountHint: string | null;
  pendingLoginId: string | null;
  remainingUnits: number;
  burnRatePerHour: number;
  instances: ColabInstance[];
}

const globalForMock = globalThis as typeof globalThis & {
  __colabDashboardMockState?: MockStoreState;
};

function createInitialMockState(): MockStoreState {
  return {
    authStatus: 'authenticated',
    accountHint: 'demo.dev@example.com',
    pendingLoginId: null,
    remainingUnits: 142.5,
    burnRatePerHour: 1.96,
    instances: [
      {
        sessionName: 'dev-t4',
        endpoint: 'm-s-mock-t4-01',
        status: 'idle',
        acceleratorType: 'gpu',
        acceleratorModel: 'T4',
        highMem: false,
        machineShape: 'Standard',
        variant: 'GPU',
        rawDetails: '[dev-t4] m-s-mock-t4-01 | Hardware: T4 | Shape: Standard | Variant: GPU | Status: IDLE',
      },
    ],
  };
}

function getMockState(): MockStoreState {
  if (!globalForMock.__colabDashboardMockState) {
    globalForMock.__colabDashboardMockState = createInitialMockState();
  }
  return globalForMock.__colabDashboardMockState;
}

export function resetMockAdapterState(
  overrides: Partial<MockStoreState> = {},
): void {
  resetCreationManagerState();
  globalForMock.__colabDashboardMockState = {
    ...createInitialMockState(),
    ...overrides,
  };
}

export class MockColabCliAdapter implements ColabCliAdapter {
  async getCliStatus(): Promise<CliStatusResult> {
    const settings = await readSettings();
    return {
      installed: true,
      status: 'ready',
      mode: 'mock',
      binaryPath: '/mock/bin/colab',
      source: 'mock',
      customCliPath: settings.customCliPath,
      version: '0.8.1-mock',
      supportedCommands: [
        'auth',
        'download',
        'drivemount',
        'exec',
        'help',
        'install',
        'log',
        'logout',
        'ls',
        'new',
        'pay',
        'sessions',
        'status',
        'stop',
        'upload',
        'url',
        'usage',
        'version',
      ],
      checkedAt: new Date().toISOString(),
      installCommands: {
        uv: 'uv tool install google-colab-cli',
        pip: 'pip install google-colab-cli',
        upgrade: 'colab update --install',
      },
    };
  }

  async getAuthStatus(): Promise<AuthStatusResult> {
    const state = getMockState();
    const checkedAt = new Date().toISOString();

    if (state.authStatus === 'authenticated') {
      return {
        status: 'authenticated',
        accountHint: state.accountHint,
        authProvider: 'oauth2',
        expiresIn: '58m',
        checkedAt,
        message: `Mock 模式已登录：${state.accountHint ?? 'demo'}`,
      };
    }

    return {
      status: state.authStatus,
      accountHint: null,
      authProvider: null,
      expiresIn: null,
      checkedAt,
      message:
        state.authStatus === 'expired'
          ? 'Mock 凭据已过期，请重新登录。'
          : 'Mock 模式当前未登录。',
    };
  }

  async startLogin(): Promise<AuthLoginResponse> {
    const state = getMockState();
    if (state.authStatus === 'authenticated') {
      return {
        state: 'already_authenticated',
        cliCommand: 'colab usage',
        message: 'Mock 模式当前已处于登录状态。',
      };
    }

    const loginId = randomUUID();
    state.pendingLoginId = loginId;
    return {
      state: 'awaiting_code',
      loginId,
      authUrl:
        'https://accounts.google.com/o/oauth2/auth?client_id=mock-client&redirect_uri=https%3A%2F%2Fsdk.cloud.google.com%2Fapplicationdefaultauthcode.html',
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      cliCommand: 'colab usage',
      message: 'Mock 登录已启动，可输入任意非空模拟授权码完成登录。',
    };
  }

  async submitLoginCode(
    loginId: string,
    code: string,
  ): Promise<AuthLoginResponse> {
    const state = getMockState();
    if (!state.pendingLoginId || state.pendingLoginId !== loginId) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        'Mock 登录会话不存在或已过期，请重新发起登录。',
      );
    }
    if (!code.trim() || code.trim().toLowerCase() === 'invalid') {
      throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 授权码校验失败');
    }

    state.pendingLoginId = null;
    state.authStatus = 'authenticated';
    state.accountHint = 'demo.dev@example.com';

    return {
      state: 'completed',
      cliCommand: 'colab usage',
      message: 'Mock OAuth 登录已完成。',
    };
  }

  async cancelLogin(loginId?: string): Promise<AuthLoginResponse> {
    const state = getMockState();
    if (!loginId || state.pendingLoginId === loginId) {
      state.pendingLoginId = null;
    }
    return {
      state: 'cancelled',
      cliCommand: 'colab usage',
      message: '已取消 Mock 登录流程。',
    };
  }

  async logout(): Promise<{ message: string }> {
    const state = getMockState();
    state.pendingLoginId = null;
    state.authStatus = 'unauthenticated';
    state.accountHint = null;
    return {
      message: 'Mock 模式已退出登录（运行中的模拟实例保持不变）。',
    };
  }

  async authSessionGcp(sessionName?: string): Promise<AuthGcpResponse> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError(
        'UNAUTHENTICATED',
        '请先登录再执行会话级 GCP 授权。',
      );
    }
    if (
      sessionName &&
      !state.instances.some((inst) => inst.sessionName === sessionName)
    ) {
      throw new ColabAdapterError(
        'SESSION_NOT_FOUND',
        `未找到名为 '${sessionName}' 的运行中实例。`,
      );
    }

    const command = sessionName ? `colab auth -s ${sessionName}` : 'colab auth';
    return {
      started: true,
      interactiveRequired: false,
      command,
      message: `Mock 模式已模拟完成 ${command} 授权检查。`,
    };
  }

  async getUsage(): Promise<ComputeUsageResult> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError(
        'UNAUTHENTICATED',
        'Mock 模式当前未登录，请先完成登录后查看算力积分。',
      );
    }

    const balance = state.remainingUnits.toFixed(2);
    const rate = state.burnRatePerHour.toFixed(2);
    const count = state.instances.length;

    return {
      remainingUnits: state.remainingUnits,
      burnRatePerHour: state.burnRatePerHour,
      activeAssignments: count,
      planLabel: 'Colab Pro (Mock)',
      parseStatus: 'ok',
      rawSummary: `Current balance: ${balance} compute units\nUsage rate: ${rate}/hr\nActive assignments: ${count}`,
      checkedAt: new Date().toISOString(),
    };
  }

  async openBilling(): Promise<BillingResponse> {
    return {
      url: 'https://colab.research.google.com/signup',
      openedInBrowser: false,
      message: 'Mock 模式不拉起系统浏览器，请通过下方链接查看 Colab 订阅与配额页。',
    };
  }

  async listInstances(): Promise<ColabInstance[]> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 模式当前未登录。');
    }
    return [...state.instances];
  }

  async getInstanceStatus(sessionName?: string): Promise<ColabInstance | null> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 模式当前未登录。');
    }
    if (!sessionName) {
      return state.instances[0] ?? null;
    }
    return (
      state.instances.find(
        (i) => i.sessionName === sessionName || i.endpoint === sessionName,
      ) ?? null
    );
  }

  async getInstanceUrl(sessionName: string): Promise<string | null> {
    const found = await this.getInstanceStatus(sessionName);
    if (!found) return null;
    return `https://colab.research.google.com/notebooks/empty.ipynb?mockSession=${encodeURIComponent(found.sessionName)}`;
  }

  async createInstance(input: CreateInstanceInput): Promise<ColabInstance> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 模式当前未登录。');
    }

    const sessionName = input.sessionName ?? `mock-${randomUUID().slice(0, 6)}`;
    const isSingleShape =
      input.acceleratorModel === 'L4' ||
      input.acceleratorModel === 'V5E1' ||
      input.acceleratorModel === 'V6E1';
    const highMem = isSingleShape ? false : input.highMem;

    const instance: ColabInstance = {
      sessionName,
      endpoint: `m-s-mock-${randomUUID().slice(0, 6)}`,
      status: 'idle',
      acceleratorType: input.acceleratorType,
      acceleratorModel: input.acceleratorModel ?? null,
      highMem,
      machineShape: highMem ? 'High-RAM' : 'Standard',
      variant:
        input.acceleratorType === 'cpu'
          ? 'DEFAULT'
          : input.acceleratorType.toUpperCase(),
    };

    state.instances.push(instance);
    return instance;
  }

  async adoptInstance(input: AdoptInstanceInput): Promise<ColabInstance> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 模式当前未登录。');
    }

    const target = state.instances.find((i) => i.endpoint === input.endpoint);
    if (!target) {
      throw new ColabAdapterError(
        'SESSION_NOT_FOUND',
        `未在 Colab 服务端找到端点 '${input.endpoint}'，请先在 Colab 网页端连接运行时后刷新列表。`,
      );
    }

    const nameConflict = state.instances.some(
      (i) =>
        i.sessionName === input.sessionName && i.endpoint !== input.endpoint,
    );
    if (nameConflict) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        `会话名称 '${input.sessionName}' 已被其他运行中实例占用，请更换名称。`,
      );
    }

    target.sessionName = input.sessionName;
    if (target.rawDetails) {
      target.rawDetails = target.rawDetails.replace(
        /^\[[^\]]+\]/,
        `[${input.sessionName}]`,
      );
    }
    return { ...target };
  }

  async stopInstance(sessionName?: string): Promise<void> {
    const state = getMockState();
    if (state.authStatus !== 'authenticated') {
      throw new ColabAdapterError('UNAUTHENTICATED', 'Mock 模式当前未登录。');
    }

    if (!sessionName) {
      if (state.instances.length === 0) {
        throw new ColabAdapterError('SESSION_NOT_FOUND', '没有可停止的运行中实例。');
      }
      state.instances.shift();
      return;
    }

    const idx = state.instances.findIndex(
      (i) => i.sessionName === sessionName || i.endpoint === sessionName,
    );
    if (idx === -1) {
      throw new ColabAdapterError(
        'SESSION_NOT_FOUND',
        `未找到会话 '${sessionName}'。`,
      );
    }
    state.instances.splice(idx, 1);
  }
}
