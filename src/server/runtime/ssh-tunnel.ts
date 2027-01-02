import 'server-only';
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import { ColabAdapterError } from '@/server/colab/errors';
import { locateColabBinary, locateSshBinary } from '@/server/colab/locator';
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';

export function shellEscapeSingleQuote(value: string): string {
  if (/[\0\r\n]/.test(value)) {
    throw new ColabAdapterError(
      'INVALID_INPUT',
      '路径包含非法控制字符，拒绝用于 SSH ProxyCommand',
    );
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildSafeColabProxyCommand(
  binaryPath: string,
  sessionName: string,
): string {
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }
  return `${shellEscapeSingleQuote(binaryPath)} ssh --proxy-mode -s ${sessionName}`;
}

export async function findColabSshPublicKey(
  homeDir = os.homedir(),
): Promise<string | null> {
  const candidates = [
    path.join(homeDir, '.ssh', 'id_ed25519.pub'),
    path.join(homeDir, '.ssh', 'id_ecdsa.pub'),
  ];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // try next default key
    }
  }
  return null;
}

export async function resolveColabSshPreflight(
  sessionName: string,
  missingKeyMessage: string,
): Promise<{ sshBinary: string; proxyCommand: string }> {
  const sshPubKey = await findColabSshPublicKey();
  if (!sshPubKey) {
    throw new ColabAdapterError('CLI_EXEC_ERROR', missingKeyMessage, {
      details:
        '请在终端执行 ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 生成密钥后重试（colab ssh 需读取 ~/.ssh/id_ed25519.pub 或 id_ecdsa.pub）',
    });
  }

  const envCfg = getServerEnv();
  const settings = await readSettings();
  const located = await locateColabBinary({
    customCliPath: settings.customCliPath,
    envCliPath: envCfg.colabCliPath,
  });

  if (!located.found || !located.binaryPath) {
    throw new ColabAdapterError(
      'CLI_NOT_FOUND',
      located.error ?? '未找到可用的 colab CLI 可执行文件',
    );
  }

  const sshBinary = await locateSshBinary();
  const proxyCommand = buildSafeColabProxyCommand(located.binaryPath, sessionName);
  return { sshBinary, proxyCommand };
}

/**
 * Spawns an SSH local port-forward tunnel over `colab ssh --proxy-mode`.
 * Note: ephemeral Colab VMs regenerate host keys per session, so
 * `StrictHostKeyChecking=no` and `UserKnownHostsFile=/dev/null` are scoped
 * strictly to `root@colab` via the authenticated `colab ssh` proxy pipe.
 */
export function spawnColabSshForward(params: {
  sshBinary: string;
  proxyCommand: string;
  localPort: number;
  remotePort: number;
}): ChildProcess {
  return spawn(
    params.sshBinary,
    [
      '-N',
      '-T',
      '-L',
      `127.0.0.1:${params.localPort}:127.0.0.1:${params.remotePort}`,
      '-o',
      `ProxyCommand=${params.proxyCommand}`,
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ServerAliveInterval=30',
      '-o',
      'ServerAliveCountMax=3',
      '-o',
      'StrictHostKeyChecking=no',
      '-o',
      'UserKnownHostsFile=/dev/null',
      'root@colab',
    ],
    {
      shell: false,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        NO_COLOR: '1',
      },
    },
  );
}
