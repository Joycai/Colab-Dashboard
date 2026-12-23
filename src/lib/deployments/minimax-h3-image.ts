import { type GpuModel, SESSION_NAME_REGEX } from '@/lib/schemas/common';
import {
  DEFAULT_DRIVE_MODEL_DIR,
  DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
  type DriveCacheMode,
  type MiniMaxH3ImageDeploymentConfig,
  type MiniMaxH3ImagePromptEnhancer,
  type MiniMaxH3ImageQuantPreset,
} from '@/lib/schemas/deployment';

export const MINIMAX_H3_IMAGE_HF_REPO = 'Comfy-Org/MiniMax-H3-Image';
export const MINIMAX_H3_IMAGE_UPSTREAM_REPO = 'MiniMaxAI/MiniMax-H3-Image';

export interface MiniMaxH3ImageCommunityRef {
  name: string;
  url: string;
  role: string;
}

export const MINIMAX_H3_IMAGE_COMMUNITY_REFS: readonly MiniMaxH3ImageCommunityRef[] =
  [
    {
      name: 'Comfy-Org/MiniMax-H3-Image',
      url: 'https://huggingface.co/Comfy-Org/MiniMax-H3-Image',
      role: '官方 ComfyUI 分包权重仓库（BF16 / INT8 ConvRot / W4A8 / Qwen3-VL / PE）',
    },
    {
      name: 'MiniMax-AI/MiniMax-H3-Image',
      url: 'https://github.com/MiniMax-AI/MiniMax-H3-Image',
      role: 'MiniMax-H3-Image 官方开源仓库与 16MP/4K Prompt Writing 指南',
    },
    {
      name: 'Comfy-Org/workflow_templates',
      url: 'https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_minimax_h3_image_t2i.json',
      role: 'ComfyUI 原生 T2I / Multi-Image Edit 官方参考工作流模板',
    },
    {
      name: 'minimax-h3-image-comfyui-free',
      url: 'https://github.com/minimax-h3-image/minimax-h3-image-comfyui-free',
      role: '社区低显存 6-Step CFG-1 ComfyUI 整合与硬件分层方案',
    },
    {
      name: 'unsloth/MiniMax-H3-Image-GGUF',
      url: 'https://huggingface.co/unsloth/MiniMax-H3-Image-GGUF',
      role: 'Unsloth 社区量化权重与低显存运行参考方案',
    },
  ] as const;

export type MiniMaxH3ImageGpuTier =
  | 'recommended'
  | 'optimal'
  | 'balanced'
  | 'budget'
  | 'not-recommended';

export interface MiniMaxH3ImageGpuProfile {
  gpuModel: GpuModel;
  label: string;
  vramLabel: string;
  architecture: string;
  tier: MiniMaxH3ImageGpuTier;
  badge: string;
  recommendedHighMem: boolean;
  supportsHighMem: boolean;
  recommendedDriveMode: DriveCacheMode;
  launchVramFlag: '--highvram' | '--lowvram' | null;
  estimatedDiskGb: string;
  ditPrecision: string;
  textEncoderPrecision: string;
  vaeVariant: string;
  notes: string;
  warning?: string;
}

export const MINIMAX_H3_IMAGE_GPU_PROFILES: readonly MiniMaxH3ImageGpuProfile[] =
  [
    {
      gpuModel: 'G4',
      label: 'G4 · RTX PRO 6000',
      vramLabel: '96 GB GDDR7',
      architecture: 'Blackwell',
      tier: 'recommended',
      badge: '最推荐 · 原生 4K 全常驻',
      recommendedHighMem: true,
      supportsHighMem: true,
      recommendedDriveMode: 'drive-symlink',
      launchVramFlag: '--highvram',
      estimatedDiskGb: '~56 GB',
      ditPrecision: 'Pruned INT8 ConvRot（可选 BF16）',
      textEncoderPrecision: 'Qwen3-VL 32B INT8 ConvRot',
      vaeVariant: 'Image VAE FP16',
      notes:
        '96GB 显存可全量常驻 33B DiT + Qwen3-VL-32B（甚至可选 BF16 无损权重），适合 4096×4096 16MP 直出与 16 图参考编辑。',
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
      estimatedDiskGb: '~56 GB',
      ditPrecision: 'Pruned INT8 ConvRot',
      textEncoderPrecision: 'Qwen3-VL 32B INT8 ConvRot',
      vaeVariant: 'Image VAE FP16',
      notes:
        '80GB HBM3 可常驻 INT8 ConvRot + 32B 编码器，6 步 CFG-1 采样极快，支持 2K~4K 高速连续生图。',
    },
    {
      gpuModel: 'A100',
      label: 'A100 · 40/80 GB',
      vramLabel: '40 GB / 80 GB HBM2e',
      architecture: 'Ampere',
      tier: 'balanced',
      badge: '主力推荐 · 兼顾画质与速度',
      recommendedHighMem: true,
      supportsHighMem: true,
      recommendedDriveMode: 'nvme-sync',
      launchVramFlag: null,
      estimatedDiskGb: '~41 GB',
      ditPrecision: 'Pruned INT8 ConvRot (~21 GB)',
      textEncoderPrecision: 'Qwen3-VL 32B NVFP4 AWQ',
      vaeVariant: 'Image VAE FP16',
      notes:
        '40GB A100 + High-RAM 搭配 INT8 ConvRot 与 NVFP4 AWQ 文本编码器，实测可流畅生成 2048×2048 与 4096×4096 高清图像。',
    },
    {
      gpuModel: 'L4',
      label: 'L4 · 24 GB',
      vramLabel: '24 GB GDDR6',
      architecture: 'Ada Lovelace',
      tier: 'budget',
      badge: '轻量可行 · W4A8 极限量化',
      recommendedHighMem: false,
      supportsHighMem: false,
      recommendedDriveMode: 'nvme-sync',
      launchVramFlag: '--lowvram',
      estimatedDiskGb: '~33 GB',
      ditPrecision: 'Pruned W4A8 (~12.5 GB)',
      textEncoderPrecision: 'Qwen3-VL 32B NVFP4 AWQ',
      vaeVariant: 'Image VAE FP16',
      notes:
        '单内存规格实例，采用 W4A8 极限量化 + --lowvram 动态换页与 NVMe 本地同步，可在 24GB 显存下稳定出图 2K 图像。',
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
      estimatedDiskGb: '~33 GB',
      ditPrecision: 'Pruned W4A8（极限尝试）',
      textEncoderPrecision: 'Qwen3-VL 32B NVFP4 AWQ',
      vaeVariant: 'Image VAE FP16',
      notes: '16GB Turing 显卡内存与算力均较紧张，仅作参数展示。',
      warning:
        'T4（16GB Turing）缺少原生 BF16 与 FlashAttention-2，且 16GB 显存运行 33B Image DiT + 32B Qwen3-VL 极易 OOM；强烈建议切换为 L4、A100、H100 或 G4。',
    },
  ] as const;

export function getMiniMaxH3ImageGpuProfile(
  gpuModel?: string | null,
): MiniMaxH3ImageGpuProfile {
  const upper = gpuModel?.trim().toUpperCase();
  return (
    MINIMAX_H3_IMAGE_GPU_PROFILES.find((profile) => profile.gpuModel === upper) ??
    MINIMAX_H3_IMAGE_GPU_PROFILES[2]
  );
}

export function resolveEffectiveImageQuant(
  gpuModel: GpuModel,
  quantPreset: MiniMaxH3ImageQuantPreset,
): Exclude<MiniMaxH3ImageQuantPreset, 'auto'> {
  if (quantPreset !== 'auto') {
    return quantPreset;
  }
  if (gpuModel === 'L4' || gpuModel === 'T4') {
    return 'w4a8';
  }
  return 'int8_convrot';
}

export interface MiniMaxH3ImageWeightFile {
  repoId: string;
  hfPath: string;
  comfySubdir: 'diffusion_models' | 'text_encoders' | 'vae';
  filename: string;
  role: string;
  note: string;
}

function resolveDitWeight(
  gpuModel: GpuModel,
  quantPreset: MiniMaxH3ImageQuantPreset,
): MiniMaxH3ImageWeightFile {
  const effective = resolveEffectiveImageQuant(gpuModel, quantPreset);
  if (effective === 'bf16') {
    return {
      repoId: MINIMAX_H3_IMAGE_HF_REPO,
      hfPath: 'diffusion_models/minimax_h3_image_pruned_bf16.safetensors',
      comfySubdir: 'diffusion_models',
      filename: 'minimax_h3_image_pruned_bf16.safetensors',
      role: 'Image DiT 主干 (BF16 · ~40.2 GB)',
      note: '原汁原味 BF16 无损主干，建议仅在 G4 (96GB) / H100 (80GB) 上选用',
    };
  }
  if (effective === 'w4a8') {
    return {
      repoId: MINIMAX_H3_IMAGE_HF_REPO,
      hfPath: 'diffusion_models/minimax_h3_image_pruned_w4a8.safetensors',
      comfySubdir: 'diffusion_models',
      filename: 'minimax_h3_image_pruned_w4a8.safetensors',
      role: 'Image DiT 主干 (W4A8 · ~12.5 GB)',
      note: 'W4A8 极致量化版：面向 L4 24GB 显存的低占用方案',
    };
  }
  return {
    repoId: MINIMAX_H3_IMAGE_HF_REPO,
    hfPath: 'diffusion_models/minimax_h3_image_pruned_int8_convrot.safetensors',
    comfySubdir: 'diffusion_models',
    filename: 'minimax_h3_image_pruned_int8_convrot.safetensors',
    role: 'Image DiT 主干 (INT8 ConvRot · ~21 GB)',
    note: 'Comfy-Org 官方模板默认平衡版本，近无损还原 4K 纹理与文字渲染',
  };
}

function resolvePromptEnhancerWeight(
  enhancer: MiniMaxH3ImagePromptEnhancer,
): MiniMaxH3ImageWeightFile | null {
  if (enhancer === 'qwen3.5-9b') {
    return {
      repoId: MINIMAX_H3_IMAGE_HF_REPO,
      hfPath: 'text_encoders/qwen3.5_9b_w4a8_gptq.safetensors',
      comfySubdir: 'text_encoders',
      filename: 'qwen3.5_9b_w4a8_gptq.safetensors',
      role: '轻量 Prompt Enhancer (Qwen3.5 9B)',
      note: '配合原生 ComfyUI 文本生成节点将简短中文/英文提示词扩写为富细节描述 (~7.34 GB)',
    };
  }
  if (enhancer === 'qwen3.8-27b-pe') {
    return {
      repoId: MINIMAX_H3_IMAGE_HF_REPO,
      hfPath: 'text_encoders/qwen3.8_27b_minimax_h3_image_pe_w4a8_gptq.safetensors',
      comfySubdir: 'text_encoders',
      filename: 'qwen3.8_27b_minimax_h3_image_pe_w4a8_gptq.safetensors',
      role: '官方 Prompt Enhancer (Qwen3.8 27B PE)',
      note: '官方专用扩写模型，适合在原生 ComfyUI 界面进行极致细节改写与构图润色',
    };
  }
  return null;
}

export function resolveMiniMaxH3ImageFiles(
  gpuModel?: string | null,
  config: MiniMaxH3ImageDeploymentConfig = DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
): MiniMaxH3ImageWeightFile[] {
  const profile = getMiniMaxH3ImageGpuProfile(gpuModel);
  const dit = resolveDitWeight(profile.gpuModel, config.quantPreset);

  const textEncoderFilename =
    profile.gpuModel === 'G4' || profile.gpuModel === 'H100'
      ? 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors'
      : 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors';

  const textEncoderNote =
    profile.gpuModel === 'G4' || profile.gpuModel === 'H100'
      ? 'INT8 ConvRot 视觉语言编码器（与 MiniMax-H3 视频版共用同文件名，可跨目录自动复用）'
      : 'NVFP4 AWQ 量化文本/视觉编码器（与 MiniMax-H3 视频版共用，无需重复下载）';

  const files: MiniMaxH3ImageWeightFile[] = [
    dit,
    {
      repoId: MINIMAX_H3_IMAGE_HF_REPO,
      hfPath: `text_encoders/${textEncoderFilename}`,
      comfySubdir: 'text_encoders',
      filename: textEncoderFilename,
      role: 'Qwen3-VL 32B 文本/视觉编码器',
      note: textEncoderNote,
    },
    {
      repoId: MINIMAX_H3_IMAGE_HF_REPO,
      hfPath: 'vae/minimax_h3_image_vae_fp16.safetensors',
      comfySubdir: 'vae',
      filename: 'minimax_h3_image_vae_fp16.safetensors',
      role: 'Image VAE (FP16 · ~1.17 GB)',
      note: '16x 空间压缩高分辨率图像潜空间编解码器',
    },
  ];

  const enhancer = resolvePromptEnhancerWeight(config.promptEnhancer);
  if (enhancer) {
    files.push(enhancer);
  }

  return files;
}

export interface MiniMaxH3ImageOptimizationAdvice {
  id: string;
  title: string;
  impactBadge: string;
  status: 'enabled' | 'optional' | 'warning';
  detail: string;
  pitfall?: string;
}

export function getMiniMaxH3ImageOptimizationAdvice(
  gpuModel?: string | null,
  config: MiniMaxH3ImageDeploymentConfig = DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
): MiniMaxH3ImageOptimizationAdvice[] {
  const profile = getMiniMaxH3ImageGpuProfile(gpuModel);
  const effectiveQuant = resolveEffectiveImageQuant(
    profile.gpuModel,
    config.quantPreset,
  );

  return [
    {
      id: 'distilled-6step-cfg1',
      title: '6-Step CFG-1 极速蒸馏（无需额外 Turbo LoRA）',
      impactBadge: '6 步直出 · CFG 1.0',
      status: 'enabled',
      detail:
        'MiniMax-H3-Image 已原生蒸馏至 6 步采样（BasicGuider + euler + simple + ModelSamplingAuraFlow shift=6），单卡即可高速出图，无需挂载 LoRA 与负面提示词。',
    },
    {
      id: 'native-4k-16mp',
      title: '原生 2K~4K（16MP）高分辨率防坍缩规范',
      impactBadge: '推荐 2048² ~ 4096²',
      status: 'enabled',
      detail:
        '模型针对 2048×2048 ~ 4096×4096 面积原生训练；配合工作台的预设比例或「自动匹配 <Picture 1> 尺寸 (0×0)」，无需外部放大器即可直出精细质感与清晰汉字排版。',
      pitfall:
        '避坑提示：尽量避免低于 1024×1024（如 512px）的极低分辨率出图，过小画布会导致面部与文字结构细节坍缩。',
    },
    {
      id: 'shared-qwen3vl-cache',
      title: '跨模型复用 MiniMax-H3 32B Qwen3-VL 编码器',
      impactBadge: '省去重复拉取 ~18-32 GB',
      status: 'enabled',
      detail:
        '图片版与视频版共用完全相同的 qwen3vl_32b_minimax_h3 编码器权重；部署脚本会自动探测 MiniMax-H3 视频版 Drive 缓存目录，命中时直接复用跳过重复下载。',
    },
    {
      id: 'quantization-match',
      title: `显卡自适应量化组合（${profile.gpuModel} · ${effectiveQuant.toUpperCase()}）`,
      impactBadge: profile.vramLabel,
      status: profile.tier === 'not-recommended' ? 'warning' : 'enabled',
      detail: `当前将下载 ${effectiveQuant.toUpperCase()} DiT + ${profile.textEncoderPrecision} + Image VAE FP16；支持从 1 张到最多 16 张参考图的 <Picture N> 多图合成编辑。`,
      pitfall: profile.warning,
    },
    {
      id: 'attention-and-safety',
      title: 'Attention 加速核与全局开关避坑',
      impactBadge:
        config.attentionMode === 'scoped-sage'
          ? '节点级 Scoped SageAttention'
          : 'PyTorch SDPA（稳定优先）',
      status: 'enabled',
      detail:
        '默认启用 PyTorch SDPA 保证各代 GPU 兼容性；若切到 Scoped SageAttention，仅在工作流节点层挂载并在不兼容时自动降级，绝不向 ComfyUI CLI 注入全局加速开关。',
      pitfall:
        config.quantPreset === 'bf16' &&
        profile.gpuModel !== 'G4' &&
        profile.gpuModel !== 'H100'
          ? '注意：BF16 主干约 40.2 GB，当前选择的显卡显存较小，建议切回 auto / int8_convrot / w4a8。'
          : undefined,
    },
  ];
}

export function generateMiniMaxH3ImagePythonScript(
  gpuModel?: string | null,
  config: MiniMaxH3ImageDeploymentConfig = DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
): string {
  const profile = getMiniMaxH3ImageGpuProfile(gpuModel);
  const files = resolveMiniMaxH3ImageFiles(profile.gpuModel, config);

  const filesJson = JSON.stringify(
    files.map((item) => ({
      repo_id: item.repoId,
      hf_path: item.hfPath,
      comfy_subdir: item.comfySubdir,
      filename: item.filename,
      role: item.role,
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
      ? '/content/cache/minimax-h3-image'
      : config.driveModelDir;

  return `#!/usr/bin/env python3
"""
MiniMax-H3-Image + ComfyUI 自动部署脚本（由 colab-dashboard 生成）
- 目标显卡档位: ${profile.gpuModel} (${profile.vramLabel}, ${resolveEffectiveImageQuant(profile.gpuModel, config.quantPreset).toUpperCase()})
- 默认工作流: ${config.workflow.toUpperCase()} | Prompt Enhancer: ${config.promptEnhancer} | Attention: ${config.attentionMode}
- 权重持久化目录 (Google Drive): ${config.driveModelDir}
- 缓存读取策略: ${config.driveCacheMode}
"""

import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}
SHARED_VIDEO_DRIVE_DIR = ${JSON.stringify(DEFAULT_DRIVE_MODEL_DIR)}
ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}
DRIVE_CACHE_MODE = ${JSON.stringify(config.driveCacheMode)}
COMFY_DIR = "/content/ComfyUI"
ATTENTION_MODE = ${JSON.stringify(config.attentionMode)}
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
    print("==> 3/5 安装最新版 ComfyUI（含 MiniMaxH3ImageConditioning 原生节点）", flush=True)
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

    pkgs = ["huggingface_hub", "safetensors", "accelerate"]
    if ENABLE_HF_TRANSFER:
        pkgs.append("hf_transfer")
    run([sys.executable, "-m", "pip", "install", "-q", "-U"] + pkgs)

    req_file = comfy_path / "requirements.txt"
    if req_file.exists():
        run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req_file)])

    custom_nodes_dir = comfy_path / "custom_nodes"
    custom_nodes_dir.mkdir(parents=True, exist_ok=True)
    kj_dir = custom_nodes_dir / "ComfyUI-KJNodes"
    if not kj_dir.exists():
        run(["git", "clone", "--depth", "1", "https://github.com/kijai/ComfyUI-KJNodes.git", str(kj_dir)], check=False)
    kj_req = kj_dir / "requirements.txt"
    if kj_req.exists():
        run([sys.executable, "-m", "pip", "install", "-q", "-r", str(kj_req)], check=False)

    if ATTENTION_MODE == "scoped-sage":
        print(
            "[INFO] 安装节点级 SageAttention 支持（严格禁用全局启动开关）",
            flush=True,
        )
        run([sys.executable, "-m", "pip", "install", "-q", "triton", "sageattention"], check=False)


def sync_weights_with_drive():
    print("==> 4/5 校验 Google Drive 权重缓存（支持跨目录复用 Qwen3-VL 32B）", flush=True)
    if ENABLE_HF_TRANSFER:
        os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
        os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"

    from huggingface_hub import hf_hub_download  # type: ignore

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

        shared_candidate = Path(SHARED_VIDEO_DRIVE_DIR) / entry["comfy_subdir"] / entry["filename"]
        if shared_candidate.exists() and shared_candidate.stat().st_size > 1_048_576:
            print(
                f"[REUSE shared MiniMax-H3 cache] {shared_candidate} -> {target_file}",
                flush=True,
            )
            shutil.copy2(str(shared_candidate), str(target_file))
            continue

        print(
            f"[DOWNLOAD -> Drive] {entry['role']}: {entry['repo_id']}/{entry['hf_path']}",
            flush=True,
        )
        downloaded_path = hf_hub_download(
            repo_id=entry["repo_id"],
            filename=entry["hf_path"],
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

    yaml_lines = [
        "colab_drive_minimax_h3_image:",
        f"  base_path: {ACTIVE_MODEL_DIR}",
        "  diffusion_models: diffusion_models",
        "  text_encoders: text_encoders",
        "  vae: vae",
        "  loras: loras",
    ]
    if Path("/content/cache/minimax-h3").exists() or Path(SHARED_VIDEO_DRIVE_DIR).exists():
        video_base = "/content/cache/minimax-h3" if Path("/content/cache/minimax-h3").exists() else SHARED_VIDEO_DRIVE_DIR
        yaml_lines.extend([
            "colab_drive_minimax_h3_shared:",
            f"  base_path: {video_base}",
            "  diffusion_models: diffusion_models",
            "  text_encoders: text_encoders",
            "  vae: vae",
            "  loras: loras",
        ])
    Path("/content/extra_model_paths.yaml").write_text("\\n".join(yaml_lines) + "\\n", encoding="utf-8")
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
    starter_path = Path("/content/start_comfyui_minimax_h3_image.sh")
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

export function generateMiniMaxH3ImageNotebook(
  gpuModel?: string | null,
  config: MiniMaxH3ImageDeploymentConfig = DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
): string {
  const profile = getMiniMaxH3ImageGpuProfile(gpuModel);
  const files = resolveMiniMaxH3ImageFiles(profile.gpuModel, config);
  const activeModelBaseDir =
    config.driveCacheMode === 'nvme-sync'
      ? '/content/cache/minimax-h3-image'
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
    '# Cell 2: Install Latest ComfyUI (with MiniMaxH3ImageConditioning) & KJNodes\n',
    'import os\n',
    '\n',
    'if not os.path.exists("/content/ComfyUI"):\n',
    '    !git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git /content/ComfyUI\n',
    'else:\n',
    '    !git -C /content/ComfyUI pull --ff-only\n',
    '!pip install -q -U huggingface_hub safetensors accelerate' +
      (config.enableHfTransfer ? ' hf_transfer' : '') +
      '\n',
    '!pip install -q -r /content/ComfyUI/requirements.txt\n',
    'if not os.path.exists("/content/ComfyUI/custom_nodes/ComfyUI-KJNodes"):\n',
    '    !git clone --depth 1 https://github.com/kijai/ComfyUI-KJNodes.git /content/ComfyUI/custom_nodes/ComfyUI-KJNodes\n',
    '!pip install -q -r /content/ComfyUI/custom_nodes/ComfyUI-KJNodes/requirements.txt\n',
    ...(config.attentionMode === 'scoped-sage'
      ? [
          '# 仅安装节点级 SageAttention 依赖，严禁附加全局启动标志\n',
          '!pip install -q triton sageattention\n',
        ]
      : []),
  ];

  const cell3 = [
    '# Cell 3: Idempotent Drive Weight Sync & Cross-Template Qwen3-VL Reuse\n',
    'import json, os, shutil, subprocess\n',
    'from pathlib import Path\n',
    `if ${config.enableHfTransfer ? 'True' : 'False'}:\n`,
    '    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"\n',
    '    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"\n',
    'from huggingface_hub import hf_hub_download\n',
    '\n',
    `DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}\n`,
    `SHARED_VIDEO_DRIVE_DIR = ${JSON.stringify(DEFAULT_DRIVE_MODEL_DIR)}\n`,
    `ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}\n`,
    `DRIVE_CACHE_MODE = ${JSON.stringify(config.driveCacheMode)}\n`,
    '\n',
    `MANIFEST = json.loads(${JSON.stringify(manifestJson)})\n`,
    'for entry in MANIFEST:\n',
    '    target_dir = Path(DRIVE_MODEL_DIR) / entry["comfy_subdir"]\n',
    '    target_dir.mkdir(parents=True, exist_ok=True)\n',
    '    target_file = target_dir / entry["filename"]\n',
    '    shared_file = Path(SHARED_VIDEO_DRIVE_DIR) / entry["comfy_subdir"] / entry["filename"]\n',
    '    if target_file.exists() and target_file.stat().st_size > 1_048_576:\n',
    '        print("[SKIP cached in Drive]", target_file)\n',
    '        continue\n',
    '    if shared_file.exists() and shared_file.stat().st_size > 1_048_576:\n',
    '        print("[REUSE shared cache]", shared_file)\n',
    '        shutil.copy2(str(shared_file), str(target_file))\n',
    '        continue\n',
    '    print("[DOWNLOAD -> Drive]", entry["hf_path"])\n',
    '    hf_hub_download(repo_id=entry["repo_id"], filename=entry["hf_path"], local_dir=DRIVE_MODEL_DIR, local_dir_use_symlinks=False)\n',
    '\n',
    'if DRIVE_CACHE_MODE == "nvme-sync":\n',
    '    Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)\n',
    '    subprocess.run(["rsync", "-ah", "--info=progress2", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"], check=True)\n',
    '\n',
    'Path("/content/extra_model_paths.yaml").write_text(\n',
    '    f"colab_drive_minimax_h3_image:\\n  base_path: {ACTIVE_MODEL_DIR}\\n  diffusion_models: diffusion_models\\n  text_encoders: text_encoders\\n  vae: vae\\n  loras: loras\\n",\n',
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

export interface MiniMaxH3ImageCliStep {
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
  return 'minimax-img-01';
}

export function generateMiniMaxH3ImageCliSteps(opts: {
  sessionName?: string;
  gpuModel?: string | null;
  highMem?: boolean;
  config?: MiniMaxH3ImageDeploymentConfig;
}): MiniMaxH3ImageCliStep[] {
  const safeSession = sanitizeSessionName(opts.sessionName);
  const profile = getMiniMaxH3ImageGpuProfile(opts.gpuModel);
  const config = opts.config ?? DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT;
  const effectiveHighMem = profile.supportsHighMem
    ? (opts.highMem ?? profile.recommendedHighMem)
    : false;
  const effectiveQuant = resolveEffectiveImageQuant(
    profile.gpuModel,
    config.quantPreset,
  );

  const newCmd = [
    'colab',
    'new',
    '-s',
    safeSession,
    '--gpu',
    profile.gpuModel,
    ...(effectiveHighMem ? ['--high-mem'] : []),
  ].join(' ');

  const accessStep: MiniMaxH3ImageCliStep =
    config.exposureMode === 'cloudflared'
      ? {
          step: 4,
          title: '查看 Cloudflared 访问链接',
          command: `colab ssh -s ${safeSession} -- "grep -oE 'https://[a-zA-Z0-9.-]+\\.trycloudflare\\.com' /content/cloudflared.log | tail -n 1"`,
          note: '复制输出中的 trycloudflare.com URL 到浏览器即可打开 ComfyUI',
        }
      : {
          step: 4,
          title: '建立安全 SSH 隧道访问 ComfyUI（或在 /studio 直接一键生成）',
          command: `ssh -N -L 8188:127.0.0.1:8188 -o "ProxyCommand=colab ssh --proxy-mode -s ${safeSession}" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null root@colab`,
          note: '保持终端运行即可在 http://127.0.0.1:8188 访问原生 ComfyUI；或直接在控制台 /studio?modality=image 操控生图工作台',
        };

  return [
    {
      step: 1,
      title: `申请 ${profile.gpuModel} 实例（若已从 WebUI 启动可跳过）`,
      command: newCmd,
      note: `${profile.vramLabel} · ${effectiveQuant.toUpperCase()}${effectiveHighMem ? ' · High-RAM' : ''}`,
    },
    {
      step: 2,
      title: '挂载 Google Drive 到实例 /content/drive',
      command: `colab drivemount -s ${safeSession} /content/drive`,
      note: '首次挂载如提示 OAuth 授权链接，按终端提示授权并按回车继续；已存在的 Qwen3-VL 32B 缓存会自动复用',
    },
    {
      step: 3,
      title: '在云端实例执行 MiniMax-H3-Image 部署脚本',
      command: `colab exec -s ${safeSession} -f deploy-minimax-h3-image.py --timeout 0`,
      note: '需先将下方「Python 脚本」保存为当前目录的 deploy-minimax-h3-image.py；--timeout 0 防止大模型下载期间超时中断',
    },
    accessStep,
  ];
}
