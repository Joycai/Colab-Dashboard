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
    status: 'planned',
    description:
      '已预留多模态插件接口（FLUX / Qwen-Image / SDXL 等），后续注册图片模型插件即可直接复用当前 ComfyUI 隧道、任务调度与本地作品库。',
    defaultModelId: null,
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
