import { type GpuModel, SESSION_NAME_REGEX } from '@/lib/schemas/common';
import {
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  type MiniMaxH3DeploymentConfig,
  type DriveCacheMode,
  type MiniMaxH3TurboMode,
  type MiniMaxH3Workflow,
} from '@/lib/schemas/deployment';

export const MINIMAX_H3_HF_REPO = 'Comfy-Org/MiniMax-H3';
export const MINIMAX_H3_UPSTREAM_REPO = 'MiniMaxAI/MiniMax-H3';
export const MINIMAX_H3_CHARACTER_SWAP_LORA_REPO =
  'Simzy/MiniMax-H3-Character-Swap-LoRA';
export const MINIMAX_H3_CHARACTER_SWAP_LORA_FILENAME =
  'h3_character_swap_v1.5.safetensors';

export interface MiniMaxH3CommunityRef {
  name: string;
  url: string;
  role: string;
}

export const MINIMAX_H3_COMMUNITY_REFS: readonly MiniMaxH3CommunityRef[] = [
  {
    name: 'Comfy-Org/MiniMax-H3',
    url: 'https://huggingface.co/Comfy-Org/MiniMax-H3',
    role: '官方适配 ComfyUI 的按子目录量化分包权重（FP8 / INT8 ConvRot / W6A8 / NVFP4 / Turbo LoRA）',
  },
  {
    name: 'MiniMaxAI/MiniMax-H3',
    url: 'https://huggingface.co/MiniMaxAI/MiniMax-H3',
    role: 'MiniMax 官方上游 Omni-Modal 音视频基础模型仓库',
  },
  {
    name: 'dseditor/minimax-h3-colab',
    url: 'https://github.com/dseditor/minimax-h3-colab',
    role: '面向 Colab L4 显存优化的 ComfyUI 社区 Notebook 方案',
  },
  {
    name: 'joker124zx/minimax-h3-qwen-comfyui-colab',
    url: 'https://github.com/joker124zx/minimax-h3-qwen-comfyui-colab',
    role: '集成 T2V / I2V / Ref2V 多工作流的 Colab 一体化工作台',
  },
  {
    name: 'ai-is-in-wonderland/colab-minimax-h3',
    url: 'https://github.com/ai-is-in-wonderland/colab-minimax-h3',
    role: '面向 G4 Blackwell 与 A100 高显存环境的 Colab 部署脚本参考',
  },
  {
    name: 'Simzy/MiniMax-H3-Character-Swap-LoRA',
    url: 'https://huggingface.co/Simzy/MiniMax-H3-Character-Swap-LoRA',
    role: '社区 Ref2VA 视频换人 LoRA（基于 H3-Character-Swap-v1 训练，支持参考视频动作复用 + 角色替换）',
  },
] as const;

export type MiniMaxH3GpuTier =
  | 'recommended'
  | 'optimal'
  | 'balanced'
  | 'budget'
  | 'not-recommended';

export interface MiniMaxH3GpuProfile {
  gpuModel: GpuModel;
  label: string;
  vramLabel: string;
  architecture: string;
  tier: MiniMaxH3GpuTier;
  badge: string;
  recommendedHighMem: boolean;
  supportsHighMem: boolean;
  recommendedDriveMode: DriveCacheMode;
  launchVramFlag: '--highvram' | '--lowvram' | null;
  estimatedDiskGb: string;
  ditPrecision: string;
  textEncoderPrecision: string;
  videoVaeVariant: string;
  notes: string;
  warning?: string;
}

export const MINIMAX_H3_GPU_PROFILES: readonly MiniMaxH3GpuProfile[] = [
  {
    gpuModel: 'G4',
    label: 'G4 · RTX PRO 6000',
    vramLabel: '96 GB GDDR7',
    architecture: 'Blackwell',
    tier: 'recommended',
    badge: '最推荐 · 96GB Blackwell',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'drive-symlink',
    launchVramFlag: '--highvram',
    estimatedDiskGb: '~44 GB',
    ditPrecision: 'Pruned FP8 Scaled',
    textEncoderPrecision: 'Qwen3-VL 32B INT8 ConvRot',
    videoVaeVariant: 'Video VAE FP16 + Audio VAE FP32',
    notes:
      '96GB 显存可一次性常驻全套模型，支持 768p–1080p 与长片段，原生 Blackwell Tensor Core 跑 FP8 吞吐极高。',
  },
  {
    gpuModel: 'H100',
    label: 'H100 · SXM / PCIe',
    vramLabel: '80 GB HBM3',
    architecture: 'Hopper',
    tier: 'optimal',
    badge: '顶配算力 · 80GB HBM3',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'drive-symlink',
    launchVramFlag: null,
    estimatedDiskGb: '~44 GB',
    ditPrecision: 'Pruned FP8 Scaled',
    textEncoderPrecision: 'Qwen3-VL 32B INT8 ConvRot',
    videoVaeVariant: 'Video VAE FP16 + Audio VAE FP32',
    notes:
      '80GB HBM3 显存带宽充裕，结合 Hopper 原生 FP8 Tensor Core 可高速稳定生成高清视频与原生立体声。',
  },
  {
    gpuModel: 'A100',
    label: 'A100 · 40/80 GB',
    vramLabel: '40 GB / 80 GB HBM2e',
    architecture: 'Ampere',
    tier: 'balanced',
    badge: '稳健主力 · 需 High-RAM',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'nvme-sync',
    launchVramFlag: null,
    estimatedDiskGb: '~39 GB',
    ditPrecision: 'Pruned INT8 ConvRot',
    textEncoderPrecision: 'Qwen3-VL 32B NVFP4 AWQ',
    videoVaeVariant: 'Video VAE FP16 + Audio VAE FP32',
    notes:
      'Colab 40GB A100 建议搭配 High-RAM 与 Pruned INT8 ConvRot；NVFP4 AWQ 文本编码器不依赖 Blackwell 硬件即可大幅省显存。',
  },
  {
    gpuModel: 'L4',
    label: 'L4 · 24 GB',
    vramLabel: '24 GB GDDR6',
    architecture: 'Ada Lovelace',
    tier: 'budget',
    badge: '低配可行 · 极限量化',
    recommendedHighMem: false,
    supportsHighMem: false,
    recommendedDriveMode: 'nvme-sync',
    launchVramFlag: '--lowvram',
    estimatedDiskGb: '~35 GB',
    ditPrecision: 'Pruned W6A8',
    textEncoderPrecision: 'Qwen3-VL 32B NVFP4 AWQ',
    videoVaeVariant: 'Video VAE INT8 ConvRot + Audio VAE FP32',
    notes:
      '单内存规格实例，需启用 --lowvram 动态换页，强烈建议将 Drive 权重先 rsync 到本地 NVMe 防止 FUSE I/O 卡死。',
  },
  {
    gpuModel: 'T4',
    label: 'T4 · 16 GB',
    vramLabel: '16 GB GDDR6',
    architecture: 'Turing',
    tier: 'not-recommended',
    badge: '不推荐 · 极易 OOM',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'nvme-sync',
    launchVramFlag: '--lowvram',
    estimatedDiskGb: '~35 GB',
    ditPrecision: 'Pruned W6A8（极限尝试）',
    textEncoderPrecision: 'Qwen3-VL 32B NVFP4 AWQ',
    videoVaeVariant: 'Video VAE INT8 ConvRot + Audio VAE FP32',
    notes: '16GB 显存难以容纳 33B DiT + 32B 文本编码器，仅作参数展示。',
    warning:
      'T4（16GB Turing）缺少原生 BF16/FP8 与 FlashAttention-2，运行 MiniMax-H3 极易显存溢出或单段耗时超过 30 分钟；强烈建议切换为 L4、A100、H100 或 G4。',
  },
] as const;

export function getMiniMaxH3GpuProfile(
  gpuModel?: string | null,
): MiniMaxH3GpuProfile {
  const upper = gpuModel?.trim().toUpperCase();
  return (
    MINIMAX_H3_GPU_PROFILES.find((profile) => profile.gpuModel === upper) ??
    MINIMAX_H3_GPU_PROFILES[0]
  );
}

export interface MiniMaxH3WeightFile {
  repoId: string;
  hfPath: string;
  comfySubdir: 'diffusion_models' | 'text_encoders' | 'vae' | 'loras';
  filename: string;
  role: string;
  note: string;
  fallbackPattern?: string;
}

function resolveDitFilename(
  gpuModel: GpuModel,
  workflow: MiniMaxH3Workflow,
): { filename: string; note: string } {
  if (gpuModel === 'G4' || gpuModel === 'H100') {
    return {
      filename: `minimax_h3_${workflow}_pruned_fp8_scaled.safetensors`,
      note: 'Pruned FP8 Scaled：适配 Blackwell/Hopper 原生 FP8 Tensor Core，高画质兼顾低显存',
    };
  }
  if (gpuModel === 'A100') {
    return {
      filename: `minimax_h3_${workflow}_pruned_int8_convrot.safetensors`,
      note: 'Pruned INT8 ConvRot：Ampere A100 40GB/80GB 稳健主力精度',
    };
  }
  return {
    filename: `minimax_h3_${workflow}_pruned_w6a8.safetensors`,
    note: 'Pruned W6A8：面向 24GB 及以下显存的极限量化主干权重',
  };
}

function resolveTurboLora(
  workflow: MiniMaxH3Workflow,
  turboMode: MiniMaxH3TurboMode,
): MiniMaxH3WeightFile | null {
  if (turboMode === 'base-30step') {
    return null;
  }

  if (workflow === 'ref2va') {
    return {
      repoId: MINIMAX_H3_HF_REPO,
      hfPath: 'loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors',
      comfySubdir: 'loras',
      filename: 'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors',
      role: 'Ref2VA Turbo LoRA',
      note:
        turboMode === 'turbo-8step'
          ? 'Comfy-Org 当前 Ref2V Turbo 提供 4-step v0.1，可将参考一致性生成压缩到 4–8 步'
          : '4-step Ref2V 极速蒸馏权重，大幅缩短参考视频采样耗时',
    };
  }

  if (turboMode === 'turbo-4step') {
    return {
      repoId: MINIMAX_H3_HF_REPO,
      hfPath:
        'loras/minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors',
      comfySubdir: 'loras',
      filename:
        'minimax_h3_fl2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors',
      role: 'FL2VA 4-Step Turbo LoRA',
      note: '768p 4 步极速蒸馏 LoRA（约 4x–5x 提速，适合快速预览与动态试错）',
    };
  }

  return {
    repoId: MINIMAX_H3_HF_REPO,
    hfPath: 'loras/minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors',
    comfySubdir: 'loras',
    filename: 'minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors',
    role: 'FL2VA 8-Step Turbo LoRA',
    note: '推荐平衡方案：将 30 步采样压至 8 步，兼顾运动连贯性与 2x–3x 加速',
  };
}

export function resolveMiniMaxH3Files(
  gpuModel?: string | null,
  config: MiniMaxH3DeploymentConfig = DEFAULT_MINIMAX_H3_DEPLOYMENT,
): MiniMaxH3WeightFile[] {
  const profile = getMiniMaxH3GpuProfile(gpuModel);
  const dit = resolveDitFilename(profile.gpuModel, config.workflow);

  const textEncoderFilename =
    profile.gpuModel === 'G4' || profile.gpuModel === 'H100'
      ? 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors'
      : 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors';

  const textEncoderNote =
    profile.gpuModel === 'G4' || profile.gpuModel === 'H100'
      ? 'INT8 ConvRot 保留更完整语义指令理解（80GB+ 显存适用）'
      : 'NVFP4 AWQ 量化文本编码器：无需 Blackwell 显卡即可运行，显著降低 32B 编码器峰值显存';

  const videoVaeFilename =
    profile.gpuModel === 'L4' || profile.gpuModel === 'T4'
      ? 'minimax_h3_video_vae_int8_convrot.safetensors'
      : 'minimax_h3_video_vae_fp16.safetensors';

  const files: MiniMaxH3WeightFile[] = [
    {
      repoId: MINIMAX_H3_HF_REPO,
      hfPath: `diffusion_models/${dit.filename}`,
      comfySubdir: 'diffusion_models',
      filename: dit.filename,
      role: `${config.workflow.toUpperCase()} DiT 主干`,
      note: dit.note,
    },
    {
      repoId: MINIMAX_H3_HF_REPO,
      hfPath: `text_encoders/${textEncoderFilename}`,
      comfySubdir: 'text_encoders',
      filename: textEncoderFilename,
      role: 'Qwen3-VL 32B 文本/视觉编码器',
      note: textEncoderNote,
    },
    {
      repoId: MINIMAX_H3_HF_REPO,
      hfPath: `vae/${videoVaeFilename}`,
      comfySubdir: 'vae',
      filename: videoVaeFilename,
      role: 'Video VAE',
      note:
        videoVaeFilename.includes('int8')
          ? 'INT8 轻量 Video VAE，缓解 24GB 显存解码峰值'
          : 'FP16 高保真视频潜空间解码器',
    },
    {
      repoId: MINIMAX_H3_HF_REPO,
      hfPath: 'vae/minimax_h3_audio_vae_fp32.safetensors',
      comfySubdir: 'vae',
      filename: 'minimax_h3_audio_vae_fp32.safetensors',
      role: 'Audio VAE（FP32）',
      note: '必须保持 FP32 精度解码 32kHz 原生立体声，避免音频失真或底噪',
    },
  ];

  const lora = resolveTurboLora(config.workflow, config.turboMode);
  if (lora) {
    files.push(lora);
  }

  if (config.enableCharacterSwapLora) {
    files.push({
      repoId: MINIMAX_H3_CHARACTER_SWAP_LORA_REPO,
      hfPath: MINIMAX_H3_CHARACTER_SWAP_LORA_FILENAME,
      comfySubdir: 'loras',
      filename: MINIMAX_H3_CHARACTER_SWAP_LORA_FILENAME,
      role: 'Ref2VA 视频换人 LoRA',
      note: '社区 Ref2VA 视频换人 LoRA（仅用于 MiniMax-H3 视频 Ref2VA，建议 strength 1.0，配合 <Video 1> + <Picture 1> 使用）',
      fallbackPattern: 'character_swap.*\\.safetensors$',
    });
  }

  return files;
}

export interface MiniMaxH3AccelerationAdvice {
  id: string;
  title: string;
  impactBadge: string;
  status: 'enabled' | 'optional' | 'warning';
  detail: string;
  pitfall?: string;
}

export function getMiniMaxH3AccelerationAdvice(
  gpuModel?: string | null,
  config: MiniMaxH3DeploymentConfig = DEFAULT_MINIMAX_H3_DEPLOYMENT,
): MiniMaxH3AccelerationAdvice[] {
  const profile = getMiniMaxH3GpuProfile(gpuModel);

  return [
    {
      id: 'turbo-lora',
      title: 'Turbo 步数蒸馏 LoRA',
      impactBadge:
        config.turboMode === 'turbo-4step'
          ? '4 步 · 4x–5x 提速'
          : config.turboMode === 'turbo-8step'
            ? '8 步 · 2x–3x 提速'
            : '原版 30 步 · 未启用',
      status: config.turboMode === 'base-30step' ? 'optional' : 'enabled',
      detail:
        'MiniMax-H3 原生采样通常需要 25–50 步；挂载 Comfy-Org Turbo LoRA 可将采样步数降至 8 步（质量/速度最佳平衡）或 4 步（快速预览）。',
      pitfall:
        config.turboMode === 'turbo-4step' && config.enableAdaptiveCache
          ? '4 步模式本身去噪步数极少，建议在工作流中调低 AdaptiveCache 阈值或仅在 8+ 步时启用，避免细节损失。'
          : undefined,
    },
    {
      id: 'scoped-sage-attention',
      title: '节点级 Scoped SageAttention（防白噪音规范）',
      impactBadge:
        config.attentionMode === 'scoped-sage'
          ? '已启用 · Attention 提速 ~30%'
          : '使用 PyTorch SDPA',
      status:
        config.attentionMode === 'scoped-sage' ? 'enabled' : 'optional',
      detail:
        '通过 KJNodes 或 MiniMax Sage Attention Patch 节点仅作用于 DiT 注意力层，在几乎零画质损失下将注意力耗时降低约 30%。',
      pitfall:
        '重要避坑：严禁在 ComfyUI 全局启动参数中开启全局 SageAttention 开关（长音视频联合序列会被量化核破坏，导致画面与音频出现纯雪花/白噪音）。本模板默认只生成节点级环境支持，绝不注入全局开关。',
    },
    {
      id: 'feature-clip-cache',
      title: 'AdaptiveCache + 32B CLIP 条件缓存',
      impactBadge:
        config.enableAdaptiveCache || config.enableClipCache
          ? '已开启 · 约 1.5x–2x 综合提速'
          : '未启用',
      status:
        config.enableAdaptiveCache || config.enableClipCache
          ? 'enabled'
          : 'optional',
      detail:
        'AdaptiveCache/FirstBlockCache 复用相邻去噪步中变化极小的特征图；CLIPCached 缓存 Qwen3-VL 32B 编码结果，改种子或调参时无需重复跑文本/视觉编码。',
    },
    {
      id: 'quantization-pairing',
      title: `显卡自适应量化组合（${profile.gpuModel}）`,
      impactBadge: `${profile.ditPrecision} + ${profile.vramLabel}`,
      status: profile.tier === 'not-recommended' ? 'warning' : 'enabled',
      detail: `当前匹配 ${profile.ditPrecision} + ${profile.textEncoderPrecision} + ${profile.videoVaeVariant}。其中 NVFP4 AWQ 文本编码器可在非 Blackwell 显卡上运行，而 Audio VAE 始终维持 FP32 保真。`,
      pitfall: profile.warning,
    },
    {
      id: 'drive-io-and-compile',
      title: 'Drive FUSE 缓存策略与 torch.compile / hf_transfer',
      impactBadge:
        config.driveCacheMode === 'nvme-sync'
          ? 'NVMe 本地暂存 · 防掉速'
          : 'Drive 软链直连',
      status: 'enabled',
      detail:
        config.driveCacheMode === 'nvme-sync'
          ? '首次会检测 Google Drive 中是否已存在权重并跳过重复下载，再通过 rsync 同步到 VM 本地 NVMe（/content/cache），消除 Dynamic VRAM 频繁换页时的 Drive FUSE 延迟瓶颈。'
          : '权重持久化在 Google Drive，通过 extra_model_paths.yaml 直接映射进 ComfyUI，适合 G4/H100 全显存常驻场景（无需等待二次复制）。',
      pitfall: config.enableTorchCompile
        ? 'torch.compile 会带来约 1–2 分钟首轮图编译耗时，适合同一分辨率下连续批量生成多条视频。'
        : undefined,
    },
  ];
}

export function generateMiniMaxH3PythonScript(
  gpuModel?: string | null,
  config: MiniMaxH3DeploymentConfig = DEFAULT_MINIMAX_H3_DEPLOYMENT,
): string {
  const profile = getMiniMaxH3GpuProfile(gpuModel);
  const files = resolveMiniMaxH3Files(profile.gpuModel, config);

  const filesJson = JSON.stringify(
    files.map((item) => ({
      repo_id: item.repoId,
      hf_path: item.hfPath,
      comfy_subdir: item.comfySubdir,
      filename: item.filename,
      role: item.role,
      fallback_pattern: item.fallbackPattern ?? null,
    })),
    null,
    4,
  );

  const launchFlags = ['--listen', '127.0.0.1', '--port', '8188'];
  if (profile.launchVramFlag) {
    launchFlags.push(profile.launchVramFlag);
  }
  launchFlags.push(
    '--extra-model-paths-config',
    '/content/extra_model_paths.yaml',
  );

  const activeModelBaseDir =
    config.driveCacheMode === 'nvme-sync'
      ? '/content/cache/minimax-h3'
      : config.driveModelDir;

  return `#!/usr/bin/env python3
"""
MiniMax-H3 + ComfyUI 自动部署脚本（由 colab-dashboard 生成）
- 目标显卡档位: ${profile.gpuModel} (${profile.vramLabel}, ${profile.ditPrecision})
- 工作流模式: ${config.workflow.toUpperCase()} | 加速模式: ${config.turboMode} | Attention: ${config.attentionMode}
- 权重持久化目录 (Google Drive): ${config.driveModelDir}
- 缓存读取策略: ${config.driveCacheMode}
"""

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}
ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}
DRIVE_CACHE_MODE = ${JSON.stringify(config.driveCacheMode)}
COMFY_DIR = "/content/ComfyUI"
ATTENTION_MODE = ${JSON.stringify(config.attentionMode)}
ENABLE_ADAPTIVE_CACHE = ${config.enableAdaptiveCache ? 'True' : 'False'}
ENABLE_CLIP_CACHE = ${config.enableClipCache ? 'True' : 'False'}
ENABLE_TORCH_COMPILE = ${config.enableTorchCompile ? 'True' : 'False'}
ENABLE_HF_TRANSFER = ${config.enableHfTransfer ? 'True' : 'False'}
EXPOSURE_MODE = ${JSON.stringify(config.exposureMode)}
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
    run(["nvidia-smi"], check=False)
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
    print(
        f"[DISK] /content total={total // (1024**3)}GB free={free // (1024**3)}GB",
        flush=True,
    )


def ensure_drive_mounted():
    print("==> 2/5 检查 Google Drive 挂载状态", flush=True)
    mydrive = Path("/content/drive/MyDrive")
    if mydrive.exists():
        print(f"[OK] Google Drive 已挂载: {mydrive}", flush=True)
        return

    try:
        from google.colab import drive  # type: ignore

        print("[INFO] 正在尝试通过 google.colab.drive 挂载...", flush=True)
        drive.mount("/content/drive")
    except Exception as exc:
        print(
            "[ERROR] 未检测到 /content/drive/MyDrive。"
            "请先在本地终端执行: colab drivemount -s <你的会话名> /content/drive",
            file=sys.stderr,
        )
        print(f"[DETAIL] {exc}", file=sys.stderr)
        sys.exit(1)

    if not mydrive.exists():
        print("[ERROR] /content/drive/MyDrive 仍不可用，已中止。", file=sys.stderr)
        sys.exit(1)


def install_comfyui_and_nodes():
    print("==> 3/5 安装 ComfyUI 与 MiniMax-H3 加速组件", flush=True)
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
        run(["git", "-C", COMFY_DIR, "pull", "--ff-only"], check=False)

    pip_cmd = [sys.executable, "-m", "pip", "install", "-q", "-U"]
    pkgs = ["huggingface_hub", "safetensors", "accelerate"]
    if ENABLE_HF_TRANSFER:
        pkgs.append("hf_transfer")
    run(pip_cmd + pkgs)

    req_file = Path(COMFY_DIR) / "requirements.txt"
    if req_file.exists():
        run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req_file)])

    custom_nodes_dir = Path(COMFY_DIR) / "custom_nodes"
    custom_nodes_dir.mkdir(parents=True, exist_ok=True)

    # 必备：KJNodes（用于节点级 Scoped SageAttention 与显存管理）
    kj_dir = custom_nodes_dir / "ComfyUI-KJNodes"
    if not kj_dir.exists():
        run(["git", "clone", "--depth", "1", "https://github.com/kijai/ComfyUI-KJNodes.git", str(kj_dir)], check=False)
    kj_req = kj_dir / "requirements.txt"
    if kj_req.exists():
        run([sys.executable, "-m", "pip", "install", "-q", "-r", str(kj_req)], check=False)

    # 可选加速节点：TeaCache / AdaptiveCache（若仓库暂不可达则自动跳过，不阻断主部署）
    if ENABLE_ADAPTIVE_CACHE:
        teacache_dir = custom_nodes_dir / "ComfyUI-TeaCache"
        if not teacache_dir.exists():
            run(["git", "clone", "--depth", "1", "https://github.com/welltop-cn/ComfyUI-TeaCache.git", str(teacache_dir)], check=False)

    if ENABLE_CLIP_CACHE:
        print(
            "[INFO] 已开启 CLIP 条件缓存建议：请在 ComfyUI 工作流中使用 KJNodes 条件缓存或 SaveConditioning 复用 32B Qwen3-VL 输出",
            flush=True,
        )

    if ATTENTION_MODE == "scoped-sage":
        print(
            "[INFO] 安装节点级 SageAttention 支持（严格禁用全局启动开关，避免音视频雪花噪声）",
            flush=True,
        )
        run([sys.executable, "-m", "pip", "install", "-q", "triton", "sageattention"], check=False)


def sync_weights_with_drive():
    print("==> 4/5 校验 Google Drive 权重缓存（存在则跳过下载）", flush=True)
    if ENABLE_HF_TRANSFER:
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
            print(
                f"[SKIP cached in Drive] {entry['role']}: {target_file} ({size_gb:.2f} GB)",
                flush=True,
            )
            continue

        print(
            f"[DOWNLOAD -> Drive] {entry['role']}: {entry['repo_id']}/{entry['hf_path']}",
            flush=True,
        )

        try:
            downloaded_path = hf_hub_download(
                repo_id=entry["repo_id"],
                filename=entry["hf_path"],
                local_dir=str(raw_stage_dir),
                local_dir_use_symlinks=False,
            )
        except Exception as first_exc:
            pat = entry.get("fallback_pattern")
            if not pat:
                raise first_exc
            hits = [
                f
                for f in HfApi().list_repo_files(entry["repo_id"])
                if re.search(pat, f, re.IGNORECASE)
            ]
            if not hits:
                raise first_exc
            print(f"[FALLBACK HIT] {entry['repo_id']}/{hits[0]}", flush=True)
            downloaded_path = hf_hub_download(
                repo_id=entry["repo_id"],
                filename=hits[0],
                local_dir=str(raw_stage_dir),
                local_dir_use_symlinks=False,
            )

        dl_path = Path(downloaded_path)
        if dl_path.resolve() != target_file.resolve():
            shutil.move(str(dl_path), str(target_file))
        print(f"[SAVED] {target_file}", flush=True)

    shutil.rmtree(raw_stage_dir, ignore_errors=True)

    if DRIVE_CACHE_MODE == "nvme-sync":
        print(
            f"[SYNC] 正在将 Drive 权重同步至本地 NVMe 暂存目录 {ACTIVE_MODEL_DIR}（消除 FUSE 换页瓶颈）...",
            flush=True,
        )
        Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)
        run(["rsync", "-ah", "--info=progress2", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"])
    else:
        print(f"[MAP] 直接映射 Google Drive 权重目录: {ACTIVE_MODEL_DIR}", flush=True)

    yaml_content = f"""colab_drive_minimax_h3:
  base_path: {ACTIVE_MODEL_DIR}
  diffusion_models: diffusion_models
  text_encoders: text_encoders
  vae: vae
  loras: loras
"""
    Path("/content/extra_model_paths.yaml").write_text(yaml_content, encoding="utf-8")
    print("[OK] 已写入 /content/extra_model_paths.yaml", flush=True)


def launch_comfyui():
    print("==> 5/5 启动 ComfyUI 服务", flush=True)
    # 重要：此处绝不附加全局 SageAttention CLI 标志；所有加速均在工作流节点层按需启用
    stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")

    cmd_str = " ".join([sys.executable, f"{COMFY_DIR}/main.py"] + LAUNCH_FLAGS)
    compile_env = "export TORCHINDUCTOR_CACHE_DIR=/content/cache/torch_compile\\n" if ENABLE_TORCH_COMPILE else ""
    script_text = f"""#!/usr/bin/env bash
set -euo pipefail
{compile_env}cd {COMFY_DIR}
exec {cmd_str}
"""
    starter_path = Path("/content/start_comfyui_minimax_h3.sh")
    starter_path.write_text(script_text, encoding="utf-8")
    starter_path.chmod(0o755)

    log_file = open("/content/comfyui.log", "w", encoding="utf-8")
    subprocess.Popen(
        [str(starter_path)],
        stdout=log_file,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    time.sleep(3)
    print("[READY] ComfyUI 已在后台启动，日志路径: /content/comfyui.log", flush=True)

    if EXPOSURE_MODE == "cloudflared":
        run(
            [
                "bash",
                "-c",
                "command -v cloudflared >/dev/null || (curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared)",
            ],
            check=False,
        )
        cf_log = open("/content/cloudflared.log", "w", encoding="utf-8")
        subprocess.Popen(
            ["cloudflared", "tunnel", "--url", "http://127.0.0.1:8188"],
            stdout=cf_log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        time.sleep(4)
        print("[TUNNEL] Cloudflared 隧道已启动，请查看 /content/cloudflared.log 获取公网地址", flush=True)
    else:
        print("[ACCESS] 请在本地终端通过 SSH 隧道转发 http://127.0.0.1:8188 访问 ComfyUI", flush=True)


if __name__ == "__main__":
    check_gpu()
    ensure_drive_mounted()
    install_comfyui_and_nodes()
    sync_weights_with_drive()
    launch_comfyui()
`;
}

export function generateMiniMaxH3Notebook(
  gpuModel?: string | null,
  config: MiniMaxH3DeploymentConfig = DEFAULT_MINIMAX_H3_DEPLOYMENT,
): string {
  const profile = getMiniMaxH3GpuProfile(gpuModel);
  const files = resolveMiniMaxH3Files(profile.gpuModel, config);
  const activeModelBaseDir =
    config.driveCacheMode === 'nvme-sync'
      ? '/content/cache/minimax-h3'
      : config.driveModelDir;
  const launchFlags = [
    '--listen',
    '127.0.0.1',
    '--port',
    '8188',
    ...(profile.launchVramFlag ? [profile.launchVramFlag] : []),
    '--extra-model-paths-config',
    '/content/extra_model_paths.yaml',
  ];

  const manifestJson = JSON.stringify(
    files.map((item) => ({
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

  const cell1 = [
    `# Cell 1: Mount Drive & GPU Check (${profile.gpuModel} · ${profile.vramLabel})\n`,
    'import os, shutil\n',
    'from google.colab import drive\n',
    '\n',
    '!nvidia-smi\n',
    'total, used, free = shutil.disk_usage("/content")\n',
    'print(f"/content disk free: {free // (1024**3)} GB")\n',
    'if not os.path.exists("/content/drive/MyDrive"):\n',
    '    drive.mount("/content/drive")\n',
    `DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}\n`,
    'print("Drive ready:", DRIVE_MODEL_DIR)\n',
  ];

  const cell2 = [
    '# Cell 2: Install ComfyUI & Acceleration Stack (Node-level Scoped SageAttention)\n',
    'import os, subprocess, sys\n',
    '\n',
    'if not os.path.exists("/content/ComfyUI"):\n',
    '    !git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git /content/ComfyUI\n',
    '!pip install -q -U huggingface_hub safetensors accelerate' +
      (config.enableHfTransfer ? ' hf_transfer' : '') +
      '\n',
    '!pip install -q -r /content/ComfyUI/requirements.txt\n',
    'if not os.path.exists("/content/ComfyUI/custom_nodes/ComfyUI-KJNodes"):\n',
    '    !git clone --depth 1 https://github.com/kijai/ComfyUI-KJNodes.git /content/ComfyUI/custom_nodes/ComfyUI-KJNodes\n',
    '!pip install -q -r /content/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt\n',
    ...(config.enableAdaptiveCache
      ? [
          'if not os.path.exists("/content/ComfyUI/custom_nodes/ComfyUI-TeaCache"):\n',
          '    !git clone --depth 1 https://github.com/welltop-cn/ComfyUI-TeaCache.git /content/ComfyUI/custom_nodes/ComfyUI-TeaCache\n',
        ]
      : []),
    ...(config.attentionMode === 'scoped-sage'
      ? [
          '# 仅安装节点级 SageAttention 依赖，严禁附加全局启动标志\n',
          '!pip install -q triton sageattention\n',
        ]
      : []),
  ];

  const cell3 = [
    '# Cell 3: Idempotent Drive Weight Sync & Cache Config\n',
    'import json, os, re, shutil, subprocess\n',
    'from pathlib import Path\n',
    `if ${config.enableHfTransfer ? 'True' : 'False'}:\n`,
    '    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"\n',
    '    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"\n',
    'from huggingface_hub import HfApi, hf_hub_download\n',
    '\n',
    `DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}\n`,
    `ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}\n`,
    `DRIVE_CACHE_MODE = ${JSON.stringify(config.driveCacheMode)}\n`,
    '\n',
    `MANIFEST = json.loads(${JSON.stringify(manifestJson)})\n`,
    'raw_stage_dir = Path(DRIVE_MODEL_DIR) / "_hf_stage"\n',
    'raw_stage_dir.mkdir(parents=True, exist_ok=True)\n',
    'for entry in MANIFEST:\n',
    '    target_dir = Path(DRIVE_MODEL_DIR) / entry["comfy_subdir"]\n',
    '    target_dir.mkdir(parents=True, exist_ok=True)\n',
    '    target_file = target_dir / entry["filename"]\n',
    '    if target_file.exists() and target_file.stat().st_size > 1_048_576:\n',
    '        print("[SKIP cached in Drive]", target_file)\n',
    '        continue\n',
    '    print("[DOWNLOAD -> Drive]", entry["hf_path"])\n',
    '    try:\n',
    '        dl = hf_hub_download(repo_id=entry["repo_id"], filename=entry["hf_path"], local_dir=str(raw_stage_dir), local_dir_use_symlinks=False)\n',
    '    except Exception as first_exc:\n',
    '        pat = entry.get("fallback_pattern")\n',
    '        if not pat:\n',
    '            raise first_exc\n',
    '        hits = [f for f in HfApi().list_repo_files(entry["repo_id"]) if re.search(pat, f, re.IGNORECASE)]\n',
    '        if not hits:\n',
    '            raise first_exc\n',
    '        dl = hf_hub_download(repo_id=entry["repo_id"], filename=hits[0], local_dir=str(raw_stage_dir), local_dir_use_symlinks=False)\n',
    '    dl_path = Path(dl)\n',
    '    if dl_path.resolve() != target_file.resolve():\n',
    '        shutil.move(str(dl_path), str(target_file))\n',
    'shutil.rmtree(raw_stage_dir, ignore_errors=True)\n',
    '\n',
    'if DRIVE_CACHE_MODE == "nvme-sync":\n',
    '    Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)\n',
    '    subprocess.run(["rsync", "-ah", "--info=progress2", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"], check=True)\n',
    '\n',
    'Path("/content/extra_model_paths.yaml").write_text(\n',
    '    f"colab_drive_minimax_h3:\\n  base_path: {ACTIVE_MODEL_DIR}\\n  diffusion_models: diffusion_models\\n  text_encoders: text_encoders\\n  vae: vae\\n  loras: loras\\n",\n',
    '    encoding="utf-8",\n',
    ')\n',
    '!cat /content/extra_model_paths.yaml\n',
  ];

  const cell4 = [
    '# Cell 4: Launch ComfyUI (without global SageAttention CLI flag)\n',
    'import os, subprocess, sys, time\n',
    '\n',
    `LAUNCH_FLAGS = ${JSON.stringify(launchFlags)}\n`,
    'env = os.environ.copy()\n',
    ...(config.enableTorchCompile
      ? ['env["TORCHINDUCTOR_CACHE_DIR"] = "/content/cache/torch_compile"\n']
      : []),
    'log_f = open("/content/comfyui.log", "w", encoding="utf-8")\n',
    'subprocess.Popen([sys.executable, "/content/ComfyUI/main.py"] + LAUNCH_FLAGS, cwd="/content/ComfyUI", env=env, stdout=log_f, stderr=subprocess.STDOUT, start_new_session=True)\n',
    'time.sleep(3)\n',
    '!tail -n 20 /content/comfyui.log\n',
    ...(config.exposureMode === 'cloudflared'
      ? [
          '!wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared\n',
          'subprocess.Popen(["cloudflared", "tunnel", "--url", "http://127.0.0.1:8188"], stdout=open("/content/cloudflared.log", "w"), stderr=subprocess.STDOUT, start_new_session=True)\n',
          'time.sleep(4)\n',
          '!grep -oE "https://[a-zA-Z0-9.-]+\\.trycloudflare\\.com" /content/cloudflared.log | tail -n 1\n',
        ]
      : [
          'print("本地执行 SSH 转发: ssh -N -L 8188:127.0.0.1:8188 -o \\"ProxyCommand=colab ssh --proxy-mode -s <会话名>\\" root@colab")\n',
        ]),
  ];

  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      colab: {
        provenance: [],
        gpuType: profile.gpuModel,
      },
      kernelspec: {
        display_name: 'Python 3',
        name: 'python3',
      },
      language_info: {
        name: 'python',
      },
    },
    cells: [
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: cell1,
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: cell2,
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: cell3,
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: cell4,
      },
    ],
  };

  return `${JSON.stringify(notebook, null, 2)}\n`;
}

export interface MiniMaxH3CliStep {
  step: number;
  title: string;
  command: string;
  note: string;
}

function sanitizeSessionName(sessionName?: string): string {
  const trimmed = sessionName?.trim() ?? '';
  if (SESSION_NAME_REGEX.test(trimmed)) {
    return trimmed;
  }
  return 'minimax-h3-01';
}

export function generateMiniMaxH3CliSteps(opts: {
  sessionName?: string;
  gpuModel?: string | null;
  highMem?: boolean;
  config?: MiniMaxH3DeploymentConfig;
}): MiniMaxH3CliStep[] {
  const safeSession = sanitizeSessionName(opts.sessionName);
  const profile = getMiniMaxH3GpuProfile(opts.gpuModel);
  const config = opts.config ?? DEFAULT_MINIMAX_H3_DEPLOYMENT;
  const effectiveHighMem = profile.supportsHighMem
    ? (opts.highMem ?? profile.recommendedHighMem)
    : false;

  const newCmd = [
    'colab',
    'new',
    '-s',
    safeSession,
    '--gpu',
    profile.gpuModel,
    ...(effectiveHighMem ? ['--high-mem'] : []),
  ].join(' ');

  const accessStep: MiniMaxH3CliStep =
    config.exposureMode === 'cloudflared'
      ? {
          step: 4,
          title: '查看 Cloudflared 访问链接',
          command: `colab ssh -s ${safeSession} -- "grep -oE 'https://[a-zA-Z0-9.-]+\\.trycloudflare\\.com' /content/cloudflared.log | tail -n 1"`,
          note: '复制输出中的 trycloudflare.com URL 到浏览器即可打开 ComfyUI',
        }
      : {
          step: 4,
          title: '建立安全 SSH 隧道访问 ComfyUI',
          command: `ssh -N -L 8188:127.0.0.1:8188 -o "ProxyCommand=colab ssh --proxy-mode -s ${safeSession}" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null root@colab`,
          note: '保持终端运行，随后在浏览器访问 http://127.0.0.1:8188（推荐，无需公网暴露）',
        };

  return [
    {
      step: 1,
      title: `申请 ${profile.gpuModel} 实例（若已从 WebUI 启动可跳过）`,
      command: newCmd,
      note: `${profile.vramLabel} · ${profile.ditPrecision}${effectiveHighMem ? ' · High-RAM' : ''}`,
    },
    {
      step: 2,
      title: '挂载 Google Drive 到实例 /content/drive',
      command: `colab drivemount -s ${safeSession} /content/drive`,
      note: '首次挂载如提示 OAuth 授权链接，按终端提示授权并按回车继续；权重会缓存在 Drive 中避免下次重复下载',
    },
    {
      step: 3,
      title: '在云端实例执行 MiniMax-H3 部署脚本',
      command: `colab exec -s ${safeSession} -f deploy-minimax-h3.py --timeout 0`,
      note: '需先将下方「Python 脚本」保存为当前目录的 deploy-minimax-h3.py；--timeout 0 防止大模型下载期间超时中断',
    },
    accessStep,
  ];
}
