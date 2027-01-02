export interface ComfyWorkflowNode {
  class_type: string;
  inputs: Record<string, unknown>;
}

export const STUDIO_RANDOM_SEED_MAX = 2_000_000_000;

export function resolveWorkflowSeed(seed?: number | null): number {
  if (typeof seed === 'number' && Number.isFinite(seed) && seed >= 0) {
    return Math.round(seed);
  }
  return Math.floor(Math.random() * STUDIO_RANDOM_SEED_MAX);
}

/**
 * Chains optional LoRA loaders sequentially onto a ComfyUI MODEL output ref.
 */
export function chainModelOnlyLoras(
  workflow: Record<string, ComfyWorkflowNode>,
  initialModelRef: [string, number],
  loras: ReadonlyArray<{ loraName: string; strength: number }>,
  baseNodeId = 20,
): [string, number] {
  let currentRef: [string, number] = initialModelRef;
  loras.forEach((lora, idx) => {
    const nodeId = String(baseNodeId + idx);
    workflow[nodeId] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: currentRef,
        lora_name: lora.loraName,
        strength_model: lora.strength,
      },
    };
    currentRef = [nodeId, 0];
  });
  return currentRef;
}
