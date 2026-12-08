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
      '基于 Colab GPU + ComfyUI 的开源音视频生成工作台，支持参考图音画同步（Ref2VA）、首尾帧（FL2VA）与纯文生音画（T2VA）。',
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
      '支持 1~3 张参考图（<Picture 1/2/3>）、首尾关键帧与 4-Step/8-Step Turbo 加速，生成带立体声音轨的 MP4 视频并自动保存至本地画廊。',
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
