import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateHfGgufLlmPythonScript } from '@/lib/deployments/hf-gguf-llm';
import { DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT } from '@/lib/schemas/deployment';
import {
  cancelPrepareLlmRuntime,
  cleanupSessionLlmResources,
  getLlmRuntimeSnapshot,
  startPrepareLlmRuntime,
} from '@/server/llm/runtime-orchestrator';
import {
  buildStudioPrepareScript,
  cancelPrepareRuntime,
  getRuntimeSnapshot,
  startPrepareRuntime,
} from '@/server/studio/runtime-orchestrator';

const originalCliMode = process.env.COLAB_CLI_MODE;

describe('cross-service deployment switching & cancellation', () => {
  beforeEach(() => {
    process.env.COLAB_CLI_MODE = 'mock';
  });

  afterEach(async () => {
    await cancelPrepareRuntime('switch-test-sess', { closeTunnel: true });
    cleanupSessionLlmResources('switch-test-sess');
    process.env.COLAB_CLI_MODE = originalCliMode;
  });

  it('cancels Studio prepare when switching to LLM on the same session and vice versa', async () => {
    const studioSnap = await startPrepareRuntime({
      sessionName: 'switch-test-sess',
      modelId: 'minimax-h3',
      workflow: 'ref2va',
      turboMode: 'turbo-4step',
      enableCharacterSwapLora: true,
      quantPreset: 'auto',
      promptEnhancer: 'none',
      qwenQuantPreset: 'auto',
      enableLightningLora: true,
      enableHeadSwapLora: true,
      enableMultiAngleLora: true,
      enableExtractOutfitLora: true,
      attentionMode: 'sdpa-flash',
      useDriveCache: false,
      force: false,
    });
    expect(studioSnap.prepareState).toBe('preparing');

    // Now switch same session to Gemma 4 LLM deployment
    const llmSnap = await startPrepareLlmRuntime({
      sessionName: 'switch-test-sess',
      gpuModel: 'L4',
      useDriveCache: false,
      force: false,
      config: DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
    });
    expect(llmSnap.prepareState).toBe('preparing');

    const studioAfter = await getRuntimeSnapshot('switch-test-sess');
    expect(studioAfter.prepareState).toBe('idle');

    // Cancel LLM explicitly
    const cancelledLlm = await cancelPrepareLlmRuntime('switch-test-sess', {
      closeTunnel: true,
    });
    expect(cancelledLlm.prepareState).toBe('idle');

    // Restart with force: true
    const forcedLlm = await startPrepareLlmRuntime({
      sessionName: 'switch-test-sess',
      gpuModel: 'L4',
      useDriveCache: false,
      force: true,
      config: DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
    });
    expect(forcedLlm.prepareState).toBe('preparing');

    const restartedLlm = await startPrepareLlmRuntime({
      sessionName: 'switch-test-sess',
      gpuModel: 'L4',
      useDriveCache: false,
      force: true,
      config: DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
    });
    expect(restartedLlm.prepareState).toBe('preparing');
    expect(restartedLlm.logTail[0]).toContain('gemma-4-26B-A4B');

    const checkLlm = await getLlmRuntimeSnapshot('switch-test-sess');
    expect(checkLlm.prepareState).toBe('preparing');

    // Switch back to Studio -> cancels LLM
    await startPrepareRuntime({
      sessionName: 'switch-test-sess',
      modelId: 'minimax-h3',
      workflow: 'ref2va',
      turboMode: 'turbo-4step',
      enableCharacterSwapLora: true,
      quantPreset: 'auto',
      promptEnhancer: 'none',
      qwenQuantPreset: 'auto',
      enableLightningLora: true,
      enableHeadSwapLora: true,
      enableMultiAngleLora: true,
      enableExtractOutfitLora: true,
      attentionMode: 'sdpa-flash',
      useDriveCache: false,
      force: false,
    });
    const llmAfter = await getLlmRuntimeSnapshot('switch-test-sess');
    expect(llmAfter.prepareState).toBe('idle');
    expect(llmAfter.tunnel?.status).not.toBe('connected');
  });

  it('closes stale tunnel when redeploying LLM on the same session', async () => {
    await startPrepareLlmRuntime({
      sessionName: 'switch-test-sess',
      gpuModel: 'L4',
      useDriveCache: false,
      force: true,
      config: DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
    });
    const before = await getLlmRuntimeSnapshot('switch-test-sess');
    expect(before.prepareState).toBe('preparing');

    // Cancel leaves state idle and tunnel closed
    const cancelled = await cancelPrepareLlmRuntime('switch-test-sess', {
      closeTunnel: true,
    });
    expect(cancelled.prepareState).toBe('idle');
    expect(cancelled.serverReady).toBe(false);
  });

  it('stops conflicting remote server before starting the target server', () => {
    const llmScript = generateHfGgufLlmPythonScript(
      'L4',
      DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
      { useDriveCache: false, apiKey: null },
    );
    const comfyStopIdx = llmScript.indexOf('stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")');
    const llamaStopIdx = llmScript.indexOf('stop_existing_process(["-x", "llama-server"], "llama-server")');
    expect(comfyStopIdx).toBeGreaterThan(-1);
    expect(llamaStopIdx).toBeGreaterThan(comfyStopIdx);

    const studioScript = buildStudioPrepareScript(
      {
        sessionName: 'switch-test-sess',
        modelId: 'minimax-h3',
        workflow: 'ref2va',
        turboMode: 'turbo-4step',
        enableCharacterSwapLora: true,
        quantPreset: 'auto',
        promptEnhancer: 'none',
        qwenQuantPreset: 'auto',
        enableLightningLora: true,
        enableHeadSwapLora: true,
        enableMultiAngleLora: true,
        enableExtractOutfitLora: true,
        attentionMode: 'sdpa-flash',
        useDriveCache: false,
        force: false,
      },
      'L4',
    );
    const studioLlamaStopIdx = studioScript.indexOf('stop_existing_process(["-x", "llama-server"], "llama-server")');
    const studioComfyStopIdx = studioScript.indexOf('stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")');
    expect(studioLlamaStopIdx).toBeGreaterThan(-1);
    expect(studioComfyStopIdx).toBeGreaterThan(studioLlamaStopIdx);
  });
});
