import 'server-only';
import {
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  DEFAULT_MINIMAX_H3_DEPLOYMENT,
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
