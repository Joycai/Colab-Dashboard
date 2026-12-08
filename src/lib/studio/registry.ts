import type {
  StudioCatalogResponse,
  StudioModality,
  StudioModelDescriptor,
  StudioModelId,
  StudioWorkspaceDescriptor,
} from '@/lib/schemas/studio';

export const STUDIO_WORKSPACES: readonly StudioWorkspaceDescriptor[] = [
  {
    modality: 'video',
    label: '视频工作台',
    status: 'ready',
    description:
      '基于 Colab GPU + ComfyUI 的开源音视频生成工作台，支持多图与参考视频音画同步（Ref2VA）、首尾帧（FL2VA）与纯文生音画（T2VA）。',
    defaultModelId: 'minimax-h3',
  },
  {
    modality: 'image',
    label: '图片工作台',
    status: 'ready',
    description:
      '基于 MiniMax-H3-Image 与 ComfyUI 原生节点的 4K/16MP 生图与多图编辑工作台，支持 6-Step CFG-1 极速采样与最多 16 张参考图合成。',
    defaultModelId: 'minimax-h3-image',
  },
  {
    modality: 'character',
    label: '换人 / 换装 / 一致性',
    status: 'ready',
    description:
      '面向角色替换、虚拟试穿换装与多视角一致性的结构化专项工作台，支持 Qwen-Image-Edit-2511（社区 LoRA 套件，L4 流畅）与 MiniMax-H3-Image（4K 直出）双引擎切换。',
    defaultModelId: 'qwen-image-edit-2511',
  },
] as const;

export const STUDIO_MODELS: readonly StudioModelDescriptor[] = [
  {
    id: 'minimax-h3',
    modality: 'video',
    name: 'MiniMax-H3 Omni-Modal',
    subtitle: 'Comfy-Org 量化工作流 + 原生 32kHz 音画同步',
    status: 'ready',
    deploymentTemplateId: 'minimax-h3',
    supportedModes: ['ref2va', 'fl2va', 't2va'],
    recommendedGpus: ['G4', 'H100', 'A100', 'L4'],
    description:
      '支持 1~3 张参考图（<Picture 1/2/3>）、1~3 段参考视频（<Video 1/2/3>，可选视频换人 LoRA h3_character_swap_v1.5）、首尾关键帧与 Turbo 加速，生成带立体声音轨的 MP4 视频并自动保存至本地画廊。',
  },
  {
    id: 'minimax-h3-image',
    modality: 'image',
    name: 'MiniMax-H3-Image 4K',
    subtitle: '原生 16MP 直出 + 6-Step CFG-1 + 16 图参考编辑',
    status: 'ready',
    deploymentTemplateId: 'minimax-h3-image',
    supportedModes: ['t2i', 'edit'],
    recommendedGpus: ['G4', 'H100', 'A100', 'L4'],
    description:
      'MiniMax 开源 33B DiT 高清生图与编辑模型，单权重统一支持 T2I 文生图与 <Picture 1..16> 角色换装/合成/编辑，原生 2K~4K 出图并自动保存至本地画廊。',
  },
  {
    id: 'qwen-image-edit-2511',
    modality: 'character',
    name: 'Qwen-Image-Edit-2511',
    subtitle: '4-Step Lightning + BFS 换头 + 多视角一致性 LoRA 套件',
    status: 'ready',
    deploymentTemplateId: 'qwen-image-edit-2511',
    supportedModes: [
      'character-swap',
      'outfit-swap',
      'consistency',
      'extract-outfit',
    ],
    recommendedGpus: ['L4', 'A100', 'H100', 'G4'],
    description:
      '针对换人/换装/一致性优化的 Qwen-Image-Edit-2511 + 社区 LoRA 组合方案，L4 24GB 即可高速运行。',
  },
] as const;

export function getStudioCatalog(): StudioCatalogResponse {
  return {
    workspaces: [...STUDIO_WORKSPACES],
    models: [...STUDIO_MODELS],
  };
}

export function getStudioModel(
  modelId: StudioModelId,
): StudioModelDescriptor | undefined {
  return STUDIO_MODELS.find((model) => model.id === modelId);
}

export function listStudioModelsByModality(
  modality: StudioModality,
): StudioModelDescriptor[] {
  return STUDIO_MODELS.filter((model) => model.modality === modality);
}
