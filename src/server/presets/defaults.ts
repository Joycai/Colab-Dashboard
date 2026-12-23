import 'server-only';
import {
  DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT,
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT,
  DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
} from '@/lib/schemas/deployment';
import type { InstancePreset } from '@/lib/schemas/preset';

export function createBuiltinDeploymentPresets(
  nowIso = new Date().toISOString(),
): InstancePreset[] {
  return [
    {
      id: 'preset-minimax-h3-deploy',
      name: 'MiniMax-H3 音视频生成部署',
      description:
        'ComfyUI + Comfy-Org/MiniMax-H3 官方权重，支持多显卡自适应量化、Google Drive 防重复下载与 Turbo 加速方案',
      sessionNamePrefix: 'minimax-h3',
      acceleratorType: 'gpu',
      acceleratorModel: 'G4',
      highMem: true,
      pinned: true,
      isDefault: true,
      deployment: { ...DEFAULT_MINIMAX_H3_DEPLOYMENT },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-minimax-h3-image-deploy',
      name: 'MiniMax-H3-Image 4K 生图与多图编辑',
      description:
        'ComfyUI + Comfy-Org/MiniMax-H3-Image 社区整合方案，原生 16MP/4K 出图、6-Step CFG-1 极速采样、最多 16 图参考编辑与 Drive 权重复用',
      sessionNamePrefix: 'minimax-img',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
      pinned: true,
      isDefault: true,
      deployment: { ...DEFAULT_MINIMAX_H3_IMAGE_DEPLOYMENT },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-qwen-image-edit-2511-deploy',
      name: 'Qwen-Image-Edit-2511 换人/换装/一致性',
      description:
        'ComfyUI + Qwen-Image-Edit-2511 社区 LoRA 整合套件（4步 Lightning + BFS 换头 + 多视角一致性 + 服装提取），L4 24GB 即可流畅运行',
      sessionNamePrefix: 'qwen-edit',
      acceleratorType: 'gpu',
      acceleratorModel: 'L4',
      highMem: false,
      pinned: true,
      isDefault: true,
      deployment: { ...DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-hf-gguf-llm-deploy',
      name: 'Hugging Face GGUF LLM (OpenAI API)',
      description:
        'llama.cpp CUDA 服务端部署任意 Hugging Face GGUF 大模型（默认 Qwen4-35B-A3B），支持 Drive 缓存与本地 127.0.0.1 OpenAI API 隧道',
      sessionNamePrefix: 'llm-api',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
      pinned: true,
      isDefault: true,
      deployment: { ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-gemma4-31b-writing-deploy',
      name: 'Gemma 4 31B 创意写作 (Abliterated GGUF)',
      description:
        'llama.cpp CUDA 部署 mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF（Dense 31B 无审查版），32K 上下文、Drive 权重复用与本地 127.0.0.1 OpenAI API 隧道，适合长文与小说创作',
      sessionNamePrefix: 'gemma4-write',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
      pinned: true,
      isDefault: true,
      deployment: { ...DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createStarterPresets(
  nowIso = new Date().toISOString(),
): InstancePreset[] {
  return [
    {
      id: 'preset-cpu-standard',
      name: 'CPU 标准版',
      description: '轻量脚本测试、数据预处理与不消耗 GPU 配额的日常验证',
      sessionNamePrefix: 'dev-cpu',
      acceleratorType: 'cpu',
      acceleratorModel: null,
      highMem: false,
      pinned: true,
      isDefault: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-t4-standard',
      name: 'T4 常规调试',
      description: '性价比最高的 GPU 环境，适合模型推理与中小规模调试',
      sessionNamePrefix: 'dev-t4',
      acceleratorType: 'gpu',
      acceleratorModel: 'T4',
      highMem: false,
      pinned: true,
      isDefault: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-l4-inference',
      name: 'L4 推理环境',
      description: '24GB 显存单形状环境，适合大模型量化推理与视觉任务',
      sessionNamePrefix: 'infer-l4',
      acceleratorType: 'gpu',
      acceleratorModel: 'L4',
      highMem: false,
      pinned: true,
      isDefault: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'preset-a100-highmem',
      name: 'A100 高内存训练',
      description: '高显存与高内存组合，适合微调训练与重度算力负载',
      sessionNamePrefix: 'train-a100',
      acceleratorType: 'gpu',
      acceleratorModel: 'A100',
      highMem: true,
      pinned: true,
      isDefault: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    ...createBuiltinDeploymentPresets(nowIso),
  ];
}
