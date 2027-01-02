import 'server-only';
import {
  DEFAULT_DRIVE_MODEL_DIR,
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR,
  DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR,
  type MiniMaxH3DeploymentConfig,
  type MiniMaxH3ImageDeploymentConfig,
  type QwenImageEdit2511DeploymentConfig,
} from '@/lib/schemas/deployment';
import type {
  StudioModelId,
  StudioRuntimePrepareRequest,
  StudioRuntimeSnapshot,
} from '@/lib/schemas/studio';
import {
  getMiniMaxH3GpuProfile,
  resolveMiniMaxH3Files,
} from '@/lib/deployments/minimax-h3';
import {
  getMiniMaxH3ImageGpuProfile,
  resolveMiniMaxH3ImageFiles,
} from '@/lib/deployments/minimax-h3-image';
import {
  getQwenEdit2511GpuProfile,
  resolveQwenEdit2511Files,
} from '@/lib/deployments/qwen-image-edit-2511';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { SESSION_NAME_REGEX } from '@/lib/schemas/common';
import { ColabAdapterError } from '@/server/colab/errors';
import { locateColabBinary } from '@/server/colab/locator';
import { redactSensitiveText } from '@/server/colab/redactor';
import { getServerEnv } from '@/server/config/env';
import { readSettings } from '@/server/config/settings-store';
import { registerProcessCleanup } from '@/server/process/cleanup';
import {
  cancelOtherDeploymentsForSession,
  registerDeploymentCancelHandler,
} from '@/server/runtime/session-deployment-coordinator';
import {
  extractChoiceListFromObjectInfo,
  getObjectInfo,
} from './comfy-client';
import {
  cleanupDriveMountForSession,
  isSessionDriveMounted,
  markSessionDriveMounted,
} from '@/server/runtime/drive-mount-manager';
import {
  closeStudioTunnel,
  ensureStudioTunnel,
  getTunnelStatus,
} from './tunnel-manager';

interface PrepareJobState {
  sessionName: string;
  modelId: StudioModelId;
  gpuModel: string | null;
  useDriveCache: boolean;
  prepareState: 'idle' | 'preparing' | 'ready' | 'error';
  stageText: string;
  progressPercent: number;
  logLines: string[];
  child: ChildProcess | null;
  mockTimer: NodeJS.Timeout | null;
  killTimer: NodeJS.Timeout | null;
  exitSettleTimer: NodeJS.Timeout | null;
  connectionLostTimer: NodeJS.Timeout | null;
  settled: boolean;
  tempScriptPath: string | null;
  updatedAt: string;
}

const FATAL_CONNECTION_LOST_RE =
  /RuntimeError:\s*Connection was lost|WebSocketConnectionClosedException/i;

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
    registerProcessCleanup('studio-prepares', () => {
      const store = globalForRuntime.__colabDashboardStudioRuntime;
      if (!store) return;
      for (const prep of store.prepares.values()) {
        prep.settled = true;
        terminatePrepareState(prep);
      }
      store.prepares.clear();
    });
  }
  return globalForRuntime.__colabDashboardStudioRuntime;
}

// Register immediately at module load so cross-domain switches can tear down
// an active Studio tunnel even if no prepare job ran in this domain yet.
registerDeploymentCancelHandler('studio', (sessionName, options) => {
  cancelPrepareRuntimeInternal(sessionName, options);
});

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
      state.stageText =
        state.modelId === 'qwen-image-edit-2511'
          ? '3/5 安装最新版 ComfyUI 与 Qwen-Image-Edit 节点'
          : state.modelId === 'minimax-h3-image'
            ? '3/5 安装最新版 ComfyUI 与 MiniMax-H3-Image 节点'
            : '3/5 安装 ComfyUI 与 MiniMax-H3 节点组件';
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

    if (
      state.prepareState === 'preparing' &&
      !state.connectionLostTimer &&
      FATAL_CONNECTION_LOST_RE.test(line)
    ) {
      state.connectionLostTimer = setTimeout(() => {
        state.connectionLostTimer = null;
        if (state.settled || state.prepareState !== 'preparing') return;
        const active = getRuntimeStore().prepares.get(state.sessionName);
        if (active !== state) return;
        state.settled = true;
        terminatePrepareState(state);
        state.prepareState = 'error';
        state.stageText =
          'Colab 远端连接中断（Connection was lost），请点击「重新初始化」重试';
        state.logLines.push('[WATCHDOG] 检测到连接中断且进程未退出，已强制中止并释放状态');
        if (state.logLines.length > 80) {
          state.logLines = state.logLines.slice(-80);
        }
        state.updatedAt = new Date().toISOString();
      }, 6_000);
      state.connectionLostTimer.unref();
    }
  }

  if (state.logLines.length > 80) {
    state.logLines = state.logLines.slice(-80);
  }
  state.updatedAt = new Date().toISOString();
}

export function buildStudioPrepareScript(
  input: StudioRuntimePrepareRequest,
  gpuModel: string | null,
): string {
  const isImage = input.modelId === 'minimax-h3-image';
  const isQwenEdit = input.modelId === 'qwen-image-edit-2511';
  const profile = isQwenEdit
    ? getQwenEdit2511GpuProfile(gpuModel)
    : isImage
      ? getMiniMaxH3ImageGpuProfile(gpuModel)
      : getMiniMaxH3GpuProfile(gpuModel);

  let combinedFiles: Array<{
    repoId: string;
    hfPath: string;
    comfySubdir: string;
    filename: string;
    role: string;
    fallbackPattern?: string;
  }>;
  let effectiveDriveCacheMode: 'nvme-sync' | 'drive-symlink';

  if (isQwenEdit) {
    const qwenCfg: QwenImageEdit2511DeploymentConfig = {
      templateId: 'qwen-image-edit-2511',
      defaultTask: 'outfit-swap',
      quantPreset: input.qwenQuantPreset ?? 'auto',
      enableLightningLora: input.enableLightningLora ?? true,
      enableHeadSwapLora: input.enableHeadSwapLora ?? true,
      enableMultiAngleLora: input.enableMultiAngleLora ?? true,
      enableExtractOutfitLora: input.enableExtractOutfitLora ?? true,
      driveModelDir:
        input.driveModelDir ?? DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR,
      driveCacheMode: input.useDriveCache
        ? (input.driveCacheMode ?? profile.recommendedDriveMode)
        : 'nvme-sync',
      attentionMode: input.attentionMode,
      enableHfTransfer: true,
      exposureMode: 'ssh-tunnel',
    };
    effectiveDriveCacheMode = qwenCfg.driveCacheMode;
    combinedFiles = resolveQwenEdit2511Files(profile.gpuModel, qwenCfg);
  } else if (isImage) {
    const imageCfg: MiniMaxH3ImageDeploymentConfig = {
      templateId: 'minimax-h3-image',
      workflow: 't2i',
      quantPreset: input.quantPreset ?? 'auto',
      promptEnhancer: input.promptEnhancer ?? 'none',
      driveModelDir:
        input.driveModelDir ?? DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR,
      driveCacheMode: input.useDriveCache
        ? (input.driveCacheMode ?? profile.recommendedDriveMode)
        : 'nvme-sync',
      attentionMode: input.attentionMode,
      enableClipCache: true,
      enableTorchCompile: false,
      enableHfTransfer: true,
      exposureMode: 'ssh-tunnel',
    };
    effectiveDriveCacheMode = imageCfg.driveCacheMode;
    combinedFiles = resolveMiniMaxH3ImageFiles(profile.gpuModel, imageCfg);
  } else {
    const deployCfg: MiniMaxH3DeploymentConfig = {
      templateId: 'minimax-h3',
      workflow: input.workflow,
      driveModelDir: input.driveModelDir ?? DEFAULT_DRIVE_MODEL_DIR,
      driveCacheMode: input.useDriveCache
        ? (input.driveCacheMode ?? profile.recommendedDriveMode)
        : 'nvme-sync',
      turboMode: input.turboMode,
      enableCharacterSwapLora: input.enableCharacterSwapLora ?? true,
      attentionMode: input.attentionMode,
      enableAdaptiveCache: false,
      enableClipCache: false,
      enableTorchCompile: false,
      enableHfTransfer: true,
      exposureMode: 'ssh-tunnel',
    };
    effectiveDriveCacheMode = deployCfg.driveCacheMode;

    // Ensure both ref2va and fl2va turbo LoRAs + matched weights can run cleanly if user switches mode in Studio.
    const primaryFiles = resolveMiniMaxH3Files(profile.gpuModel, deployCfg);
    const altWorkflow = deployCfg.workflow === 'ref2va' ? 'fl2va' : 'ref2va';
    const altFiles = resolveMiniMaxH3Files(profile.gpuModel, {
      ...deployCfg,
      workflow: altWorkflow,
    });
    const seen = new Set<string>();
    combinedFiles = [...primaryFiles, ...altFiles].filter((f) => {
      const key = `${f.comfySubdir}/${f.filename}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const filesJson = JSON.stringify(
    combinedFiles.map((item) => ({
      repo_id: item.repoId,
      hf_path: item.hfPath,
      comfy_subdir: item.comfySubdir,
      filename: item.filename,
      role: item.role,
      fallback_pattern: item.fallbackPattern ?? null,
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

  const defaultDriveDir = isQwenEdit
    ? DEFAULT_QWEN_EDIT_2511_DRIVE_MODEL_DIR
    : isImage
      ? DEFAULT_MINIMAX_H3_IMAGE_DRIVE_MODEL_DIR
      : DEFAULT_DRIVE_MODEL_DIR;
  const localCacheDir = isQwenEdit
    ? '/content/cache/qwen-image-edit-2511'
    : isImage
      ? '/content/cache/minimax-h3-image'
      : '/content/cache/minimax-h3';

  const storageBaseDir = input.useDriveCache
    ? (input.driveModelDir ?? defaultDriveDir)
    : localCacheDir;

  const activeModelBaseDir =
    input.useDriveCache && effectiveDriveCacheMode === 'drive-symlink'
      ? storageBaseDir
      : localCacheDir;

  return `#!/usr/bin/env python3
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

MODEL_ID = ${JSON.stringify(input.modelId)}
USE_DRIVE_CACHE = ${input.useDriveCache ? 'True' : 'False'}
DRIVE_MODEL_DIR = ${JSON.stringify(storageBaseDir)}
SHARED_VIDEO_DRIVE_DIR = ${JSON.stringify(DEFAULT_DRIVE_MODEL_DIR)}
ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}
DRIVE_CACHE_MODE = ${JSON.stringify(effectiveDriveCacheMode)}
COMFY_DIR = "/content/ComfyUI"
ATTENTION_MODE = ${JSON.stringify(input.attentionMode)}
LAUNCH_FLAGS = ${JSON.stringify(launchFlags)}
WEIGHT_MANIFEST = json.loads(${JSON.stringify(filesJson)})


def run(cmd, check=True, env=None):
    print(f"[RUN] {' '.join(cmd)}", flush=True)
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
        env=env,
    )
    if proc.stdout is not None:
        for line in proc.stdout:
            print(line, end="", flush=True)
    returncode = proc.wait()
    if check and returncode != 0:
        raise subprocess.CalledProcessError(returncode, cmd)
    return returncode


def stop_existing_process(pgrep_args, label):
    run(["pkill"] + pgrep_args, check=False)
    for _ in range(20):
        res = subprocess.run(["pgrep"] + pgrep_args, capture_output=True)
        if res.returncode != 0:
            return
        time.sleep(0.5)
    print(f"[WARN] 旧 {label} 进程未在 10s 内退出，发送 SIGKILL", flush=True)
    run(["pkill", "-9"] + pgrep_args, check=False)
    time.sleep(1)


def check_gpu():
    print("==> 1/5 检查 GPU 与磁盘状态", flush=True)
    run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], check=False)
    try:
        import torch  # type: ignore

        if not torch.cuda.is_available():
            print(
                "[ERROR] 未检测到可用的 CUDA GPU（torch.cuda.is_available() == False），请确认当前实例为 GPU 运行时且安装了 CUDA 版 PyTorch。",
                file=sys.stderr,
                flush=True,
            )
            sys.exit(1)
        print(
            f"[OK] PyTorch CUDA 可用: {torch.cuda.get_device_name(0)} (torch {torch.__version__}, CUDA {torch.version.cuda})",
            flush=True,
        )
    except ImportError:
        print("[WARN] 尚未安装 PyTorch，将在 ComfyUI 依赖安装阶段补齐。", flush=True)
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
    print(f"==> 3/5 安装 ComfyUI 与 {MODEL_ID} 节点组件", flush=True)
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
        print(f"[UPDATE] 更新 ComfyUI 以确保包含原生 {MODEL_ID} 与视频参考节点", flush=True)
        run(["git", "-C", COMFY_DIR, "pull", "--ff-only"], check=False)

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
    print(f"==> 4/5 下载或同步 {MODEL_ID} 权重文件", flush=True)
    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
    from huggingface_hub import HfApi, hf_hub_download  # type: ignore

    raw_stage_dir = Path(DRIVE_MODEL_DIR) / "_hf_stage"
    raw_stage_dir.mkdir(parents=True, exist_ok=True)

    for entry in WEIGHT_MANIFEST:
        subdir_path = Path(DRIVE_MODEL_DIR) / entry["comfy_subdir"]
        subdir_path.mkdir(parents=True, exist_ok=True)
        target_file = subdir_path / entry["filename"]
        if target_file.exists() and target_file.stat().st_size > 1_048_576:
            size_gb = target_file.stat().st_size / (1024**3)
            print(f"[SKIP cached] {entry['role']}: {entry['filename']} ({size_gb:.2f} GB)", flush=True)
            continue
        if MODEL_ID == "minimax-h3-image":
            for candidate_root in ["/content/cache/minimax-h3", SHARED_VIDEO_DRIVE_DIR]:
                shared_file = Path(candidate_root) / entry["comfy_subdir"] / entry["filename"]
                if shared_file.exists() and shared_file.stat().st_size > 1_048_576:
                    print(f"[REUSE shared cache] {shared_file} -> {target_file}", flush=True)
                    shutil.copy2(str(shared_file), str(target_file))
                    break
            if target_file.exists() and target_file.stat().st_size > 1_048_576:
                continue
        print(f"[DOWNLOAD] {entry['role']}: {entry['hf_path']}", flush=True)
        try:
            dl = hf_hub_download(
                repo_id=entry["repo_id"],
                filename=entry["hf_path"],
                local_dir=str(raw_stage_dir),
                local_dir_use_symlinks=False,
            )
        except Exception as first_exc:
            pat = entry.get("fallback_pattern")
            if not pat:
                raise first_exc
            hits = [f for f in HfApi().list_repo_files(entry["repo_id"]) if re.search(pat, f, re.IGNORECASE)]
            if not hits:
                raise first_exc
            print(f"[FALLBACK HIT] {entry['repo_id']}/{hits[0]}", flush=True)
            dl = hf_hub_download(
                repo_id=entry["repo_id"],
                filename=hits[0],
                local_dir=str(raw_stage_dir),
                local_dir_use_symlinks=False,
            )
        dl_path = Path(dl)
        if dl_path.resolve() != target_file.resolve():
            shutil.move(str(dl_path), str(target_file))

    shutil.rmtree(raw_stage_dir, ignore_errors=True)

    if USE_DRIVE_CACHE and DRIVE_CACHE_MODE == "nvme-sync":
        print(f"[RSYNC] Drive -> NVMe ({ACTIVE_MODEL_DIR})...", flush=True)
        Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)
        run(["rsync", "-ah", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"])

    yaml_lines = []
    if Path("/content/cache/minimax-h3").exists() or MODEL_ID == "minimax-h3":
        v_base = ACTIVE_MODEL_DIR if MODEL_ID == "minimax-h3" else "/content/cache/minimax-h3"
        yaml_lines.extend([
            "colab_studio_minimax_h3:",
            f"  base_path: {json.dumps(v_base)}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])
    elif Path(SHARED_VIDEO_DRIVE_DIR).exists():
        yaml_lines.extend([
            "colab_studio_minimax_h3:",
            f"  base_path: {json.dumps(SHARED_VIDEO_DRIVE_DIR)}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])

    if Path("/content/cache/minimax-h3-image").exists() or MODEL_ID == "minimax-h3-image":
        i_base = ACTIVE_MODEL_DIR if MODEL_ID == "minimax-h3-image" else "/content/cache/minimax-h3-image"
        yaml_lines.extend([
            "colab_studio_minimax_h3_image:",
            f"  base_path: {json.dumps(i_base)}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])
    elif Path("/content/drive/MyDrive/colab-models/minimax-h3-image").exists():
        yaml_lines.extend([
            "colab_studio_minimax_h3_image:",
            f"  base_path: {json.dumps('/content/drive/MyDrive/colab-models/minimax-h3-image')}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])

    if Path("/content/cache/qwen-image-edit-2511").exists() or MODEL_ID == "qwen-image-edit-2511":
        q_base = ACTIVE_MODEL_DIR if MODEL_ID == "qwen-image-edit-2511" else "/content/cache/qwen-image-edit-2511"
        yaml_lines.extend([
            "colab_studio_qwen_edit_2511:",
            f"  base_path: {json.dumps(q_base)}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])
    elif Path("/content/drive/MyDrive/colab-models/qwen-image-edit-2511").exists():
        yaml_lines.extend([
            "colab_studio_qwen_edit_2511:",
            f"  base_path: {json.dumps('/content/drive/MyDrive/colab-models/qwen-image-edit-2511')}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])

    Path("/content/extra_model_paths.yaml").write_text("\\n".join(yaml_lines) + "\\n", encoding="utf-8")
    print("[OK] 已写入 /content/extra_model_paths.yaml", flush=True)


def launch_and_wait_comfy():
    print("==> 5/5 启动 ComfyUI 服务并等待 HTTP API 就绪", flush=True)
    stop_existing_process(["-x", "llama-server"], "llama-server")
    stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")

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
  if (state.exitSettleTimer) {
    clearTimeout(state.exitSettleTimer);
    state.exitSettleTimer = null;
  }
  if (state.connectionLostTimer) {
    clearTimeout(state.connectionLostTimer);
    state.connectionLostTimer = null;
  }
  if (state.killTimer) {
    clearTimeout(state.killTimer);
    state.killTimer = null;
  }
  const child = state.child;
  if (child && !child.killed && child.exitCode === null) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    state.killTimer = setTimeout(() => {
      state.killTimer = null;
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 2_000);
    state.killTimer.unref();
  }
  if (state.tempScriptPath) {
    void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
    state.tempScriptPath = null;
  }
}

function cancelPrepareRuntimeInternal(
  sessionName: string,
  options?: { closeTunnel?: boolean },
): void {
  const store = getRuntimeStore();
  const existing = store.prepares.get(sessionName);
  if (existing) {
    existing.settled = true;
    terminatePrepareState(existing);
    existing.prepareState = 'idle';
    existing.progressPercent = 0;
    existing.stageText = '已中止初始化，可重新初始化或切换其他服务';
    existing.logLines.push('[CANCEL] 已中止当前 Studio 初始化任务');
    if (existing.logLines.length > 80) {
      existing.logLines = existing.logLines.slice(-80);
    }
    existing.updatedAt = new Date().toISOString();
  }
  if (options?.closeTunnel) {
    closeStudioTunnel(sessionName);
  }
}

export async function cancelPrepareRuntime(
  sessionName: string,
  options?: { closeTunnel?: boolean },
): Promise<StudioRuntimeSnapshot> {
  if (!SESSION_NAME_REGEX.test(sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }
  cancelPrepareRuntimeInternal(sessionName, options);
  return getRuntimeSnapshot(sessionName);
}

export async function startPrepareRuntime(
  input: StudioRuntimePrepareRequest,
): Promise<StudioRuntimeSnapshot> {
  if (!SESSION_NAME_REGEX.test(input.sessionName)) {
    throw new ColabAdapterError('INVALID_INPUT', '非法的实例会话名称');
  }
  const envCfg = getServerEnv();
  const store = getRuntimeStore();

  // Always cancel any conflicting deployment on other domains (e.g. LLM/llama-server)
  cancelOtherDeploymentsForSession('studio', input.sessionName);

  const existing = store.prepares.get(input.sessionName);
  if (
    existing &&
    existing.prepareState === 'preparing' &&
    !input.force &&
    existing.modelId === input.modelId
  ) {
    return getRuntimeSnapshot(input.sessionName);
  }
  if (existing) {
    existing.settled = true;
    terminatePrepareState(existing);
  }
  // Close any stale tunnel pointing at the previous/dying ComfyUI instance.
  closeStudioTunnel(input.sessionName);

  const state: PrepareJobState = {
    sessionName: input.sessionName,
    modelId: input.modelId,
    gpuModel: input.gpuModel ?? null,
    useDriveCache: input.useDriveCache,
    prepareState: 'preparing',
    stageText: '正在准备执行环境…',
    progressPercent: 5,
    logLines: [
      `[STUDIO] 启动实例 ${input.sessionName} 的 ${input.modelId === 'qwen-image-edit-2511' ? 'Qwen-Image-Edit-2511' : input.modelId === 'minimax-h3-image' ? 'MiniMax-H3-Image' : 'MiniMax-H3'} 运行时初始化`,
    ],
    child: null,
    mockTimer: null,
    killTimer: null,
    exitSettleTimer: null,
    connectionLostTimer: null,
    settled: false,
    tempScriptPath: null,
    updatedAt: new Date().toISOString(),
  };
  store.prepares.set(input.sessionName, state);

  if (envCfg.cliMode === 'mock') {
    if (input.useDriveCache) {
      markSessionDriveMounted(input.sessionName, true);
    }
    const modelLabel =
      input.modelId === 'qwen-image-edit-2511'
        ? 'Qwen-Image-Edit-2511'
        : input.modelId === 'minimax-h3-image'
          ? 'MiniMax-H3-Image'
          : 'MiniMax-H3';
    const stages = [
      { pct: 20, msg: '==> 1/5 检查 GPU 与磁盘状态 (Mock A100)' },
      { pct: 40, msg: '==> 2/5 校验权重存储模式' },
      { pct: 60, msg: `==> 3/5 安装 ComfyUI 与 ${modelLabel} 节点组件` },
      { pct: 80, msg: '==> 4/5 跳过重复下载（Mock 已缓存量化权重）' },
      { pct: 100, msg: '==> 5/5 ComfyUI 已就绪' },
    ];
    let idx = 0;
    state.mockTimer = setInterval(() => {
      if (state.settled || store.prepares.get(input.sessionName) !== state) {
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
        return;
      }
      if (idx >= stages.length) {
        if (state.mockTimer) {
          clearInterval(state.mockTimer);
          state.mockTimer = null;
        }
        state.settled = true;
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
        state.settled = true;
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

  let child: ChildProcess;
  try {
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

    child = spawn(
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
  } catch (err) {
    state.prepareState = 'error';
    state.stageText =
      err instanceof Error ? redactSensitiveText(err.message) : '启动环境部署失败';
    state.updatedAt = new Date().toISOString();
    if (state.tempScriptPath) {
      void fs.rm(state.tempScriptPath, { force: true }).catch(() => undefined);
      state.tempScriptPath = null;
    }
    throw err;
  }

  const isCurrent = () => store.prepares.get(input.sessionName) === state;

  const finalizeClose = (code: number | null) => {
    if (state.settled || !isCurrent()) return;
    state.settled = true;
    if (state.exitSettleTimer) {
      clearTimeout(state.exitSettleTimer);
      state.exitSettleTimer = null;
    }
    if (state.connectionLostTimer) {
      clearTimeout(state.connectionLostTimer);
      state.connectionLostTimer = null;
    }
    if (state.killTimer) {
      clearTimeout(state.killTimer);
      state.killTimer = null;
    }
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
          if (!isCurrent()) return;
          state.prepareState = tunnel.comfyReady ? 'ready' : 'error';
          state.progressPercent = tunnel.comfyReady ? 100 : 95;
          state.stageText = tunnel.comfyReady
            ? 'ComfyUI 与本地隧道已就绪'
            : 'SSH 隧道已连通，但未检测到 ComfyUI /system_stats';
          state.updatedAt = new Date().toISOString();
        })
        .catch((err) => {
          if (!isCurrent()) return;
          state.prepareState = 'error';
          if (err instanceof ColabAdapterError && err.details) {
            const redactedLines = redactSensitiveText(err.details)
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean);
            for (const line of redactedLines) {
              state.logLines.push(`[TUNNEL] ${line}`);
            }
            if (state.logLines.length > 80) {
              state.logLines = state.logLines.slice(-80);
            }
            const firstLine = redactedLines[0];
            state.stageText = firstLine
              ? `${redactSensitiveText(err.message)}：${firstLine}`
              : redactSensitiveText(err.message);
          } else {
            state.stageText =
              err instanceof Error
                ? redactSensitiveText(err.message)
                : '建立隧道失败';
          }
          state.updatedAt = new Date().toISOString();
        });
    } else {
      const fatalLine = [...state.logLines]
        .slice(-10)
        .reverse()
        .find((l) => /RuntimeError:|\[ERROR\]|Traceback|Connection was lost/i.test(l));
      state.prepareState = 'error';
      state.stageText = fatalLine
        ? `部署脚本退出异常（code=${code ?? 'unknown'}）：${fatalLine.slice(0, 140)}`
        : `部署脚本退出异常（code=${code ?? 'unknown'}）`;
      state.updatedAt = new Date().toISOString();
    }
  };

  const stdoutDecoder = new StringDecoder('utf8');
  const stderrDecoder = new StringDecoder('utf8');
  let stdoutLineBuf = '';
  let stderrLineBuf = '';

  const flushStream = (decoded: string, isStdout: boolean, flushAll = false) => {
    let buffer = (isStdout ? stdoutLineBuf : stderrLineBuf) + decoded;
    const parts = buffer.split(/\r?\n/);
    buffer = flushAll ? '' : (parts.pop() ?? '');
    if (isStdout) {
      stdoutLineBuf = buffer;
    } else {
      stderrLineBuf = buffer;
    }
    const complete = parts.filter(Boolean).join('\n');
    if (complete) {
      appendLogLines(state, complete);
    }
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    if (!isCurrent()) return;
    flushStream(stdoutDecoder.write(chunk), true);
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    if (!isCurrent()) return;
    flushStream(stderrDecoder.write(chunk), false);
  });

  child.on('error', (err) => {
    if (state.settled || !isCurrent()) return;
    state.settled = true;
    state.prepareState = 'error';
    state.stageText = redactSensitiveText(err.message);
    state.updatedAt = new Date().toISOString();
    terminatePrepareState(state);
  });

  child.on('exit', (code) => {
    if (state.settled || !isCurrent()) return;
    state.exitSettleTimer = setTimeout(() => {
      if (!isCurrent()) return;
      flushStream(stdoutDecoder.end(), true, true);
      flushStream(stderrDecoder.end(), false, true);
      finalizeClose(code);
    }, 1_500);
    state.exitSettleTimer.unref();
  });

  child.on('close', (code) => {
    flushStream(stdoutDecoder.end(), true, true);
    flushStream(stderrDecoder.end(), false, true);
    finalizeClose(code);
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
      const videoFiles = resolveMiniMaxH3Files(prep?.gpuModel ?? 'A100', {
        ...DEFAULT_MINIMAX_H3_DEPLOYMENT,
        enableCharacterSwapLora: true,
      });
      const imageFiles = resolveMiniMaxH3ImageFiles(prep?.gpuModel ?? 'A100');
      const qwenFiles = resolveQwenEdit2511Files(prep?.gpuModel ?? 'L4');
      const allFiles = [...videoFiles, ...imageFiles, ...qwenFiles];
      const uniq = (arr: string[]) => Array.from(new Set(arr));
      availableModels = {
        unets: uniq(
          allFiles
            .filter((f) => f.comfySubdir === 'diffusion_models')
            .map((f) => f.filename),
        ),
        clips: uniq(
          allFiles
            .filter((f) => f.comfySubdir === 'text_encoders')
            .map((f) => f.filename),
        ),
        vaes: uniq(
          allFiles
            .filter((f) => f.comfySubdir === 'vae')
            .map((f) => f.filename),
        ),
        loras: uniq(
          allFiles
            .filter((f) => f.comfySubdir === 'loras')
            .map((f) => f.filename),
        ),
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

  if (prepareState === 'idle' && comfyReady) {
    prepareState = 'ready';
    stageText =
      envCfg.cliMode === 'mock'
        ? 'ComfyUI 与本地隧道已就绪（Mock）'
        : 'ComfyUI 与本地隧道已就绪';
    progressPercent = 100;
  }

  return {
    sessionName: normalized,
    preparedModelId: prep?.modelId ?? null,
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
    prep.settled = true;
    terminatePrepareState(prep);
    store.prepares.delete(sessionName);
  }
}
