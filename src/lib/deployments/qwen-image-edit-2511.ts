import { type GpuModel, SESSION_NAME_REGEX } from '@/lib/schemas/common';
import {
  DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
  type DriveCacheMode,
  type QwenImageEdit2511DeploymentConfig,
  type QwenImageEdit2511QuantPreset,
} from '@/lib/schemas/deployment';

export const QWEN_EDIT_2511_HF_REPO = 'Comfy-Org/Qwen-Image-Edit_ComfyUI';
export const QWEN_IMAGE_COMFY_REPO = 'Comfy-Org/Qwen-Image_ComfyUI';

export interface QwenEdit2511CommunityRef {
  name: string;
  url: string;
  role: string;
}

export const QWEN_EDIT_2511_COMMUNITY_REFS: readonly QwenEdit2511CommunityRef[] =
  [
    {
      name: 'Comfy-Org/Qwen-Image-Edit_ComfyUI',
      url: 'https://huggingface.co/Comfy-Org/Qwen-Image-Edit_ComfyUI',
      role: '官方 ComfyUI 分包底模权重（FP8Mixed / INT8 ConvRot / BF16）',
    },
    {
      name: 'Comfy-Org/Qwen-Image_ComfyUI',
      url: 'https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI',
      role: 'Qwen2.5-VL-7B FP8 文本/视觉编码器与 Qwen-Image VAE',
    },
    {
      name: 'lightx2v/Qwen-Image-Edit-2511-Lightning',
      url: 'https://huggingface.co/lightx2v/Qwen-Image-Edit-2511-Lightning',
      role: '4-Step CFG-1 极速蒸馏 LoRA（~10x 提速）',
    },
    {
      name: 'Alissonerdx/BFS-Best-Face-Swap',
      url: 'https://huggingface.co/Alissonerdx/BFS-Best-Face-Swap',
      role: '社区高保真无遮罩换人/换头 LoRA (bfs_head_v5_2511)',
    },
    {
      name: 'fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA',
      url: 'https://huggingface.co/fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA',
      role: '96 机位多视角与角色设定一致性 LoRA',
    },
    {
      name: 'prithivMLmods/QIE-2511-Extract-Outfit',
      url: 'https://huggingface.co/prithivMLmods/QIE-2511-Extract-Outfit',
      role: '服装提取与平铺展平 LoRA（为换装提供干净面料参考）',
    },
  ] as const;

export type QwenEdit2511GpuTier =
  | 'recommended'
  | 'optimal'
  | 'balanced'
  | 'budget';

export interface QwenEdit2511GpuProfile {
  gpuModel: GpuModel;
  label: string;
  vramLabel: string;
  architecture: string;
  tier: QwenEdit2511GpuTier;
  badge: string;
  recommendedHighMem: boolean;
  supportsHighMem: boolean;
  recommendedDriveMode: DriveCacheMode;
  launchVramFlag: '--highvram' | '--lowvram' | null;
  estimatedDiskGb: string;
  ditPrecision: string;
  textEncoderPrecision: string;
  notes: string;
  warning?: string;
}

export const QWEN_EDIT_2511_GPU_PROFILES: readonly QwenEdit2511GpuProfile[] = [
  {
    gpuModel: 'G4',
    label: 'G4 · RTX PRO 6000',
    vramLabel: '96 GB GDDR7',
    architecture: 'Blackwell',
    tier: 'optimal',
    badge: '顶配无损 · BF16 / 全常驻',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'drive-symlink',
    launchVramFlag: '--highvram',
    estimatedDiskGb: '~52 GB',
    ditPrecision: 'FP8Mixed / BF16',
    textEncoderPrecision: 'Qwen2.5-VL 7B FP8 Scaled',
    notes:
      '96GB 显存可常驻 BF16/FP8Mixed 全模型与多枚 LoRA，4 步采样通常数秒出图。',
  },
  {
    gpuModel: 'H100',
    label: 'H100 · SXM / PCIe',
    vramLabel: '80 GB HBM3',
    architecture: 'Hopper',
    tier: 'optimal',
    badge: '极速旗舰 · 80GB HBM3',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'drive-symlink',
    launchVramFlag: null,
    estimatedDiskGb: '~35 GB',
    ditPrecision: 'FP8Mixed (~20.5 GB)',
    textEncoderPrecision: 'Qwen2.5-VL 7B FP8 Scaled',
    notes:
      'Hopper 原生 FP8 Tensor Core 可将 4-Step Lightning 编辑压低到极低延迟。',
  },
  {
    gpuModel: 'A100',
    label: 'A100 · 40/80 GB',
    vramLabel: '40 GB / 80 GB HBM2e',
    architecture: 'Ampere',
    tier: 'balanced',
    badge: '高性能主力 · High-RAM',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'nvme-sync',
    launchVramFlag: null,
    estimatedDiskGb: '~35 GB',
    ditPrecision: 'FP8Mixed (~20.5 GB)',
    textEncoderPrecision: 'Qwen2.5-VL 7B FP8 Scaled',
    notes:
      '40GB A100 可全常驻 FP8Mixed + Qwen2.5-VL 7B，兼顾多图对比参考编辑与高分辨率输出。',
  },
  {
    gpuModel: 'L4',
    label: 'L4 · 24 GB',
    vramLabel: '24 GB GDDR6',
    architecture: 'Ada Lovelace',
    tier: 'recommended',
    badge: '最推荐 · L4 性价比主力',
    recommendedHighMem: false,
    supportsHighMem: false,
    recommendedDriveMode: 'nvme-sync',
    launchVramFlag: null,
    estimatedDiskGb: '~35 GB',
    ditPrecision: 'FP8Mixed (~20.5 GB)',
    textEncoderPrecision: 'Qwen2.5-VL 7B FP8 Scaled',
    notes:
      'Ada Lovelace 原生支持 FP8Mixed，相比 33B H3 显著节省显存与成本，L4 24GB 即可流畅跑 4-Step 换人与换装。',
  },
  {
    gpuModel: 'T4',
    label: 'T4 · 16 GB',
    vramLabel: '16 GB GDDR6',
    architecture: 'Turing',
    tier: 'budget',
    badge: '轻量尝试 · 需 --lowvram',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'nvme-sync',
    launchVramFlag: '--lowvram',
    estimatedDiskGb: '~35 GB',
    ditPrecision: 'FP8Mixed（动态换页）',
    textEncoderPrecision: 'Qwen2.5-VL 7B FP8 Scaled',
    notes:
      '借助 High-RAM + --lowvram 换页可在 16GB T4 上运行，但单图耗时比 L4 慢 2~4 倍，建议开启 4-Step Lightning LoRA。',
    warning:
      'T4 仅 16GB 显存且无原生 FP8 硬件加速，需务必开启 High-RAM 并尽量保持 1024px 以下或低步数。',
  },
] as const;

export function getQwenEdit2511GpuProfile(
  gpuModel?: string | null,
): QwenEdit2511GpuProfile {
  const upper = gpuModel?.trim().toUpperCase();
  return (
    QWEN_EDIT_2511_GPU_PROFILES.find((profile) => profile.gpuModel === upper) ??
    QWEN_EDIT_2511_GPU_PROFILES[3]
  );
}

export function resolveEffectiveQwenEditQuant(
  _gpuModel: GpuModel,
  quantPreset: QwenImageEdit2511QuantPreset,
): Exclude<QwenImageEdit2511QuantPreset, 'auto'> {
  if (quantPreset !== 'auto') {
    return quantPreset;
  }
  return 'fp8mixed';
}

export interface QwenEdit2511WeightFile {
  repoId: string;
  hfPath: string;
  comfySubdir: 'diffusion_models' | 'text_encoders' | 'vae' | 'loras';
  filename: string;
  role: string;
  note: string;
  fallbackPattern?: string;
}

function resolveDitWeight(
  gpuModel: GpuModel,
  quantPreset: QwenImageEdit2511QuantPreset,
): QwenEdit2511WeightFile {
  const effective = resolveEffectiveQwenEditQuant(gpuModel, quantPreset);
  if (effective === 'bf16') {
    return {
      repoId: QWEN_EDIT_2511_HF_REPO,
      hfPath: 'split_files/diffusion_models/qwen_image_edit_2511_bf16.safetensors',
      comfySubdir: 'diffusion_models',
      filename: 'qwen_image_edit_2511_bf16.safetensors',
      role: 'Qwen-Edit-2511 DiT (BF16)',
      note: '完整 BF16 原生精度，适合 G4 / H100 等 80GB+ 显存实例',
    };
  }
  if (effective === 'int8_convrot') {
    return {
      repoId: QWEN_EDIT_2511_HF_REPO,
      hfPath:
        'split_files/diffusion_models/qwen_image_edit_2511_int8_convrot.safetensors',
      comfySubdir: 'diffusion_models',
      filename: 'qwen_image_edit_2511_int8_convrot.safetensors',
      role: 'Qwen-Edit-2511 DiT (INT8 ConvRot)',
      note: 'INT8 ConvRot 旋转量化主干 (~21 GB)',
    };
  }
  return {
    repoId: QWEN_EDIT_2511_HF_REPO,
    hfPath:
      'split_files/diffusion_models/qwen_image_edit_2511_fp8mixed.safetensors',
    comfySubdir: 'diffusion_models',
    filename: 'qwen_image_edit_2511_fp8mixed.safetensors',
    role: 'Qwen-Edit-2511 DiT (FP8Mixed · ~20.5 GB)',
    note: 'Comfy-Org 官方推荐主力量化版本，L4 / A100 / G4 通用高画质',
  };
}

export function resolveQwenEdit2511Files(
  gpuModel?: string | null,
  config: QwenImageEdit2511DeploymentConfig = DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
): QwenEdit2511WeightFile[] {
  const profile = getQwenEdit2511GpuProfile(gpuModel);
  const dit = resolveDitWeight(profile.gpuModel, config.quantPreset);

  const files: QwenEdit2511WeightFile[] = [
    dit,
    {
      repoId: QWEN_IMAGE_COMFY_REPO,
      hfPath: 'split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors',
      comfySubdir: 'text_encoders',
      filename: 'qwen_2.5_vl_7b_fp8_scaled.safetensors',
      role: 'Qwen2.5-VL 7B 编码器 (FP8 Scaled)',
      note: '中英文语义与多图参考条件理解 (~9.38 GB)',
    },
    {
      repoId: QWEN_IMAGE_COMFY_REPO,
      hfPath: 'split_files/vae/qwen_image_vae.safetensors',
      comfySubdir: 'vae',
      filename: 'qwen_image_vae.safetensors',
      role: 'Qwen-Image VAE',
      note: '专用潜空间编解码器 (~254 MB)',
    },
  ];

  if (config.enableLightningLora) {
    files.push({
      repoId: 'lightx2v/Qwen-Image-Edit-2511-Lightning',
      hfPath: 'Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors',
      comfySubdir: 'loras',
      filename: 'Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors',
      role: '4-Step Lightning 极速蒸馏 LoRA',
      note: '将 40 步采样压至 4 步 (CFG=1.0)，约 10x 提速',
      fallbackPattern: 'Lightning-4steps.*\\.safetensors$',
    });
  }

  if (config.enableHeadSwapLora) {
    files.push({
      repoId: 'Alissonerdx/BFS-Best-Face-Swap',
      hfPath: 'bfs_head_v5_2511_merged_version_rank_16_fp16.safetensors',
      comfySubdir: 'loras',
      filename: 'bfs_head_v5_2511_merged_version_rank_16_fp16.safetensors',
      role: 'BFS 2511 换人/换头 LoRA',
      note: '免遮罩全身/头部身份替换，贴合原图光影与发型过渡',
      fallbackPattern: 'bfs_head.*2511.*fp16.*\\.safetensors$',
    });
  }

  if (config.enableMultiAngleLora) {
    files.push({
      repoId: 'fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA',
      hfPath: 'qwen-image-edit-2511-multiple-angles-lora.safetensors',
      comfySubdir: 'loras',
      filename: 'qwen-image-edit-2511-multiple-angles-lora.safetensors',
      role: 'Multiple-Angles 96 机位一致性 LoRA',
      note: '保持同一角色 ID 旋转视角、仰俯视与三视图生成',
      fallbackPattern: 'multiple[-_]?angles.*\\.safetensors$',
    });
  }

  if (config.enableExtractOutfitLora) {
    files.push({
      repoId: 'prithivMLmods/QIE-2511-Extract-Outfit',
      hfPath: 'QIE-2511-Extract-Outfit-4200.safetensors',
      comfySubdir: 'loras',
      filename: 'QIE-2511-Extract-Outfit-4200.safetensors',
      role: 'Extract-Outfit 服装平铺提取 LoRA',
      note: '先提取模特穿搭成干净平铺图，再做高一致性虚拟试穿换装',
      fallbackPattern: 'Extract-Outfit.*\\.safetensors$',
    });
  }

  return files;
}

export interface QwenEdit2511OptimizationAdvice {
  id: string;
  title: string;
  impactBadge: string;
  status: 'enabled' | 'optional' | 'warning';
  detail: string;
  pitfall?: string;
}

export function getQwenEdit2511OptimizationAdvice(
  gpuModel?: string | null,
  config: QwenImageEdit2511DeploymentConfig = DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
): QwenEdit2511OptimizationAdvice[] {
  const profile = getQwenEdit2511GpuProfile(gpuModel);

  return [
    {
      id: 'lightning-4step',
      title: '4-Step Lightning LoRA + CFGNorm',
      impactBadge: config.enableLightningLora
        ? '4 步极速 · ~10x 提速'
        : '原版 20~40 步',
      status: config.enableLightningLora ? 'enabled' : 'optional',
      detail:
        '挂载 Lightning LoRA 后仅需 4 步采样（CFG 设 1.0，配合 ConditioningZeroOut 可省去一次 VL 编码，ModelSamplingAuraFlow shift=3.1 + CFGNorm 稳住色调）。',
    },
    {
      id: 'bfs-head-swap',
      title: 'BFS Head Swap v5 (2511) 无遮罩换人',
      impactBadge: config.enableHeadSwapLora ? '已纳入部署包' : '未启用',
      status: config.enableHeadSwapLora ? 'enabled' : 'optional',
      detail:
        '针对 Qwen-Image-Edit-2511 微调的头部/身份替换 LoRA，无需 SAM 抠图，image1 提供动作构图，image2 提供目标角色人脸即可自然融合发型与光影。',
    },
    {
      id: 'multi-angle-consistency',
      title: 'Multiple-Angles + Extract-Outfit 组合技',
      impactBadge:
        config.enableMultiAngleLora || config.enableExtractOutfitLora
          ? '一致性与换装就绪'
          : '仅基础编辑',
      status:
        config.enableMultiAngleLora || config.enableExtractOutfitLora
          ? 'enabled'
          : 'optional',
      detail:
        '使用 Extract-Outfit LoRA 先将复杂穿搭提取成干净平铺参考图，再用多图编辑将服装套上目标人物；配合 Multiple-Angles 可从单张正视图延展多视角设定。',
    },
    {
      id: 'multi-ref-method',
      title: 'FluxKontextMultiReferenceLatentMethod 对齐',
      impactBadge: '原生多图对齐节点',
      status: 'enabled',
      detail:
        '工作流构建器会自动探测远端 ComfyUI 是否具备 FluxKontextMultiReferenceLatentMethod (index_timestep_zero)，防止多图输入时参考潜空间序列错位或画面漂移。',
    },
    {
      id: 'gpu-profile',
      title: `显卡与量化配置（${profile.gpuModel}）`,
      impactBadge: `${profile.ditPrecision} · ${profile.vramLabel}`,
      status: profile.warning ? 'warning' : 'enabled',
      detail: profile.notes,
      pitfall: profile.warning,
    },
  ];
}

export function generateQwenEdit2511PythonScript(
  gpuModel?: string | null,
  config: QwenImageEdit2511DeploymentConfig = DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
): string {
  const profile = getQwenEdit2511GpuProfile(gpuModel);
  const files = resolveQwenEdit2511Files(profile.gpuModel, config);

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
      ? '/content/cache/qwen-image-edit-2511'
      : config.driveModelDir;

  return `#!/usr/bin/env python3
"""
Qwen-Image-Edit-2511 + 社区换人/换装/一致性 LoRA 套件部署脚本（由 colab-dashboard 生成）
- 目标显卡档位: ${profile.gpuModel} (${profile.vramLabel}, ${profile.ditPrecision})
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


def install_comfyui():
    print("==> 3/5 安装最新版 ComfyUI（含 TextEncodeQwenImageEditPlus 原生节点）", flush=True)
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

    if ATTENTION_MODE == "scoped-sage":
        run([sys.executable, "-m", "pip", "install", "-q", "triton", "sageattention"], check=False)


def download_entry(hf_hub_download, HfApi, entry, raw_stage_dir: Path, target_file: Path):
    try:
        dl = hf_hub_download(
            repo_id=entry["repo_id"],
            filename=entry["hf_path"],
            local_dir=str(raw_stage_dir),
            local_dir_use_symlinks=False,
        )
    except Exception as first_exc:
        pattern = entry.get("fallback_pattern")
        if not pattern:
            raise first_exc
        print(f"[FALLBACK] 正在从 {entry['repo_id']} 搜索匹配文件: {pattern}", flush=True)
        repo_files = HfApi().list_repo_files(entry["repo_id"])
        matched = [f for f in repo_files if re.search(pattern, f, re.IGNORECASE)]
        if not matched:
            raise first_exc
        chosen = matched[0]
        print(f"[FALLBACK HIT] {chosen}", flush=True)
        dl = hf_hub_download(
            repo_id=entry["repo_id"],
            filename=chosen,
            local_dir=str(raw_stage_dir),
            local_dir_use_symlinks=False,
        )
    dl_path = Path(dl)
    if dl_path.resolve() != target_file.resolve():
        target_file.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(dl_path), str(target_file))
    return target_file


def sync_weights_with_drive():
    print("==> 4/5 下载或校验 Qwen-Image-Edit-2511 与社区 LoRA 权重", flush=True)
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
            print(f"[SKIP cached in Drive] {entry['role']}: {target_file} ({size_gb:.2f} GB)", flush=True)
            continue

        print(f"[DOWNLOAD -> Drive] {entry['role']}: {entry['repo_id']}/{entry['hf_path']}", flush=True)
        saved = download_entry(hf_hub_download, HfApi, entry, raw_stage_dir, target_file)
        print(f"[SAVED] {saved}", flush=True)

    shutil.rmtree(raw_stage_dir, ignore_errors=True)

    if DRIVE_CACHE_MODE == "nvme-sync":
        print(f"[SYNC] Drive -> NVMe ({ACTIVE_MODEL_DIR})...", flush=True)
        Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)
        run(["rsync", "-ah", "--info=progress2", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"])

    yaml_content = f"""colab_drive_qwen_edit_2511:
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
    # 严格禁止全局 SageAttention 启动参数，防止干扰注意力调度
    stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")

    cmd_str = " ".join([sys.executable, f"{COMFY_DIR}/main.py"] + LAUNCH_FLAGS)
    script_text = f"""#!/usr/bin/env bash
set -euo pipefail
cd {COMFY_DIR}
exec {cmd_str}
"""
    starter_path = Path("/content/start_comfyui_qwen_edit_2511.sh")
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
        print("[TUNNEL] Cloudflared 隧道已启动，请查看 /content/cloudflared.log", flush=True)
    else:
        print("[ACCESS] 请通过 SSH 隧道转发 http://127.0.0.1:8188 或直接使用 /studio?modality=character", flush=True)


if __name__ == "__main__":
    check_gpu()
    ensure_drive_mounted()
    install_comfyui()
    sync_weights_with_drive()
    launch_comfyui()
`;
}

export function generateQwenEdit2511Notebook(
  gpuModel?: string | null,
  config: QwenImageEdit2511DeploymentConfig = DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
): string {
  const profile = getQwenEdit2511GpuProfile(gpuModel);
  const files = resolveQwenEdit2511Files(profile.gpuModel, config);
  const activeModelBaseDir =
    config.driveCacheMode === 'nvme-sync'
      ? '/content/cache/qwen-image-edit-2511'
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
    'from google.colab import drive\n\n',
    '!nvidia-smi\n',
    'if not os.path.exists("/content/drive/MyDrive"):\n',
    '    drive.mount("/content/drive")\n',
    `DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}\n`,
    'print("Drive ready:", DRIVE_MODEL_DIR)\n',
  ];

  const cell2 = [
    '# Cell 2: Install Latest ComfyUI (with TextEncodeQwenImageEditPlus)\n',
    'import os\n\n',
    'if not os.path.exists("/content/ComfyUI"):\n',
    '    !git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git /content/ComfyUI\n',
    'else:\n',
    '    !git -C /content/ComfyUI pull --ff-only\n',
    '!pip install -q -U huggingface_hub safetensors accelerate' +
      (config.enableHfTransfer ? ' hf_transfer' : '') +
      '\n',
    '!pip install -q -r /content/ComfyUI/requirements.txt\n',
    ...(config.attentionMode === 'scoped-sage'
      ? ['# 严禁全局 --use-sage-attention\n', '!pip install -q triton sageattention\n']
      : []),
  ];

  const cell3 = [
    '# Cell 3: Download Qwen-Image-Edit-2511 + Community Swap/Consistency LoRAs\n',
    'import json, os, re, shutil, subprocess\n',
    'from pathlib import Path\n',
    `if ${config.enableHfTransfer ? 'True' : 'False'}:\n`,
    '    os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"\n',
    '    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"\n',
    'from huggingface_hub import HfApi, hf_hub_download\n\n',
    `DRIVE_MODEL_DIR = ${JSON.stringify(config.driveModelDir)}\n`,
    `ACTIVE_MODEL_DIR = ${JSON.stringify(activeModelBaseDir)}\n`,
    `DRIVE_CACHE_MODE = ${JSON.stringify(config.driveCacheMode)}\n\n`,
    `MANIFEST = json.loads(${JSON.stringify(manifestJson)})\n`,
    'stage = Path(DRIVE_MODEL_DIR) / "_hf_stage"\n',
    'stage.mkdir(parents=True, exist_ok=True)\n',
    'for entry in MANIFEST:\n',
    '    target_file = Path(DRIVE_MODEL_DIR) / entry["comfy_subdir"] / entry["filename"]\n',
    '    target_file.parent.mkdir(parents=True, exist_ok=True)\n',
    '    if target_file.exists() and target_file.stat().st_size > 1_048_576:\n',
    '        print("[SKIP cached]", target_file)\n',
    '        continue\n',
    '    try:\n',
    '        dl = hf_hub_download(repo_id=entry["repo_id"], filename=entry["hf_path"], local_dir=str(stage), local_dir_use_symlinks=False)\n',
    '    except Exception as exc:\n',
    '        pat = entry.get("fallback_pattern")\n',
    '        if not pat:\n',
    '            raise exc\n',
    '        hits = [f for f in HfApi().list_repo_files(entry["repo_id"]) if re.search(pat, f, re.IGNORECASE)]\n',
    '        if not hits:\n',
    '            raise exc\n',
    '        dl = hf_hub_download(repo_id=entry["repo_id"], filename=hits[0], local_dir=str(stage), local_dir_use_symlinks=False)\n',
    '    shutil.move(dl, str(target_file))\n',
    'shutil.rmtree(stage, ignore_errors=True)\n',
    'if DRIVE_CACHE_MODE == "nvme-sync":\n',
    '    Path(ACTIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)\n',
    '    subprocess.run(["rsync", "-ah", "--info=progress2", f"{DRIVE_MODEL_DIR}/", f"{ACTIVE_MODEL_DIR}/"], check=True)\n',
    'Path("/content/extra_model_paths.yaml").write_text(\n',
    '    f"colab_drive_qwen_edit_2511:\\n  base_path: {ACTIVE_MODEL_DIR}\\n  diffusion_models: diffusion_models\\n  text_encoders: text_encoders\\n  vae: vae\\n  loras: loras\\n",\n',
    '    encoding="utf-8",\n',
    ')\n',
    '!cat /content/extra_model_paths.yaml\n',
  ];

  const cell4 = [
    '# Cell 4: Launch ComfyUI (without global SageAttention CLI flag)\n',
    'import subprocess, sys, time\n\n',
    `LAUNCH_FLAGS = ${JSON.stringify(launchFlags)}\n`,
    'log_f = open("/content/comfyui.log", "w", encoding="utf-8")\n',
    'subprocess.Popen([sys.executable, "/content/ComfyUI/main.py"] + LAUNCH_FLAGS, cwd="/content/ComfyUI", stdout=log_f, stderr=subprocess.STDOUT, start_new_session=True)\n',
    'time.sleep(3)\n',
    '!tail -n 20 /content/comfyui.log\n',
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
    cells: [cell1, cell2, cell3, cell4].map((source) => ({
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source,
    })),
  };

  return `${JSON.stringify(notebook, null, 2)}\n`;
}

export interface QwenEdit2511CliStep {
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
  return 'qwen-edit-01';
}

export function generateQwenEdit2511CliSteps(opts: {
  sessionName?: string;
  gpuModel?: string | null;
  highMem?: boolean;
  config?: QwenImageEdit2511DeploymentConfig;
}): QwenEdit2511CliStep[] {
  const safeSession = sanitizeSessionName(opts.sessionName);
  const profile = getQwenEdit2511GpuProfile(opts.gpuModel);
  const config = opts.config ?? DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT;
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

  const accessStep: QwenEdit2511CliStep =
    config.exposureMode === 'cloudflared'
      ? {
          step: 4,
          title: '查看 Cloudflared 访问链接',
          command: `colab ssh -s ${safeSession} -- "grep -oE 'https://[a-zA-Z0-9.-]+\\.trycloudflare\\.com' /content/cloudflared.log | tail -n 1"`,
          note: '复制输出中的 trycloudflare.com URL 到浏览器即可打开 ComfyUI',
        }
      : {
          step: 4,
          title: '建立 SSH 隧道（或直接前往 /studio?modality=character）',
          command: `ssh -N -L 8188:127.0.0.1:8188 -o "ProxyCommand=colab ssh --proxy-mode -s ${safeSession}" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null root@colab`,
          note: '或直接在控制台「换人 / 换装 / 一致性」工作台内点击「直连已有 ComfyUI」操作',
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
      note: '权重持久化缓存在 Google Drive，再次启动实例时自动跳过重复下载',
    },
    {
      step: 3,
      title: '执行 Qwen-Image-Edit-2511 + LoRA 套件部署脚本',
      command: `colab exec -s ${safeSession} -f deploy-qwen-image-edit-2511.py --timeout 0`,
      note: '需先将下方「Python 脚本」保存为 deploy-qwen-image-edit-2511.py；--timeout 0 防止模型拉取中断',
    },
    accessStep,
  ];
}
