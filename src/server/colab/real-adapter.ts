import 'server-only';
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
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';
import { ColabAdapterError } from './errors';
import { buildColabNewArgs } from './creation-manager';
import { runColabCommand } from './exec';
import { locateColabBinary } from './locator';
import {
  cancelLoginSession,
  startLoginSession,
  submitLoginCode,
} from './login-manager';
import {
  isExpiredAuthOutput,
  isUnauthenticatedOutput,
  parseHelpCommands,
  parseSessionLines,
  parseSessionLinesWithDiagnostics,
  parseUsageOutput,
  parseVersionOutput,
  parseWhoamiOutput,
} from './parsers';
import { redactSensitiveText } from './redactor';
import {
  registerAdoptedSessionEntry,
  removeSessionEntry,
} from './session-store';

export interface ColabCliAdapter {
  getCliStatus(): Promise<CliStatusResult>;
  getAuthStatus(): Promise<AuthStatusResult>;
  startLogin(): Promise<AuthLoginResponse>;
  submitLoginCode(loginId: string, code: string): Promise<AuthLoginResponse>;
  cancelLogin(loginId?: string): Promise<AuthLoginResponse>;
  logout(): Promise<{ message: string }>;
  authSessionGcp(sessionName?: string): Promise<AuthGcpResponse>;
  getUsage(): Promise<ComputeUsageResult>;
  openBilling(): Promise<BillingResponse>;
  listInstances(): Promise<ColabInstance[]>;
  getInstanceStatus(sessionName?: string): Promise<ColabInstance | null>;
  getInstanceUrl(sessionName: string): Promise<string | null>;
  createInstance(input: CreateInstanceInput): Promise<ColabInstance>;
  adoptInstance(input: AdoptInstanceInput): Promise<ColabInstance>;
  stopInstance(sessionName?: string): Promise<void>;
}

const INSTALL_COMMANDS = {
  uv: 'uv tool install google-colab-cli',
  pip: 'pip install google-colab-cli',
  upgrade: 'colab update --install',
};

const BILLING_SIGNUP_URL = 'https://colab.research.google.com/signup';

export async function resolveReadyColabBinary(): Promise<{
  binaryPath: string;
  source: 'custom' | 'env' | 'path' | 'fallback';
  customCliPath: string | null;
}> {
  const envCfg = getServerEnv();
  const settings = await readSettings();
  const located = await locateColabBinary({
    customCliPath: settings.customCliPath,
    envCliPath: envCfg.colabCliPath,
  });

  if (!located.found || !located.binaryPath || !located.source) {
    throw new ColabAdapterError(
      'CLI_NOT_FOUND',
      located.error ?? '未找到可用的 colab CLI 可执行文件',
    );
  }

  return {
    binaryPath: located.binaryPath,
    source: located.source,
    customCliPath: settings.customCliPath,
  };
}

export class RealColabCliAdapter implements ColabCliAdapter {
  private async resolveReadyBinary() {
    return resolveReadyColabBinary();
  }

  async getCliStatus(): Promise<CliStatusResult> {
    const checkedAt = new Date().toISOString();
    const envCfg = getServerEnv();
    const settings = await readSettings();
    const located = await locateColabBinary({
      customCliPath: settings.customCliPath,
      envCliPath: envCfg.colabCliPath,
    });

    if (!located.found || !located.binaryPath) {
      return {
        installed: false,
        status: located.source === 'custom' || located.source === 'env' ? 'error' : 'missing',
        mode: 'real',
        binaryPath: null,
        source: located.source,
        customCliPath: settings.customCliPath,
        version: null,
        supportedCommands: [],
        checkedAt,
        error: located.error,
        installCommands: INSTALL_COMMANDS,
      };
    }

    try {
      const [verRes, helpRes] = await Promise.all([
        runColabCommand(located.binaryPath, ['version'], { timeoutMs: 10_000 }),
        runColabCommand(located.binaryPath, ['--help'], { timeoutMs: 10_000 }),
      ]);

      const version = parseVersionOutput(verRes.stdout);
      const supportedCommands = parseHelpCommands(helpRes.stdout);

      if (verRes.exitCode !== 0 && !version) {
        return {
          installed: true,
          status: 'error',
          mode: 'real',
          binaryPath: located.binaryPath,
          source: located.source,
          customCliPath: settings.customCliPath,
          version: null,
          supportedCommands,
          checkedAt,
          error: redactSensitiveText(
            verRes.stderr || verRes.stdout || 'colab version 执行失败',
          ),
          installCommands: INSTALL_COMMANDS,
        };
      }

      return {
        installed: true,
        status: 'ready',
        mode: 'real',
        binaryPath: located.binaryPath,
        source: located.source,
        customCliPath: settings.customCliPath,
        version,
        supportedCommands,
        checkedAt,
        installCommands: INSTALL_COMMANDS,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : '探测 colab CLI 状态失败';
      return {
        installed: false,
        status: 'error',
        mode: 'real',
        binaryPath: located.binaryPath,
        source: located.source,
        customCliPath: settings.customCliPath,
        version: null,
        supportedCommands: [],
        checkedAt,
        error: redactSensitiveText(message),
        installCommands: INSTALL_COMMANDS,
      };
    }
  }

  async getAuthStatus(): Promise<AuthStatusResult> {
    const checkedAt = new Date().toISOString();
    const envCfg = getServerEnv();
    const settings = await readSettings();
    const located = await locateColabBinary({
      customCliPath: settings.customCliPath,
      envCliPath: envCfg.colabCliPath,
    });

    if (!located.found || !located.binaryPath) {
      return {
        status: 'cli_unavailable',
        accountHint: null,
        authProvider: null,
        expiresIn: null,
        checkedAt,
        message: located.error ?? '请先安装并配置可用的 colab CLI',
      };
    }

    const res = await runColabCommand(located.binaryPath, ['whoami'], {
      timeoutMs: 15_000,
    });

    if (res.exitCode === 0) {
      return parseWhoamiOutput(res.stdout, checkedAt);
    }

    const combined = `${res.stderr}\n${res.stdout}`;
    if (isExpiredAuthOutput(combined)) {
      return {
        status: 'expired',
        accountHint: null,
        authProvider: null,
        expiresIn: null,
        checkedAt,
        message: 'Google Colab 认证凭据已过期或被吊销，请重新登录。',
      };
    }

    if (isUnauthenticatedOutput(combined)) {
      return {
        status: 'unauthenticated',
        accountHint: null,
        authProvider: null,
        expiresIn: null,
        checkedAt,
        message: '当前尚未登录 Google Colab CLI。',
      };
    }

    return {
      status: 'unknown',
      accountHint: null,
      authProvider: null,
      expiresIn: null,
      checkedAt,
      message: redactSensitiveText(combined).trim() || '无法确定当前认证状态',
    };
  }

  async startLogin(): Promise<AuthLoginResponse> {
    const { binaryPath } = await this.resolveReadyBinary();
    return startLoginSession(binaryPath);
  }

  async submitLoginCode(
    loginId: string,
    code: string,
  ): Promise<AuthLoginResponse> {
    return submitLoginCode(loginId, code);
  }

  async cancelLogin(loginId?: string): Promise<AuthLoginResponse> {
    return cancelLoginSession(loginId);
  }

  async logout(): Promise<{ message: string }> {
    await cancelLoginSession();
    const { binaryPath } = await this.resolveReadyBinary();
    const res = await runColabCommand(binaryPath, ['logout'], {
      timeoutMs: 15_000,
    });

    if (res.exitCode !== 0) {
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '执行 colab logout 失败',
        { details: redactSensitiveText(res.stderr || res.stdout) },
      );
    }

    const clean = redactSensitiveText(`${res.stdout}\n${res.stderr}`).trim();
    return {
      message: clean || '已清除本地 Colab OAuth 凭据。',
    };
  }

  async authSessionGcp(sessionName?: string): Promise<AuthGcpResponse> {
    const auth = await this.getAuthStatus();
    if (auth.status === 'cli_unavailable') {
      throw new ColabAdapterError(
        'CLI_NOT_FOUND',
        auth.message ?? '未找到可用的 colab CLI',
      );
    }
    if (auth.status !== 'authenticated') {
      throw new ColabAdapterError(
        'UNAUTHENTICATED',
        '请先完成 Colab CLI 登录再进行会话级 GCP 授权。',
      );
    }

    if (sessionName) {
      const instance = await this.getInstanceStatus(sessionName);
      if (!instance) {
        throw new ColabAdapterError(
          'SESSION_NOT_FOUND',
          `未找到名为 '${sessionName}' 的运行中会话。`,
        );
      }
    }

    const command = sessionName ? `colab auth -s ${sessionName}` : 'colab auth';
    return {
      started: false,
      interactiveRequired: true,
      command,
      message:
        '会话级 GCP 授权（colab auth）需要远程内核交互式浏览器审批，请在本地终端运行上述命令完成授权。',
    };
  }

  async getUsage(): Promise<ComputeUsageResult> {
    const checkedAt = new Date().toISOString();
    const { binaryPath } = await this.resolveReadyBinary();
    const res = await runColabCommand(binaryPath, ['usage']);
    const combined = `${res.stderr}\n${res.stdout}`;

    if (res.exitCode !== 0) {
      if (isExpiredAuthOutput(combined)) {
        throw new ColabAdapterError(
          'UNAUTHENTICATED',
          '认证凭据已过期，请重新登录后再查询算力积分。',
          { details: redactSensitiveText(combined) },
        );
      }
      if (isUnauthenticatedOutput(combined)) {
        throw new ColabAdapterError(
          'UNAUTHENTICATED',
          '当前未登录 Google Colab CLI，请先完成 OAuth 登录。',
        );
      }
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '查询算力积分失败',
        { details: redactSensitiveText(combined) },
      );
    }

    return parseUsageOutput(res.stdout, checkedAt);
  }

  async openBilling(): Promise<BillingResponse> {
    const { binaryPath } = await this.resolveReadyBinary();
    const res = await runColabCommand(binaryPath, ['pay'], {
      timeoutMs: 10_000,
    });

    if (res.exitCode !== 0) {
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '打开 Colab 订阅与算力充值页面失败',
        { details: redactSensitiveText(res.stderr || res.stdout) },
      );
    }

    return {
      url: BILLING_SIGNUP_URL,
      openedInBrowser: true,
      message: '已尝试通过本地浏览器打开 Colab 算力购买与订阅管理页面。',
    };
  }

  async listInstances(): Promise<ColabInstance[]> {
    const { binaryPath } = await this.resolveReadyBinary();
    const [sessionsRes, statusRes] = await Promise.all([
      runColabCommand(binaryPath, ['sessions']),
      runColabCommand(binaryPath, ['status']),
    ]);

    const combined = `${sessionsRes.stderr}\n${sessionsRes.stdout}`;
    if (sessionsRes.exitCode !== 0) {
      if (isUnauthenticatedOutput(combined) || isExpiredAuthOutput(combined)) {
        throw new ColabAdapterError(
          'UNAUTHENTICATED',
          '当前未登录或凭据已过期，无法获取运行实例列表。',
        );
      }
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '获取活跃实例列表失败',
        { details: redactSensitiveText(combined) },
      );
    }

    const parsedSessions = parseSessionLinesWithDiagnostics(sessionsRes.stdout);
    if (parsedSessions.parseStatus === 'degraded') {
      throw new ColabAdapterError(
        'PARSE_DEGRADED',
        '无法解析 colab sessions 输出格式，请检查本地 colab CLI 版本',
        { details: parsedSessions.rawSummary },
      );
    }
    const fromSessions = parsedSessions.instances;
    const fromStatus =
      statusRes.exitCode === 0 ? parseSessionLines(statusRes.stdout) : [];

    const byEndpoint = new Map(
      fromStatus.map((item) => [item.endpoint, item]),
    );
    const byName = new Map(
      fromStatus.map((item) => [item.sessionName, item]),
    );

    return fromSessions.map((item) => {
      const detail =
        byEndpoint.get(item.endpoint) ?? byName.get(item.sessionName);
      if (!detail) return item;
      return {
        ...item,
        status: detail.status,
        lastExecution: detail.lastExecution,
        rawDetails: detail.rawDetails ?? item.rawDetails,
      };
    });
  }

  async getInstanceStatus(sessionName?: string): Promise<ColabInstance | null> {
    const { binaryPath } = await this.resolveReadyBinary();
    const args = sessionName ? ['status', '-s', sessionName] : ['status'];
    const res = await runColabCommand(binaryPath, args);
    const combined = `${res.stderr}\n${res.stdout}`;

    if (res.exitCode !== 0) {
      if (isUnauthenticatedOutput(combined) || isExpiredAuthOutput(combined)) {
        throw new ColabAdapterError(
          'UNAUTHENTICATED',
          '当前未登录或凭据已过期，无法查询实例详情。',
        );
      }
      if (/not found/i.test(combined)) {
        if (sessionName) {
          const all = await this.listInstances();
          return (
            all.find(
              (item) =>
                item.sessionName === sessionName || item.endpoint === sessionName,
            ) ?? null
          );
        }
        return null;
      }
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '查询实例状态失败',
        { details: redactSensitiveText(combined) },
      );
    }

    const parsed = parseSessionLines(res.stdout);
    return parsed[0] ?? null;
  }

  async getInstanceUrl(sessionName: string): Promise<string | null> {
    const { binaryPath } = await this.resolveReadyBinary();
    const res = await runColabCommand(binaryPath, ['url', '-s', sessionName], {
      timeoutMs: 10_000,
    });
    if (res.exitCode !== 0) {
      return null;
    }
    const line = res.stdout.trim().split(/\r?\n/)[0]?.trim() ?? '';
    return /^https:\/\/\S+/.test(line) ? line : null;
  }

  async createInstance(input: CreateInstanceInput): Promise<ColabInstance> {
    const { binaryPath } = await this.resolveReadyBinary();
    const args = buildColabNewArgs(input);

    const res = await runColabCommand(binaryPath, args, { timeoutMs: 90_000 });
    const combined = `${res.stderr}\n${res.stdout}`;

    if (res.exitCode !== 0) {
      if (isUnauthenticatedOutput(combined) || isExpiredAuthOutput(combined)) {
        throw new ColabAdapterError(
          'UNAUTHENTICATED',
          '当前未登录或凭据已过期，无法创建实例。',
        );
      }
      if (/precondition failed|too many active sessions|quota|entitlement/i.test(combined)) {
        throw new ColabAdapterError(
          'QUOTA_EXCEEDED',
          '创建实例被 Colab 后端拒绝（配额、套餐权限或并发会话数上限）。',
          { details: redactSensitiveText(combined) },
        );
      }
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '创建 Colab 实例失败',
        { details: redactSensitiveText(combined) },
      );
    }

    if (input.sessionName) {
      const created = await this.getInstanceStatus(input.sessionName);
      if (created) return created;
    }

    const instances = await this.listInstances();
    if (instances.length > 0) {
      return instances[instances.length - 1];
    }

    return {
      sessionName: input.sessionName ?? 'default',
      endpoint: 'pending',
      status: 'running',
      acceleratorType: input.acceleratorType,
      acceleratorModel: input.acceleratorModel ?? null,
      highMem: input.highMem,
      machineShape: input.highMem ? 'High-RAM' : 'Standard',
      variant: input.acceleratorType === 'cpu' ? 'DEFAULT' : input.acceleratorType.toUpperCase(),
    };
  }

  async adoptInstance(input: AdoptInstanceInput): Promise<ColabInstance> {
    await this.resolveReadyBinary();
    const live = await this.listInstances();
    const target = live.find((item) => item.endpoint === input.endpoint);

    if (!target) {
      throw new ColabAdapterError(
        'SESSION_NOT_FOUND',
        `未在 Colab 服务端找到端点 '${input.endpoint}'，请先在 Colab 网页端连接运行时后刷新列表。`,
      );
    }

    const nameConflict = live.some(
      (item) =>
        item.sessionName === input.sessionName &&
        item.endpoint !== input.endpoint,
    );
    if (nameConflict) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        `会话名称 '${input.sessionName}' 已被其他运行中实例占用，请更换名称。`,
      );
    }

    if (target.sessionName === input.sessionName) {
      return target;
    }

    await registerAdoptedSessionEntry({
      sessionName: input.sessionName,
      instance: target,
    });

    const synced = await this.getInstanceStatus(input.sessionName);
    if (synced) {
      return synced;
    }

    await removeSessionEntry(input.sessionName).catch(() => undefined);
    throw new ColabAdapterError(
      'SESSION_NOT_FOUND',
      '接管实例后未能同步到运行时状态，请确认该实例仍在 Colab 中运行。',
    );
  }

  async stopInstance(sessionName?: string): Promise<void> {
    const { binaryPath } = await this.resolveReadyBinary();
    const args = sessionName ? ['stop', '-s', sessionName] : ['stop'];
    const res = await runColabCommand(binaryPath, args);
    const combined = `${res.stderr}\n${res.stdout}`;

    if (res.exitCode !== 0) {
      if (isUnauthenticatedOutput(combined) || isExpiredAuthOutput(combined)) {
        throw new ColabAdapterError(
          'UNAUTHENTICATED',
          '当前未登录或凭据已过期，无法停止实例。',
        );
      }
      if (/not found/i.test(combined)) {
        throw new ColabAdapterError(
          'SESSION_NOT_FOUND',
          `未找到会话 '${sessionName ?? ''}'。`,
        );
      }
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        '销毁 Colab 实例失败',
        { details: redactSensitiveText(combined) },
      );
    }
  }
}
