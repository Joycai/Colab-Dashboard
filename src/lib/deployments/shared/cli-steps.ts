import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import { DEFAULT_COMFY_PORT } from '@/lib/deployments/shared/comfy-runtime';

export interface DeploymentCliStep {
  step: number;
  title: string;
  command: string;
  note: string;
}

export function sanitizeDeploymentSessionName(
  sessionName: string | undefined,
  fallback: string,
): string {
  const trimmed = sessionName?.trim() ?? '';
  if (SESSION_NAME_REGEX.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function buildColabNewCommand(options: {
  sessionName: string;
  gpuModel: string;
  highMem: boolean;
}): string {
  return [
    'colab',
    'new',
    '-s',
    options.sessionName,
    '--gpu',
    options.gpuModel,
    ...(options.highMem ? ['--high-mem'] : []),
  ].join(' ');
}

export function buildCloudflaredReadUrlCommand(sessionName: string): string {
  return `colab ssh -s ${sessionName} -- "grep -oE 'https://[a-zA-Z0-9.-]+\\.trycloudflare\\.com' /content/cloudflared.log | tail -n 1"`;
}

export function buildSshTunnelCommand(options: {
  sessionName: string;
  localPort: number;
  remotePort: number;
}): string {
  return `ssh -N -L ${options.localPort}:127.0.0.1:${options.remotePort} -o "ProxyCommand=colab ssh --proxy-mode -s ${options.sessionName}" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null root@colab`;
}

export function buildComfyAccessStep(options: {
  sessionName: string;
  exposureMode: 'ssh-tunnel' | 'cloudflared';
  sshTitle?: string;
  sshNote?: string;
}): DeploymentCliStep {
  if (options.exposureMode === 'cloudflared') {
    return {
      step: 4,
      title: '查看 Cloudflared 访问链接',
      command: buildCloudflaredReadUrlCommand(options.sessionName),
      note: '复制输出中的 trycloudflare.com URL 到浏览器即可打开 ComfyUI',
    };
  }
  return {
    step: 4,
    title: options.sshTitle ?? '建立安全 SSH 隧道访问 ComfyUI',
    command: buildSshTunnelCommand({
      sessionName: options.sessionName,
      localPort: DEFAULT_COMFY_PORT,
      remotePort: DEFAULT_COMFY_PORT,
    }),
    note:
      options.sshNote ??
      `保持终端运行，随后在浏览器访问 http://127.0.0.1:${DEFAULT_COMFY_PORT}（推荐，无需公网暴露）`,
  };
}
