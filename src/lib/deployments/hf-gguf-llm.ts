import { type GpuModel, SESSION_NAME_REGEX } from '@/lib/schemas/common';
import { CLOUDFLARED_DOWNLOAD_CMD } from '@/lib/deployments/shared/comfy-runtime';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  type DriveCacheMode,
  type HfGgufLlmDeploymentConfig,
  type HfGgufQuantPreference,
} from '@/lib/schemas/deployment';

export interface HfGgufLlmCommunityRef {
  name: string;
  url: string;
  role: string;
}

export const HF_GGUF_LLM_COMMUNITY_REFS: readonly HfGgufLlmCommunityRef[] = [
  {
    name: 'AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF',
    url: 'https://huggingface.co/AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF',
    role: '默认示例模型：Qwen4-35B-A3B MoE 无审查版 GGUF 量化合集',
  },
  {
    name: 'mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF',
    url: 'https://huggingface.co/mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF',
    role: '创意写作内置模板：Gemma 4 31B 无审查版 GGUF 量化合集（Dense 31B，适合长文与小说创作）',
  },
  {
    name: 'mradermacher/gemma-4-26B-A4B-it-abliterated-GGUF',
    url: 'https://huggingface.co/mradermacher/gemma-4-26B-A4B-it-abliterated-GGUF',
    role: '极速写作内置模板：Gemma 4 26B-A4B MoE 无审查版 GGUF（每 token 仅激活 ~4B 参数，L4 24GB 即可高速运行）',
  },
  {
    name: 'mradermacher/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF',
    url: 'https://huggingface.co/mradermacher/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF',
    role: '极速写作内置模板：Gemma 4 26B-A4B MoE Heretic 深度无审查版 GGUF（ARA 消融，每 token 仅激活 ~4B 参数，L4 24GB 即可高速运行）',
  },
  {
    name: 'ggml-org/llama.cpp',
    url: 'https://github.com/ggml-org/llama.cpp',
    role: '官方 llama-server OpenAI API 推理引擎（支持 CUDA、FlashAttention 与 MoE 专家分层卸载）',
  },
  {
    name: 'unsloth / bartowski GGUF 生态',
    url: 'https://huggingface.co/models?library=gguf',
    role: 'Hugging Face GGUF 开源量化模型库，模板支持任意公开或授权私有 GGUF 仓库',
  },
] as const;

export type HfGgufLlmGpuTier =
  | 'recommended'
  | 'optimal'
  | 'balanced'
  | 'experimental';

export interface HfGgufLlmGpuProfile {
  gpuModel: GpuModel;
  label: string;
  vramLabel: string;
  architecture: string;
  tier: HfGgufLlmGpuTier;
  badge: string;
  recommendedHighMem: boolean;
  supportsHighMem: boolean;
  recommendedDriveMode: DriveCacheMode;
  recommendedQuant: Exclude<HfGgufQuantPreference, 'auto' | 'custom'>;
  recommendedCtxSize: number;
  moeOffloadRecommended: boolean;
  gpuLayers: number;
  estimatedVramNote: string;
  notes: string;
  warning?: string;
}

export const HF_GGUF_LLM_GPU_PROFILES: readonly HfGgufLlmGpuProfile[] = [
  {
    gpuModel: 'G4',
    label: 'G4 · RTX PRO 6000',
    vramLabel: '96 GB GDDR7',
    architecture: 'Blackwell',
    tier: 'optimal',
    badge: '顶配无损 · Q8_0 全常驻',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'drive-symlink',
    recommendedQuant: 'Q8_0',
    recommendedCtxSize: 32768,
    moeOffloadRecommended: false,
    gpuLayers: 99,
    estimatedVramNote: '~37 GB 权重 + 超长上下文 KV',
    notes:
      '96GB 显存可轻松容纳 35B MoE Q8_0 与 32K–64K+ 上下文，全层常驻 GPU，首字与吐字延迟极低。',
  },
  {
    gpuModel: 'H100',
    label: 'H100 · SXM / PCIe',
    vramLabel: '80 GB HBM3',
    architecture: 'Hopper',
    tier: 'optimal',
    badge: '旗舰算力 · 80GB HBM3',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'drive-symlink',
    recommendedQuant: 'Q8_0',
    recommendedCtxSize: 32768,
    moeOffloadRecommended: false,
    gpuLayers: 99,
    estimatedVramNote: '~37 GB 权重 + 高带宽 HBM3',
    notes:
      '80GB HBM3 内存带宽优势显著，跑 Q8_0 / Q6_K MoE 模型吞吐极佳，适合高频代码补全与长文档对话。',
  },
  {
    gpuModel: 'A100',
    label: 'A100 · 40/80 GB',
    vramLabel: '40 GB / 80 GB HBM2e',
    architecture: 'Ampere',
    tier: 'recommended',
    badge: '最推荐 · Q4_K_M 全常驻',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'nvme-sync',
    recommendedQuant: 'Q4_K_M',
    recommendedCtxSize: 32768,
    moeOffloadRecommended: false,
    gpuLayers: 99,
    estimatedVramNote: '~21 GB 权重（40GB 充裕）',
    notes:
      '40GB A100 跑 35B-A3B Q4_K_M（~21GB）可全层上 GPU，开启 Q8_0 KV Cache 与 FlashAttention 后仍有 32K 上下文余量。',
  },
  {
    gpuModel: 'L4',
    label: 'L4 · 24 GB',
    vramLabel: '24 GB GDDR6',
    architecture: 'Ada Lovelace',
    tier: 'balanced',
    badge: '高性价比 · IQ4_XS 刚好塞入',
    recommendedHighMem: false,
    supportsHighMem: false,
    recommendedDriveMode: 'nvme-sync',
    recommendedQuant: 'IQ4_XS',
    recommendedCtxSize: 16384,
    moeOffloadRecommended: false,
    gpuLayers: 99,
    estimatedVramNote: '~18–20 GB 权重（紧贴 24GB）',
    notes:
      '单内存规格实例，匹配 IQ4_XS / Q4_K_M 紧贴 24GB 显存；建议保持 KV Cache Q8_0 量化，防止长上下文 OOM。',
  },
  {
    gpuModel: 'T4',
    label: 'T4 · 16 GB',
    vramLabel: '16 GB GDDR6',
    architecture: 'Turing',
    tier: 'experimental',
    badge: '需 MoE CPU 卸载 · 较慢',
    recommendedHighMem: true,
    supportsHighMem: true,
    recommendedDriveMode: 'nvme-sync',
    recommendedQuant: 'Q3_K_M',
    recommendedCtxSize: 8192,
    moeOffloadRecommended: true,
    gpuLayers: 99,
    estimatedVramNote: 'Attention 常驻 GPU + 专家层 CPU 卸载',
    notes:
      '16GB 显存不足以完整装下 35B MoE，需启用 -ot .ffn_.*_exps.=CPU 将 MoE 专家层留在系统内存。',
    warning:
      'T4 仅 16GB 显存：运行 35B MoE 级模型必须开启 High-RAM 并启用 MoE 专家层 CPU 卸载，生成速度会明显低于 L4/A100（较小 7B–14B 模型则可直接全 GPU 运行）。',
  },
] as const;

export function getHfGgufLlmGpuProfile(
  gpuModel?: string | null,
): HfGgufLlmGpuProfile {
  const normalized = gpuModel?.trim().toUpperCase();
  const match = HF_GGUF_LLM_GPU_PROFILES.find(
    (profile) => profile.gpuModel === normalized,
  );
  return (
    match ??
    HF_GGUF_LLM_GPU_PROFILES.find((profile) => profile.gpuModel === 'A100')!
  );
}

export function resolveEffectiveQuant(
  gpuModel: string | null | undefined,
  config: HfGgufLlmDeploymentConfig,
): string {
  if (config.customGgufFile) {
    return `指定文件 (${config.customGgufFile.split('/').pop()})`;
  }
  if (config.quantPreference === 'custom') {
    return '自动回退 (未填写自定义文件名)';
  }
  if (config.quantPreference === 'auto') {
    return getHfGgufLlmGpuProfile(gpuModel).recommendedQuant;
  }
  return config.quantPreference;
}

export function resolveEffectiveMoeOffload(
  gpuModel: string | null | undefined,
  config: HfGgufLlmDeploymentConfig,
): 'none' | 'cpu-experts' {
  if (config.moeOffloadMode === 'none') return 'none';
  if (config.moeOffloadMode === 'cpu-experts') return 'cpu-experts';
  return getHfGgufLlmGpuProfile(gpuModel).moeOffloadRecommended
    ? 'cpu-experts'
    : 'none';
}

export interface HfGgufLlmAdviceCard {
  id: string;
  title: string;
  impactBadge: string;
  status: 'enabled' | 'optional' | 'warning';
  detail: string;
  pitfall?: string;
}

export function getHfGgufLlmOptimizationAdvice(
  gpuModel: string | null | undefined,
  config: HfGgufLlmDeploymentConfig,
): HfGgufLlmAdviceCard[] {
  const profile = getHfGgufLlmGpuProfile(gpuModel);
  const effectiveQuant = resolveEffectiveQuant(gpuModel, config);
  const effectiveOffload = resolveEffectiveMoeOffload(gpuModel, config);

  return [
    {
      id: 'quant-pairing',
      title: `显卡量化匹配（${profile.gpuModel} · ${profile.vramLabel}）`,
      impactBadge: effectiveQuant,
      status: profile.tier === 'experimental' ? 'warning' : 'enabled',
      detail: `当前将从 ${config.hfRepoId} 自动匹配 ${effectiveQuant} 量化权重（自动排除 *-LoRA.gguf 与 mmproj 附件），配置上下文窗口 ${config.ctxSize} tokens。`,
      pitfall: profile.warning,
    },
    {
      id: 'flash-kv-quant',
      title: 'FlashAttention + KV Cache Q8_0 显存压缩',
      impactBadge:
        config.enableFlashAttention && config.kvCacheType !== 'f16'
          ? `已开启 · KV 显存节省 ~50%`
          : `FA=${config.enableFlashAttention ? 'ON' : 'OFF'} · KV=${config.kvCacheType}`,
      status: config.enableFlashAttention ? 'enabled' : 'optional',
      detail:
        'llama-server 开启 -fa on 搭配 -ctk q8_0 -ctv q8_0，可在几乎不损失长文本精度前提下将 KV Cache 显存占用减半，配合 --jinja 完整支持 OpenAI Tool Calling 与思考标签解析。',
    },
    {
      id: 'moe-offload',
      title: 'MoE 稀疏专家层调度策略',
      impactBadge:
        effectiveOffload === 'cpu-experts'
          ? '已开启 CPU 专家卸载'
          : '全层 GPU 常驻 (-ngl 99)',
      status: effectiveOffload === 'cpu-experts' ? 'warning' : 'enabled',
      detail:
        effectiveOffload === 'cpu-experts'
          ? '附带 -ot .ffn_.*_exps.=CPU，让 Attention 与共享权重留在 GPU、稀疏路由专家放到系统内存，适合显存小于权重体积的 16GB/24GB 卡。'
          : '全部 Transformer 层常驻 GPU VRAM（-ngl 99），最大化 token/s 吐字速度。若选用 70B+ 超大模型可在策略中手动切为 CPU 专家卸载。',
    },
    {
      id: 'drive-and-tunnel',
      title: 'Drive 权重持久化与本机回环 API 隧道',
      impactBadge:
        config.exposureMode === 'ssh-tunnel'
          ? `127.0.0.1:${config.localPort}/v1`
          : 'Cloudflared 导出',
      status: 'enabled',
      detail:
        config.driveCacheMode === 'nvme-sync'
          ? '权重先持久化到 Google Drive，再 rsync 到本地 NVMe 运行，兼顾跨会话复用与加载速度；远端 llama-server 仅监听 127.0.0.1，通过 SSH 加密端口转发暴露给本地工具。'
          : '权重从 Google Drive 直接 mmap 加载，免二次磁盘复制；本地任意 OpenAI SDK / Cursor / Cherry Studio 均可直接连接回环端点。',
      pitfall:
        config.exposureMode === 'cloudflared' && !config.requireApiKey
          ? '若手动通过 Cloudflared 暴露公网域名，强烈建议开启 Bearer API Key 保护！'
          : undefined,
    },
  ];
}

export interface OpenAiClientSnippets {
  baseUrl: string;
  modelAlias: string;
  apiKeyDisplay: string;
  curl: string;
  pythonSdk: string;
  guiConfigSummary: string;
}

export function generateOpenAiClientSnippets(options: {
  baseUrl: string;
  modelAlias: string;
  apiKey?: string | null;
}): OpenAiClientSnippets {
  const cleanBase = options.baseUrl.replace(/\/+$/, '');
  const apiKeyValue = options.apiKey?.trim() || 'sk-colab-local';

  const curl = `curl ${cleanBase}/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${apiKeyValue}" \\
  -d '{
    "model": "${options.modelAlias}",
    "messages": [
      {"role": "system", "content": "You are a helpful assistant."},
      {"role": "user", "content": "请用中文介绍一下你自己"}
    ],
    "temperature": 0.7
  }'`;

  const pythonSdk = `from openai import OpenAI

client = OpenAI(
    base_url="${cleanBase}",
    api_key="${apiKeyValue}",
)

resp = client.chat.completions.create(
    model="${options.modelAlias}",
    messages=[
        {"role": "system", "content": "You are a helpful assistant."},
        {"role": "user", "content": "请用中文介绍一下你自己"},
    ],
    temperature=0.7,
)
print(resp.choices[0].message.content)`;

  const guiConfigSummary = `客户端通用配置（Cherry Studio / Open WebUI / Cursor / Continue）：
- API Provider / 格式: OpenAI Compatible
- API Base URL: ${cleanBase}
- API Key: ${apiKeyValue}
- Model ID: ${options.modelAlias}`;

  return {
    baseUrl: cleanBase,
    modelAlias: options.modelAlias,
    apiKeyDisplay: apiKeyValue,
    curl,
    pythonSdk,
    guiConfigSummary,
  };
}

export interface GenerateHfGgufLlmScriptOptions {
  useDriveCache?: boolean;
  apiKey?: string | null;
}

export function generateHfGgufLlmPythonScript(
  gpuModel?: string | null,
  config: HfGgufLlmDeploymentConfig = DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  options: GenerateHfGgufLlmScriptOptions = {},
): string {
  const profile = getHfGgufLlmGpuProfile(gpuModel);
  const useDriveCache = options.useDriveCache ?? true;
  const effectiveQuant =
    config.quantPreference === 'auto'
      ? profile.recommendedQuant
      : config.quantPreference;
  const effectiveOffload = resolveEffectiveMoeOffload(profile.gpuModel, config);
  const repoSlug = config.hfRepoId.replace(/[^a-zA-Z0-9._-]+/g, '__');
  const storageBaseDir = useDriveCache
    ? `${config.driveModelDir}/${repoSlug}`
    : `/content/cache/llm/${repoSlug}`;
  const activeBaseDir =
    useDriveCache && config.driveCacheMode === 'drive-symlink'
      ? storageBaseDir
      : `/content/cache/llm/${repoSlug}`;

  return `#!/usr/bin/env python3
"""
Hugging Face GGUF LLM (llama.cpp OpenAI API) 自动部署脚本（由 colab-dashboard 生成）
- Hugging Face 仓库: ${config.hfRepoId}
- 目标显卡档位: ${profile.gpuModel} (${profile.vramLabel}, 推荐量化 ${effectiveQuant})
- 本地暴露端口: http://127.0.0.1:${config.localPort}/v1 (远端监听 127.0.0.1:${config.remotePort})
- 权重缓存目录: ${storageBaseDir} (策略: ${useDriveCache ? config.driveCacheMode : 'nvme-ephemeral'})
"""

import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HF_REPO_ID = ${JSON.stringify(config.hfRepoId)}
QUANT_PREFERENCE = ${JSON.stringify(effectiveQuant)}
CUSTOM_GGUF_FILE = ${JSON.stringify(config.customGgufFile ?? '')}
MMPROJ_FILE = ${JSON.stringify(config.mmprojFile ?? '')}
MODEL_ALIAS = ${JSON.stringify(config.modelAlias)}
CTX_SIZE = ${config.ctxSize}
KV_CACHE_TYPE = ${JSON.stringify(config.kvCacheType)}
ENABLE_FLASH_ATTENTION = ${config.enableFlashAttention ? 'True' : 'False'}
ENABLE_JINJA = ${config.enableJinja ? 'True' : 'False'}
MOE_OFFLOAD = ${JSON.stringify(effectiveOffload)}
GPU_LAYERS = ${profile.gpuLayers}
USE_DRIVE_CACHE = ${useDriveCache ? 'True' : 'False'}
DRIVE_MODEL_ROOT = ${JSON.stringify(config.driveModelDir)}
STORAGE_DIR = ${JSON.stringify(storageBaseDir)}
ACTIVE_DIR = ${JSON.stringify(activeBaseDir)}
DRIVE_CACHE_MODE = ${JSON.stringify(config.driveCacheMode)}
ENABLE_HF_TRANSFER = ${config.enableHfTransfer ? 'True' : 'False'}
REMOTE_PORT = ${config.remotePort}
API_KEY = ${JSON.stringify(options.apiKey ?? '')}
LLAMA_BIN_DIR = "/content/llama-bin"

QUANT_PRIORITY = [
    "Q8_0",
    "Q6_K",
    "Q5_K_M",
    "Q5_K_S",
    "UD-Q4_K_XL",
    "Q4_K_M",
    "Q4_K_S",
    "AD-IQ4_XS",
    "IQ4_XS",
    "IQ4_NL",
    "Q3_K_M",
    "IQ3_M",
    "IQ3_XS",
    "IQ3_XXS",
]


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


def get_driver_cuda_version():
    try:
        out = subprocess.check_output(["nvidia-smi"], text=True, stderr=subprocess.STDOUT)
        m = re.search(r"CUDA Version:\\s*(\\d+)\\.(\\d+)", out)
        if m:
            return (int(m.group(1)), int(m.group(2)))
    except Exception:
        pass
    return (12, 4)


def check_gpu():
    print("==> 1/5 检查 GPU 与磁盘状态", flush=True)
    run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], check=False)
    total, used, free = shutil.disk_usage("/content")
    print(f"[DISK] /content total={total // (1024**3)}GB free={free // (1024**3)}GB", flush=True)


def check_storage():
    print("==> 2/5 校验权重存储路径（Drive / NVMe）", flush=True)
    if USE_DRIVE_CACHE:
        mydrive = Path("/content/drive/MyDrive")
        if not mydrive.exists():
            print(
                "[ERROR] 未检测到 /content/drive/MyDrive。请先挂载 Google Drive，或关闭 Drive 缓存切为单次 NVMe 模式。",
                file=sys.stderr,
                flush=True,
            )
            sys.exit(1)
        Path(STORAGE_DIR).mkdir(parents=True, exist_ok=True)
        print(f"[DRIVE_MOUNTED_OK] {STORAGE_DIR}", flush=True)
    else:
        Path(ACTIVE_DIR).mkdir(parents=True, exist_ok=True)
        print(f"[OK] 使用临时 NVMe 目录: {ACTIVE_DIR}", flush=True)


def flatten_llama_bin_dir(bin_dir: Path) -> bool:
    moved = False
    for sub in [p for p in list(bin_dir.iterdir()) if p.is_dir()]:
        for item in list(sub.rglob("*")):
            if item.is_file() or item.is_symlink():
                target = bin_dir / item.name
                if not target.exists() and not target.is_symlink():
                    if item.is_symlink():
                        target.symlink_to(os.readlink(item))
                    else:
                        shutil.move(str(item), str(target))
                    moved = True
        shutil.rmtree(sub, ignore_errors=True)
    return moved


def verify_llama_server(server_bin: Path, require_cuda: bool = True) -> bool:
    if not server_bin.exists():
        return False
    env = os.environ.copy()
    env["LD_LIBRARY_PATH"] = f"{LLAMA_BIN_DIR}:{env.get('LD_LIBRARY_PATH', '')}"
    res = subprocess.run([str(server_bin), "--version"], env=env, capture_output=True, text=True)
    if res.returncode != 0:
        return False
    if require_cuda:
        dev_res = subprocess.run([str(server_bin), "--list-devices"], env=env, capture_output=True, text=True)
        dev_out = (dev_res.stdout or "") + "\\n" + (dev_res.stderr or "")
        if dev_res.returncode != 0 or "CUDA" not in dev_out.upper():
            print(f"[WARN] llama-server 未检测到 CUDA 设备（可能缺少 cudart 动态库）: {dev_out.strip()[:300]}", flush=True)
            return False
    summary = (res.stdout or res.stderr).strip().splitlines()[-1] if (res.stdout or res.stderr).strip() else "ready"
    print(f"[OK] llama-server CUDA 可用: {summary}", flush=True)
    return True


def get_drive_llama_cache_archive(driver_cuda):
    if not USE_DRIVE_CACHE:
        return None
    mydrive = Path("/content/drive/MyDrive")
    if not mydrive.exists():
        return None
    return Path(DRIVE_MODEL_ROOT) / "_bin" / f"llama-bin-cuda-{driver_cuda[0]}.{driver_cuda[1]}.tar.gz"


def restore_llama_bin_cache(archive_path: Path, server_bin: Path) -> bool:
    if not archive_path.exists() or archive_path.stat().st_size <= 1_048_576:
        return False
    try:
        print(f"[CACHE] 检测到 Google Drive llama-server 缓存，正在解压: {archive_path}", flush=True)
        run(["tar", "-xzf", str(archive_path), "-C", LLAMA_BIN_DIR])
        flattened = flatten_llama_bin_dir(Path(LLAMA_BIN_DIR))
        for exe in Path(LLAMA_BIN_DIR).glob("llama-*"):
            if exe.is_file():
                exe.chmod(0o755)
        if verify_llama_server(server_bin):
            print(f"[CACHE_HIT] 复用 Google Drive 缓存的 llama-server: {archive_path}", flush=True)
            if flattened:
                save_llama_bin_cache(archive_path)
            return True
    except Exception as exc:
        print(f"[WARN] 解压 Google Drive llama-server 缓存失败，将重新获取: {exc}", flush=True)
    return False


def save_llama_bin_cache(archive_path: Path):
    tmp_archive = Path("/tmp/llama-bin-cache.tar.gz")
    try:
        archive_path.parent.mkdir(parents=True, exist_ok=True)
        run(["tar", "-czf", str(tmp_archive), "-C", LLAMA_BIN_DIR, "."])
        shutil.copy2(tmp_archive, archive_path)
        print(f"[CACHE_SAVED] 已缓存 llama-server 至 Google Drive: {archive_path}", flush=True)
    except Exception as exc:
        print(f"[WARN] 写入 Google Drive llama-server 缓存失败（不影响本次运行）: {exc}", flush=True)
    finally:
        tmp_archive.unlink(missing_ok=True)


def install_llama_cpp():
    print("==> 3/5 安装或校验最新 llama.cpp CUDA 引擎", flush=True)
    bin_dir = Path(LLAMA_BIN_DIR)
    server_bin = bin_dir / "llama-server"
    if verify_llama_server(server_bin):
        return server_bin

    bin_dir.mkdir(parents=True, exist_ok=True)
    driver_cuda = get_driver_cuda_version()
    print(f"[INFO] 检测到宿主机 CUDA 驱动上限: {driver_cuda[0]}.{driver_cuda[1]}", flush=True)

    # 0) 优先复用 Google Drive 中缓存的 llama-server tarball（保留 .so 符号链接）
    drive_cache_archive = get_drive_llama_cache_archive(driver_cuda)
    if drive_cache_archive and restore_llama_bin_cache(drive_cache_archive, server_bin):
        return server_bin

    # 1) 拉取 ggml-org/llama.cpp 官方预编译 Ubuntu CUDA Release（含 bXXXX pre-release）
    try:
        req = urllib.request.Request(
            "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10",
            headers={"Accept": "application/vnd.github+json", "User-Agent": "colab-dashboard"},
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            releases = json.loads(resp.read().decode("utf-8"))

        matched_release = None
        assets = []
        candidates = []
        for release in releases:
            if release.get("draft"):
                continue
            rel_assets = release.get("assets", [])
            rel_candidates = []
            for asset in rel_assets:
                name = asset.get("name", "")
                m = re.match(r"^llama-.+-bin-ubuntu-cuda-(\\d+)\\.(\\d+)-x64\\.tar\\.gz$", name)
                if not m:
                    continue
                ver = (int(m.group(1)), int(m.group(2)))
                if ver <= driver_cuda:
                    rel_candidates.append((ver, asset))
            if rel_candidates:
                rel_candidates.sort(key=lambda item: item[0], reverse=True)
                matched_release = release
                assets = rel_assets
                candidates = rel_candidates
                break

        if candidates:
            ver, main_asset = candidates[0]
            cuda_str = f"{ver[0]}.{ver[1]}"
            tag_name = (matched_release or {}).get("tag_name", "unknown")
            print(f"[INFO] 命中预编译 Release: {tag_name} (CUDA {cuda_str})", flush=True)
            cudart_asset = next(
                (
                    a for a in assets
                    if re.match(rf"^cudart-llama-.+-bin-ubuntu-cuda-{re.escape(cuda_str)}-x64\\.tar\\.gz$", a.get("name", ""))
                ),
                None,
            )
            dl_dir = Path("/content/_llama_dl")
            dl_dir.mkdir(parents=True, exist_ok=True)
            for asset in ([main_asset] + ([cudart_asset] if cudart_asset else [])):
                archive = dl_dir / asset["name"]
                print(f"[DOWNLOAD] {asset['name']}", flush=True)
                urllib.request.urlretrieve(asset["browser_download_url"], archive)
                run(["tar", "-xzf", str(archive), "-C", LLAMA_BIN_DIR])

            # 展平主包与 cudart 子目录中的所有 .so 和可执行文件（防止 libcudart.so.12 等找不到导致静默退化到 CPU）
            flatten_llama_bin_dir(bin_dir)

            for exe in bin_dir.glob("llama-*"):
                if exe.is_file():
                    exe.chmod(0o755)
            shutil.rmtree(dl_dir, ignore_errors=True)
            if verify_llama_server(server_bin):
                if drive_cache_archive:
                    save_llama_bin_cache(drive_cache_archive)
                return server_bin
    except Exception as exc:
        print(f"[WARN] 预编译 llama.cpp Release 获取失败，将回退源码编译: {exc}", flush=True)

    # 2) 回退：仅针对当前 GPU CUDA 架构源码编译 llama-server
    src_dir = Path("/content/llama.cpp")
    if not (src_dir / ".git").exists():
        run(["git", "clone", "--depth", "1", "https://github.com/ggml-org/llama.cpp.git", str(src_dir)])
    build_jobs = str(max(2, min(os.cpu_count() or 4, 8)))
    run([
        "cmake", "-S", str(src_dir), "-B", str(src_dir / "build"),
        "-DGGML_CUDA=ON", "-DCMAKE_CUDA_ARCHITECTURES=native",
        "-DLLAMA_BUILD_SERVER=ON",
        "-DLLAMA_BUILD_TESTS=OFF", "-DLLAMA_BUILD_EXAMPLES=OFF",
    ])
    run([
        "cmake", "--build", str(src_dir / "build"),
        "--config", "Release", "--target", "llama-server",
        "-j", build_jobs,
    ])
    built_bin = src_dir / "build" / "bin" / "llama-server"
    for item in built_bin.parent.glob("*"):
        target = bin_dir / item.name
        if item.is_symlink():
            if target.exists() or target.is_symlink():
                target.unlink()
            target.symlink_to(os.readlink(item))
        elif item.is_file():
            shutil.copy2(item, target)
    server_bin.chmod(0o755)
    if not verify_llama_server(server_bin):
        print("[ERROR] llama-server 安装或编译验证失败", file=sys.stderr, flush=True)
        sys.exit(1)
    if drive_cache_archive:
        save_llama_bin_cache(drive_cache_archive)
    return server_bin


def select_gguf_paths(repo_files):
    gguf_files = [f for f in repo_files if f.lower().endswith(".gguf")]
    if not gguf_files:
        raise RuntimeError(f"仓库 {HF_REPO_ID} 中未找到任何 .gguf 文件")

    if CUSTOM_GGUF_FILE:
        exact = [f for f in gguf_files if f == CUSTOM_GGUF_FILE]
        if not exact:
            raise RuntimeError(f"仓库 {HF_REPO_ID} 中未找到指定文件: {CUSTOM_GGUF_FILE}")
        chosen = exact[0]
    else:
        # 排除独立 LoRA 适配器与多模态 mmproj 权重，避免误把辅助权重当主模型加载
        model_candidates = [
            f for f in gguf_files
            if "lora" not in f.lower() and "mmproj" not in f.lower()
        ]
        if not model_candidates:
            model_candidates = gguf_files

        priority = []
        if QUANT_PREFERENCE and QUANT_PREFERENCE != "custom":
            priority.append(QUANT_PREFERENCE)
        for q in QUANT_PRIORITY:
            if q not in priority:
                priority.append(q)

        chosen = None
        for quant_key in priority:
            key_lower = quant_key.lower()
            matches = [f for f in model_candidates if key_lower in f.lower()]
            if matches:
                matches.sort(key=lambda x: (len(x), x))
                chosen = matches[0]
                break

        if not chosen:
            model_candidates.sort()
            chosen = model_candidates[0]

    # 处理多片分卷 GGUF（如 *-00001-of-00003.gguf）
    shard_match = re.match(r"^(.*)-(\\d{5})-of-(\\d{5})\\.gguf$", chosen, re.IGNORECASE)
    if shard_match:
        prefix = shard_match.group(1)
        total = shard_match.group(3)
        shards = sorted(
            f for f in gguf_files
            if re.match(rf"^{re.escape(prefix)}-\\d{{5}}-of-{re.escape(total)}\\.gguf$", f, re.IGNORECASE)
        )
        return shards[0], shards
    return chosen, [chosen]


def sync_weights():
    print(f"==> 4/5 拉取或复用 {HF_REPO_ID} 权重文件", flush=True)
    run([sys.executable, "-m", "pip", "install", "-q", "-U", "huggingface_hub", "hf_transfer"])
    if ENABLE_HF_TRANSFER:
        os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"

    from huggingface_hub import HfApi, hf_hub_download  # type: ignore

    repo_files = HfApi().list_repo_files(repo_id=HF_REPO_ID)
    entry_rel, download_rels = select_gguf_paths(repo_files)
    print(f"[SELECT] 命中主模型 GGUF: {entry_rel} (共 {len(download_rels)} 个分片)", flush=True)

    if MMPROJ_FILE:
        if MMPROJ_FILE not in repo_files:
            raise RuntimeError(f"未在仓库中找到指定的 mmproj 文件: {MMPROJ_FILE}")
        download_rels.append(MMPROJ_FILE)

    for rel in download_rels:
        cached = Path(STORAGE_DIR) / rel
        if cached.exists() and cached.stat().st_size > 1_048_576:
            size_gb = cached.stat().st_size / (1024**3)
            print(f"[SKIP cached] {rel} ({size_gb:.2f} GB)", flush=True)
            continue
        print(f"[DOWNLOAD] {HF_REPO_ID}/{rel}", flush=True)
        hf_hub_download(
            repo_id=HF_REPO_ID,
            filename=rel,
            local_dir=STORAGE_DIR,
        )

    if USE_DRIVE_CACHE and DRIVE_CACHE_MODE == "nvme-sync":
        Path(ACTIVE_DIR).mkdir(parents=True, exist_ok=True)
        for rel in download_rels:
            src = Path(STORAGE_DIR) / rel
            dst = Path(ACTIVE_DIR) / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            if dst.exists() and dst.stat().st_size == src.stat().st_size:
                print(f"[SKIP nvme] {rel} 已在 NVMe 缓存", flush=True)
            else:
                print(f"[RSYNC] {src} -> {dst}", flush=True)
                run(["rsync", "-ah", str(src), str(dst)])

    model_path = Path(ACTIVE_DIR) / entry_rel
    mmproj_path = (Path(ACTIVE_DIR) / MMPROJ_FILE) if MMPROJ_FILE else None
    return model_path, mmproj_path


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


def launch_and_wait_llama_server(server_bin: Path, model_path: Path, mmproj_path):
    print(f"==> 5/5 启动 llama-server (127.0.0.1:{REMOTE_PORT}) 并等待 /health 就绪", flush=True)
    stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")
    stop_existing_process(["-x", "llama-server"], "llama-server")

    cmd = [
        str(server_bin),
        "--host", "127.0.0.1",
        "--port", str(REMOTE_PORT),
        "-m", str(model_path),
        "--alias", MODEL_ALIAS,
        "-ngl", str(GPU_LAYERS),
        "-np", "1",
        "-c", str(CTX_SIZE),
        "-ctk", KV_CACHE_TYPE,
        "-ctv", KV_CACHE_TYPE,
    ]
    if ENABLE_FLASH_ATTENTION:
        cmd.extend(["-fa", "on"])
    if ENABLE_JINJA:
        cmd.append("--jinja")
    if MOE_OFFLOAD == "cpu-experts":
        cmd.extend(["-ot", ".ffn_.*_exps.=CPU"])
    if mmproj_path:
        cmd.extend(["--mmproj", str(mmproj_path)])
    if API_KEY:
        cmd.extend(["--api-key", API_KEY])

    env = os.environ.copy()
    env["LD_LIBRARY_PATH"] = f"{LLAMA_BIN_DIR}:{env.get('LD_LIBRARY_PATH', '')}"

    log_path = Path("/content/llama-server.log")
    log_f = open(log_path, "w", encoding="utf-8")
    proc = subprocess.Popen(
        cmd,
        stdout=log_f,
        stderr=subprocess.STDOUT,
        env=env,
        start_new_session=True,
    )

    health_url = f"http://127.0.0.1:{REMOTE_PORT}/health"
    for _ in range(150):
        if proc.poll() is not None:
            print(f"[ERROR] llama-server 意外退出 (code={proc.returncode})", file=sys.stderr, flush=True)
            print(log_path.read_text(encoding="utf-8", errors="ignore")[-2500:], file=sys.stderr, flush=True)
            sys.exit(1)
        try:
            with urllib.request.urlopen(health_url, timeout=3) as resp:
                if resp.status == 200:
                    print(f"[LLAMA_SERVER_READY] http://127.0.0.1:{REMOTE_PORT}/v1 (model={MODEL_ALIAS})", flush=True)
                    return
        except Exception:
            time.sleep(2)

    print("[ERROR] 等待 llama-server /health 就绪超时", file=sys.stderr, flush=True)
    print(log_path.read_text(encoding="utf-8", errors="ignore")[-2500:], file=sys.stderr, flush=True)
    sys.exit(1)


if __name__ == "__main__":
    check_gpu()
    check_storage()
    server_bin = install_llama_cpp()
    model_path, mmproj_path = sync_weights()
    launch_and_wait_llama_server(server_bin, model_path, mmproj_path)
`;
}

export interface HfGgufLlmCliStep {
  step: number;
  title: string;
  command: string;
  note: string;
}

export function generateHfGgufLlmCliSteps(options: {
  sessionName?: string;
  gpuModel?: string | null;
  highMem?: boolean;
  config?: HfGgufLlmDeploymentConfig;
}): HfGgufLlmCliStep[] {
  const cfg = options.config ?? DEFAULT_HF_GGUF_LLM_DEPLOYMENT;
  const profile = getHfGgufLlmGpuProfile(options.gpuModel);
  const rawName = options.sessionName?.trim() ?? '';
  const safeSessionName =
    rawName && SESSION_NAME_REGEX.test(rawName) ? rawName : 'llm-api-01';
  const highMemFlag =
    profile.supportsHighMem && (options.highMem ?? profile.recommendedHighMem)
      ? ' --high-mem'
      : '';

  const tunnelCmd =
    cfg.exposureMode === 'ssh-tunnel'
      ? `ssh -N -T -L 127.0.0.1:${cfg.localPort}:127.0.0.1:${cfg.remotePort} -o "ProxyCommand=colab ssh --proxy-mode -s ${safeSessionName}" -o ExitOnForwardFailure=yes root@colab`
      : `colab ssh -s ${safeSessionName} -- "${CLOUDFLARED_DOWNLOAD_CMD} && cloudflared tunnel --url http://127.0.0.1:${cfg.remotePort}"`;

  return [
    {
      step: 1,
      title: `创建 Colab ${profile.gpuModel} 实例`,
      command: `colab new -s ${safeSessionName} --gpu ${profile.gpuModel}${highMemFlag}`,
      note: `${profile.label}（${profile.vramLabel}），自动匹配量化档位：${resolveEffectiveQuant(profile.gpuModel, cfg)}。`,
    },
    {
      step: 2,
      title: '挂载 Google Drive（避免下次重下数十 GB 权重）',
      command: `colab drivemount -s ${safeSessionName} /content/drive`,
      note: '若为私有或需授权的 Hugging Face 仓库，可额外在远端执行一次 hf auth login（凭据仅留远端 VM）。',
    },
    {
      step: 3,
      title: '下载并执行部署脚本启动 llama-server',
      command: `colab exec -s ${safeSessionName} -f deploy-hf-gguf-llm.py --timeout 0`,
      note: `脚本将自动下载 CUDA 版 llama-server、拉取 ${cfg.hfRepoId} 到 Drive 并监听远端 127.0.0.1:${cfg.remotePort}。`,
    },
    {
      step: 4,
      title:
        cfg.exposureMode === 'ssh-tunnel'
          ? `映射 OpenAI API 到本地 http://127.0.0.1:${cfg.localPort}/v1`
          : '使用 Cloudflared 生成公网 HTTPS 隧道',
      command: tunnelCmd,
      note:
        cfg.exposureMode === 'ssh-tunnel'
          ? `推荐使用 Dashboard 左侧「LLM API」页面一键托管本隧道并内置测试对话。`
          : 'Cloudflared 公网链接会暴露在互联网，请在部署模板中开启 Bearer API Key！',
    },
  ];
}

function toNotebookSourceLines(text: string): string[] {
  const lines = text.split('\n');
  return lines.map((line, index) =>
    index < lines.length - 1 ? `${line}\n` : line,
  );
}

export function generateHfGgufLlmNotebook(
  gpuModel?: string | null,
  config: HfGgufLlmDeploymentConfig = DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
): string {
  const profile = getHfGgufLlmGpuProfile(gpuModel);
  const scriptSource = generateHfGgufLlmPythonScript(profile.gpuModel, config);

  const cell1 = `#@title 1. 挂载 Google Drive 与 GPU / 磁盘自检
from google.colab import drive
drive.mount('/content/drive')
!nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
!df -h /content`;

  const cell2 = `#@title 2. 写入部署脚本并启动 llama-server (${config.hfRepoId})
from pathlib import Path
script = ${JSON.stringify(scriptSource)}
Path('/content/deploy-hf-gguf-llm.py').write_text(script, encoding='utf-8')
print('已生成 /content/deploy-hf-gguf-llm.py')`;

  const cell3 = `#@title 3. 一键安装 llama.cpp、缓存权重并启动 OpenAI API 服务
!python3 /content/deploy-hf-gguf-llm.py`;

  const cell4 = `#@title 4. 本机测试 /health 与 /v1/models
!curl -s http://127.0.0.1:${config.remotePort}/v1/models`;

  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      colab: {
        name: `hf-gguf-llm-${profile.gpuModel.toLowerCase()}.ipynb`,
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
      source: toNotebookSourceLines(source),
    })),
  };

  return `${JSON.stringify(notebook, null, 2)}\n`;
}
