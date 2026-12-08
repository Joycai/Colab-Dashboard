import 'server-only';
import {
  DEFAULT_DRIVE_MODEL_DIR,
  type MiniMaxH3DeploymentConfig,
} from '@/lib/schemas/deployment';
import type {
  StudioRuntimePrepareRequest,
  StudioRuntimeSnapshot,
} from '@/lib/schemas/studio';
import {
  getMiniMaxH3GpuProfile,
  resolveMiniMaxH3Files,
} from '@/lib/deployments/minimax-h3';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ColabAdapterError } from '@/server/colab/errors';
import { locateColabBinary } from '@/server/colab/locator';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';
import {
  extractChoiceListFromObjectInfo,
  getObjectInfo,
} from './comfy-client';
import {
  cleanupDriveMountForSession,
  isSessionDriveMounted,
  markSessionDriveMounted,
} from './drive-mount-manager';
import {
  closeStudioTunnel,
  ensureStudioTunnel,
  getTunnelStatus,
} from './tunnel-manager';

interface PrepareJobState {
  sessionName: string;
  gpuModel: string | null;
  useDriveCache: boolean;
  prepareState: 'idle' | 'preparing' | 'ready' | 'error';
  stageText: string;
  progressPercent: number;
  logLines: string[];
  child: ChildProcess | null;
  mockTimer: NodeJS.Timeout | null;
  tempScriptPath: string | null;
  updatedAt: string;
}

interface RuntimeGlobalStore {
  prepares: Map<string, PrepareJobState>;
}

const globalForRuntime = globalThis as typeof globalThis & {
  __colabDashboardStudioRuntime?: RuntimeGlobalStore;
};

function getRuntimeStore(): RuntimeGlobalStore {
  if (!globalForRuntime.__colabDashboardStudioRuntime) {
    globalForRuntime.__colabDashboardStudioRuntime = {
      prepares: new Map(),
    };
  }
  return globalForRuntime.__colabDashboardStudioRuntime;
}

function appendLogLines(state: PrepareJobState, chunkText: string): void {
  const lines = chunkText
    .split(/\r?\n/)
    .map((line) => redactSensitiveText(line).trim())
    .filter(Boolean);

  if (lines.length === 0) return;

  for (const line of lines) {
    state.logLines.push(line);
    if (line.includes('==> 1/5')) {
      state.stageText = '1/5 检查 GPU 与本地磁盘';
      state.progressPercent = 15;
    } else if (line.includes('==> 2/5')) {
      state.stageText = '2/5 校验权重存储路径（Drive / NVMe）';
      state.progressPercent = 30;
    } else if (line.includes('==> 3/5')) {
      state.stageText = '3/5 安装 ComfyUI 与 MiniMax-H3 节点组件';
      state.progressPercent = 50;
    } else if (line.includes('==> 4/5')) {
      state.stageText = '4/5 下载或同步量化权重文件';
      state.progressPercent = 72;
    } else if (line.includes('==> 5/5')) {
      state.stageText = '5/5 启动 ComfyUI 服务并等待 API 就绪';
      state.progressPercent = 90;
    } else if (line.includes('[DRIVE_MOUNTED_OK]')) {
      markSessionDriveMounted(state.sessionName, true);
    }
  }

  if (state.logLines.length > 80) {
    state.logLines = state.logLines.slice(-80);
  }
  state.updatedAt = new Date().toISOString();
}

function buildStudioPrepareScript(
  input: StudioRuntimePrepareRequest,
  gpuModel: string | null,
): string {
  const profile = getMiniMaxH3GpuProfile(gpuModel);
  const deployCfg: MiniMaxH3DeploymentConfig = {
    templateId: 'minimax-h3',
    workflow: input.workflow,
    driveModelDir: input.driveModelDir ?? DEFAULT_DRIVE_MODEL_DIR,
    driveCacheMode: input.useDriveCache
      ? (input.driveCacheMode ?? profile.recommendedDriveMode)
      : 'nvme-sync',
    turboMode: input.turboMode,
    attentionMode: input.attentionMode,
    enableAdaptiveCache: false,
    enableClipCache: false,
    enableTorchCompile: false,
    enableHfTransfer: true,
    exposureMode: 'ssh-tunnel',
  };

  // Ensure both ref2va and fl2va turbo LoRAs + matched weights can run cleanly if user switches mode in Studio.
  const primaryFiles = resolveMiniMaxH3Files(profile.gpuModel, deployCfg);
  const altWorkflow = deployCfg.workflow === 'ref2va' ? 'fl2va' : 'ref2va';
  const altFiles = resolveMiniMaxH3Files(profile.gpuModel, {
    ...deployCfg,
    workflow: altWorkflow,
  });
  const seen = new Set<string>();
  const combinedFiles = [...primaryFiles, ...altFiles].filter((f) => {
    const key = `${f.comfySubdir}/${f.filename}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const filesJson = JSON.stringify(
    combinedFiles.map((item) => ({
      repo_id: item.repoId,
      hf_path: item.hfPath,
      comfy_subdir: item.comfySubdir,
      filename: item.filename,
      role: item.role,
    })),
    null,
    2,
  );

  const launchFlags = [
    '--listen',
    '127.0.0.1',
    '--port',
    '8188',
    ...(profile.launchVramFlag ? [profile.launchVramFlag] : []),
    '--extra-model-paths-config',
    '/content/extra_model_paths.yaml',
  ];

  const storageBaseDir = input.useDriveCache
    ? (input.driveModelDir ?? DEFAULT_DRIVE_MODEL_DIR)
    : '/content/cache/minimax-h3';

  const activeModelBaseDir =
    input.useDriveCache && deployCfg.driveCacheMode === 'drive-symlink'
      ? storageBaseDir
      : '/content/cache/minimax-h3';

  return `#!/usr/bin/env python3
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

USE_DRIVE_CACHE = ${input.useDriveCache ? 'True' : 'False'}
DRIVE_MODEL_DIR = ${JSON.stringify(storageBaseDir)}
ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}
DRIVE_CACHE_MODE = ${JSON.stringify(deployCfg.driveCacheMode)}
COMFY_DIR = "/content/ComfyUI"
ATTENTION_MODE = ${JSON.stringify(input.attentionMode)}
LAUNCH_FLAGS = ${JSON.stringify(launchFlags)}
WEIGHT_MANIFEST = json.loads(${JSON.stringify(filesJson)})


def run(cmd, check=True, env=None):
    print(f"[RUN] {' '.join(cmd)}", flush=True)
    return subprocess.run(cmd, check=check, env=env)


def check_gpu():
    print("==> 1/5 检查 GPU 与磁盘状态", flush=True)
    run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], check=False)
    total, used, free = shutil.disk_usage("/content")
    print(f"[DISK] /content total={total // (1024**3)}GB free={free // (1024**3)}GB", flush=True)


def check_storage():
    print("==> 2/5 校验权重存储模式", flush=True)
    if USE_DRIVE_CACHE:
        mydrive = Path("/content/drive/MyDrive")
        if not mydrive.exists():
            print(
                "[ERROR] 未检测到 /content/drive/MyDrive。请先在 Studio 顶部点击「挂载 Google Drive」完成授权，或切换为「本地 NVMe 快速模式」。",
                file=sys.stderr,
                flush=True,
            )
            sys.exit(1)
        print(f"[DRIVE_MOUNTED_OK] {mydrive}", flush=True)
    else:
        Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)
        print(f"[OK] 使用本地 NVMe 缓存目录: {ACTIVE_MODEL_DIR}", flush=True)


def install_comfyui():
    print("==> 3/5 安装 ComfyUI 与 MiniMax-H3 节点组件", flush=True)
    comfy_path = Path(COMFY_DIR)
    if not (comfy_path / ".git").exists():
        tmp_input = Path("/content/_preserve_comfy_input")
        if (comfy_path / "input").exists():
            shutil.move(str(comfy_path / "input"), str(tmp_input))
        if comfy_path.exists():
            shutil.rmtree(comfy_path, ignore_errors=True)
        run(["git", "clone", "--depth", "1", "https://github.com/comfyanonymous/ComfyUI.git", COMFY_DIR])
        if tmp_input.exists():
            (comfy_path / "input").mkdir(parents=True, exist_ok=True)
            for item in tmp_input.iterdir():
                shutil.move(str(item), str(comfy_path / "input" / item.name))
            shutil.rmtree(tmp_input, ignore_errors=True)
    else:
        print("[SKIP] ComfyUI 仓库已存在", flush=True)

    run([sys.executable, "-m", "pip", "install", "-q", "-U", "huggingface_hub", "safetensors", "accelerate", "hf_transfer"])
    req_file = comfy_path / "requirements.txt"
    if req_file.exists():
        run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req_file)])

    custom_nodes = comfy_path / "custom_nodes"
    custom_nodes.mkdir(parents=True, exist_ok=True)
    kj_dir = custom_nodes / "ComfyUI-KJNodes"
    if not kj_dir.exists():
        run(["git", "clone", "--depth", "1", "https://github.com/kijai/ComfyUI-KJNodes.git", str(kj_dir)], check=False)
    kj_req = kj_dir / "requirements.txt"
    if kj_req.exists():
        run([sys.executable, "-m", "pip", "install", "-q", "-r", str(kj_req)], check=False)

    if ATTENTION_MODE == "scoped-sage":
        run([sys.executable, "-m", "pip", "install", "-q", "triton", "sageattention"], check=False)


def sync_weights():
    print("==> 4/5 下载或同步 MiniMax-H3 权重文件", flush=True)
    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
    from huggingface_hub import hf_hub_download  # type: ignore

    for entry in WEIGHT_MANIFEST:
        subdir_path = Path(DRIVE_MODEL_DIR) / entry["comfy_subdir"]
        subdir_path.mkdir(parents=True, exist_ok=True)
        target_file = subdir_path / entry["filename"]
        if target_file.exists() and target_file.stat().st_size > 1_048_576:
            size_gb = target_file.stat().st_size / (1024**3)
            print(f"[SKIP cached] {entry['role']}: {entry['filename']} ({size_gb:.2f} GB)", flush=True)
            continue
        print(f"[DOWNLOAD] {entry['role']}: {entry['hf_path']}", flush=True)
        hf_hub_download(
            repo_id=entry["repo_id"],
            filename=entry["hf_path"],
            local_dir=DRIVE_MODEL_DIR,
            local_dir_use_symlinks=False,
        )

    if USE_DRIVE_CACHE and DRIVE_CACHE_MODE == "nvme-sync":
        print(f"[RSYNC] Drive -> NVMe ({ACTIVE_MODEL_DIR})...", flush=True)
        Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)
        run(["rsync", "-ah", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"])

    yaml_content = f"""colab_studio_minimax_h3:
  base_path: {ACTIVE_MODEL_DIR}
  diffusion_models: diffusion_models
  text_encoders: text_encoders
  vae: vae
  loras: loras
"""
    Path("/content/extra_model_paths.yaml").write_text(yaml_content, encoding="utf-8")
    print("[OK] 已写入 /content/extra_model_paths.yaml", flush=True)


def launch_and_wait_comfy():
    print("==> 5/5 启动 ComfyUI 服务并等待 HTTP API 就绪", flush=True)
    run(["pkill", "-f", "ComfyUI/main.py"], check=False)
    time.sleep(1)

    log_f = open("/content/comfyui.log", "w", encoding="utf-8")
    proc = subprocess.Popen(
        [sys.executable, f"{COMFY_DIR}/main.py"] + LAUNCH_FLAGS,
        cwd=COMFY_DIR,
        stdout=log_f,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )

    for _ in range(90):
        if proc.poll() is not None:
            print(f"[ERROR] ComfyUI 进程意外退出 (code={proc.returncode})", file=sys.stderr, flush=True)
            print(Path("/content/comfyui.log").read_text(encoding="utf-8", errors="ignore")[-2000:], file=sys.stderr, flush=True)
            sys.exit(1)
        try:
            with urllib.request.urlopen("http://127.0.0.1:8188/system_stats", timeout=3) as resp:
                if resp.status == 200:
                    print("[COMFY_READY] http://127.0.0.1:8188 可访问", flush=True)
                    return
        except Exception:
            time.sleep(2)

    print("[ERROR] 等待 ComfyUI /system_stats 就绪超时", file=sys.stderr, flush=True)
    print(Path("/content/comfyui.log").read_text(encoding="utf-8", errors="ignore")[-2000:], file=sys.stderr, flush=True)
    sys.exit(1)


if __name__ == "__main__":
    check_gpu()
    check_storage()
    install_comfyui()
    sync_weights()
    launch_and_wait_comfy()
`;
}

function terminatePrepareState(state: PrepareJobState): void {
  if (state.mockTimer) {
    clearInterval(state.mockTimer);
    state.mockTimer = null;
  }
  if (state.child && !state.child.killed && state.child.exitCode === null) {
    try {
      state.child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  if (state.tempScriptPath) {
    void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
    state.tempScriptPath = null;
  }
}

export async function startPrepareRuntime(
  input: StudioRuntimePrepareRequest,
): Promise<StudioRuntimeSnapshot> {
  const envCfg = getServerEnv();
  const store = getRuntimeStore();

  const existing = store.prepares.get(input.sessionName);
  if (existing && existing.prepareState === 'preparing') {
    return getRuntimeSnapshot(input.sessionName);
  }
  if (existing) {
    terminatePrepareState(existing);
  }

  const state: PrepareJobState = {
    sessionName: input.sessionName,
    gpuModel: input.gpuModel ?? null,
    useDriveCache: input.useDriveCache,
    prepareState: 'preparing',
    stageText: '正在准备执行环境…',
    progressPercent: 5,
    logLines: [`[STUDIO] 启动实例 ${input.sessionName} 的 MiniMax-H3 运行时初始化`],
    child: null,
    mockTimer: null,
    tempScriptPath: null,
    updatedAt: new Date().toISOString(),
  };
  store.prepares.set(input.sessionName, state);

  if (envCfg.cliMode === 'mock') {
    if (input.useDriveCache) {
      markSessionDriveMounted(input.sessionName, true);
    }
    const stages = [
      { pct: 20, msg: '==> 1/5 检查 GPU 与磁盘状态 (Mock A100)' },
      { pct: 40, msg: '==> 2/5 校验权重存储模式' },
      { pct: 60, msg: '==> 3/5 安装 ComfyUI 与 MiniMax-H3 节点组件' },
      { pct: 80, msg: '==> 4/5 跳过重复下载（Mock 已缓存量化权重）' },
      { pct: 100, msg: '==> 5/5 ComfyUI 已就绪' },
    ];
    let idx = 0;
    state.mockTimer = setInterval(() => {
      if (idx >= stages.length) {
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
        state.prepareState = 'ready';
        state.stageText = 'ComfyUI 与本地隧道已就绪（Mock）';
        state.progressPercent = 100;
        state.updatedAt = new Date().toISOString();
        void ensureStudioTunnel(input.sessionName).catch(() => undefined);
        return;
      }
      const step = stages[idx++];
      appendLogLines(state, step.msg);
      state.progressPercent = step.pct;
      if (idx === stages.length) {
        state.prepareState = 'ready';
        state.stageText = 'ComfyUI 与本地隧道已就绪（Mock）';
        void ensureStudioTunnel(input.sessionName).catch(() => undefined);
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
      }
    }, 250);
    state.mockTimer.unref();

    return getRuntimeSnapshot(input.sessionName);
  }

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

  const tmpDir = path.join(envCfg.dataDir, 'studio', 'tmp');
  await fs.mkdir(tmpDir, { recursive: true });
  const scriptPath = path.join(
    tmpDir,
    `prepare-${input.sessionName}-${randomUUID().slice(0, 8)}.py`,
  );
  const scriptContent = buildStudioPrepareScript(input, input.gpuModel ?? null);
  await fs.writeFile(scriptPath, scriptContent, {
    encoding: 'utf8',
    mode: 0o600,
  });
  state.tempScriptPath = scriptPath;

  const child = spawn(
    located.binaryPath,
    ['exec', '-s', input.sessionName, '-f', scriptPath, '--timeout', '0'],
    {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NO_COLOR: '1',
        TERM: 'dumb',
        COLUMNS: '120',
        PYTHONUNBUFFERED: '1',
      },
    },
  );
  state.child = child;

  child.stdout?.on('data', (chunk: Buffer) => {
    appendLogLines(state, chunk.toString('utf8'));
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    appendLogLines(state, chunk.toString('utf8'));
  });

  child.on('error', (err) => {
    state.prepareState = 'error';
    state.stageText = redactSensitiveText(err.message);
    state.updatedAt = new Date().toISOString();
    if (state.tempScriptPath) {
      void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
      state.tempScriptPath = null;
    }
  });

  child.on('close', (code) => {
    if (state.tempScriptPath) {
      void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
      state.tempScriptPath = null;
    }
    if (code === 0) {
      state.stageText = '远端部署完成，正在建立本地 SSH 隧道…';
      state.progressPercent = 95;
      state.updatedAt = new Date().toISOString();
      void ensureStudioTunnel(input.sessionName)
        .then((tunnel) => {
          state.prepareState = tunnel.comfyReady ? 'ready' : 'error';
          state.progressPercent = tunnel.comfyReady ? 100 : 95;
          state.stageText = tunnel.comfyReady
            ? 'ComfyUI 与本地隧道已就绪'
            : 'SSH 隧道已连通，但未检测到 ComfyUI /system_stats';
          state.updatedAt = new Date().toISOString();
        })
        .catch((err) => {
          state.prepareState = 'error';
          state.stageText =
            err instanceof Error ? redactSensitiveText(err.message) : '建立隧道失败';
          state.updatedAt = new Date().toISOString();
        });
    } else {
      state.prepareState = 'error';
      state.stageText = `部署脚本退出异常（code=${code ?? 'unknown'}）`;
      state.updatedAt = new Date().toISOString();
    }
  });

  return getRuntimeSnapshot(input.sessionName);
}

export async function getRuntimeSnapshot(
  sessionName?: string | null,
): Promise<StudioRuntimeSnapshot> {
  const envCfg = getServerEnv();
  const normalized = sessionName?.trim() || null;
  const store = getRuntimeStore();
  const prep = normalized ? store.prepares.get(normalized) : undefined;
  const tunnel = normalized ? await getTunnelStatus(normalized) : null;

  const comfyReady = Boolean(tunnel?.comfyReady);
  const comfyUrl = tunnel?.comfyReady ? tunnel.localUrl : null;

  let availableModels: StudioRuntimeSnapshot['availableModels'] = null;
  if (comfyUrl) {
    if (envCfg.cliMode === 'mock') {
      const files = resolveMiniMaxH3Files(prep?.gpuModel ?? 'A100');
      availableModels = {
        unets: files
          .filter((f) => f.comfySubdir === 'diffusion_models')
          .map((f) => f.filename),
        clips: files
          .filter((f) => f.comfySubdir === 'text_encoders')
          .map((f) => f.filename),
        vaes: files.filter((f) => f.comfySubdir === 'vae').map((f) => f.filename),
        loras: files.filter((f) => f.comfySubdir === 'loras').map((f) => f.filename),
      };
    } else {
      try {
        const [unetInfo, clipInfo, vaeInfo, loraInfo] = await Promise.all([
          getObjectInfo(comfyUrl, 'UNETLoader'),
          getObjectInfo(comfyUrl, 'CLIPLoader'),
          getObjectInfo(comfyUrl, 'VAELoader'),
          getObjectInfo(comfyUrl, 'LoraLoaderModelOnly'),
        ]);
        availableModels = {
          unets: extractChoiceListFromObjectInfo(unetInfo, 'UNETLoader', 'unet_name'),
          clips: extractChoiceListFromObjectInfo(clipInfo, 'CLIPLoader', 'clip_name'),
          vaes: extractChoiceListFromObjectInfo(vaeInfo, 'VAELoader', 'vae_name'),
          loras: extractChoiceListFromObjectInfo(
            loraInfo,
            'LoraLoaderModelOnly',
            'lora_name',
          ),
        };
      } catch {
        availableModels = null;
      }
    }
  }

  let prepareState: StudioRuntimeSnapshot['prepareState'] =
    prep?.prepareState ?? 'idle';
  let stageText = prep?.stageText ?? '尚未连接到 ComfyUI';
  let progressPercent = prep?.progressPercent ?? 0;

  if (prepareState !== 'preparing' && comfyReady) {
    prepareState = 'ready';
    stageText =
      envCfg.cliMode === 'mock'
        ? 'ComfyUI 与本地隧道已就绪（Mock）'
        : 'ComfyUI 与本地隧道已就绪';
    progressPercent = 100;
  }

  return {
    sessionName: normalized,
    mode: envCfg.cliMode,
    prepareState,
    stageText,
    progressPercent,
    logTail: prep ? prep.logLines.slice(-40) : [],
    driveMounted: isSessionDriveMounted(normalized),
    tunnel,
    comfyReady,
    comfyUrl,
    gpuModel: prep?.gpuModel ?? null,
    availableModels,
    updatedAt: new Date().toISOString(),
  };
}

export function cleanupSessionStudioResources(sessionName: string): void {
  closeStudioTunnel(sessionName);
  cleanupDriveMountForSession(sessionName);
  const store = getRuntimeStore();
  const prep = store.prepares.get(sessionName);
  if (prep) {
    terminatePrepareState(prep);
    store.prepares.delete(sessionName);
  }
}
