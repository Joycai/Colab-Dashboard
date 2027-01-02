import { describe, expect, it } from 'vitest';
import {
  QWEN_EDIT_2511_GPU_PROFILES,
  QWEN_EDIT_2511_HF_REPO,
  QWEN_IMAGE_COMFY_REPO,
  generateQwenEdit2511CliSteps,
  generateQwenEdit2511Notebook,
  generateQwenEdit2511PythonScript,
  getQwenEdit2511GpuProfile,
  getQwenEdit2511OptimizationAdvice,
  resolveEffectiveQwenEditQuant,
  resolveQwenEdit2511Files,
} from '@/lib/deployments/qwen-image-edit-2511';
import { DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT } from '@/lib/schemas/deployment';

describe('Qwen-Image-Edit-2511 deployment module', () => {
  it('maps all 5 Colab GPUs with L4 as recommended cost-effective tier and T4 warning', () => {
    expect(QWEN_EDIT_2511_GPU_PROFILES.map((p) => p.gpuModel)).toEqual([
      'G4',
      'H100',
      'A100',
      'L4',
      'T4',
    ]);

    const l4 = getQwenEdit2511GpuProfile('L4');
    expect(l4.tier).toBe('recommended');
    expect(l4.supportsHighMem).toBe(false);
    expect(l4.recommendedDriveMode).toBe('nvme-sync');

    const t4 = getQwenEdit2511GpuProfile('T4');
    expect(t4.tier).toBe('budget');
    expect(t4.launchVramFlag).toBe('--lowvram');
    expect(t4.warning).toContain('T4');
  });

  it('resolves split_files base weights and community LoRA kit toggles', () => {
    expect(resolveEffectiveQwenEditQuant('L4', 'auto')).toBe('fp8mixed');
    expect(resolveEffectiveQwenEditQuant('G4', 'bf16')).toBe('bf16');

    const fullSuite = resolveQwenEdit2511Files(
      'L4',
      DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
    );
    expect(fullSuite).toHaveLength(7);
    expect(fullSuite[0].repoId).toBe(QWEN_EDIT_2511_HF_REPO);
    expect(fullSuite[0].hfPath).toBe(
      'split_files/diffusion_models/qwen_image_edit_2511_fp8mixed.safetensors',
    );
    expect(fullSuite[1].repoId).toBe(QWEN_IMAGE_COMFY_REPO);
    expect(fullSuite[2].repoId).toBe(QWEN_IMAGE_COMFY_REPO);
    expect(fullSuite.filter((f) => f.comfySubdir === 'loras')).toHaveLength(4);

    const noLora = resolveQwenEdit2511Files('G4', {
      ...DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
      quantPreset: 'bf16',
      enableLightningLora: false,
      enableHeadSwapLora: false,
      enableMultiAngleLora: false,
      enableExtractOutfitLora: false,
    });
    expect(noLora).toHaveLength(3);
    expect(noLora[0].filename).toBe('qwen_image_edit_2511_bf16.safetensors');
  });

  it('generates safe Python script with HfApi fallback and without global --use-sage-attention', () => {
    const script = generateQwenEdit2511PythonScript(
      'L4',
      DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
    );
    expect(script).not.toContain('--use-sage-attention');
    expect(script).toContain('HfApi().list_repo_files');
    expect(script).toContain('/content/cache/qwen-image-edit-2511');
    expect(script).toContain('def stop_existing_process(');
    expect(script).toContain('stop_existing_process(["-x", "llama-server"], "llama-server")');
    expect(script).toContain('shlex.join(');
    expect(script).not.toContain('local_dir_use_symlinks');
    expect(script).toContain('subprocess.Popen(');
    expect(script).toContain('torch.cuda.is_available()');
  });

  it('generates valid 4-cell nbformat 4.5 notebook, advice, and sanitized CLI steps', () => {
    const rawNb = generateQwenEdit2511Notebook(
      'L4',
      DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
    );
    const nb = JSON.parse(rawNb) as {
      nbformat: number;
      cells: Array<{ cell_type: string; source: string[] }>;
    };
    expect(nb.nbformat).toBe(4);
    expect(nb.cells).toHaveLength(4);
    expect(rawNb).not.toContain('--use-sage-attention');

    const steps = generateQwenEdit2511CliSteps({
      sessionName: 'bad;rm -rf /',
      gpuModel: 'L4',
    });
    expect(steps[0].command).toContain('colab new -s qwen-edit-01 --gpu L4');
    expect(steps[2].command).toContain(
      'deploy-qwen-image-edit-2511.py --timeout 0',
    );

    const advice = getQwenEdit2511OptimizationAdvice('L4');
    expect(advice.some((a) => a.id === 'multi-ref-method')).toBe(true);

    // Verify hf_transfer env vars precede huggingface_hub import in both Python script and Notebook Cell 3
    const pyScript = generateQwenEdit2511PythonScript(
      'L4',
      DEFAULT_QWEN_IMAGE_EDIT_2511_DEPLOYMENT,
    );
    expect(pyScript.indexOf('HF_HUB_ENABLE_HF_TRANSFER')).toBeLessThan(
      pyScript.indexOf('from huggingface_hub import'),
    );
    const cell3Text = nb.cells[2].source.join('');
    expect(cell3Text.indexOf('HF_HUB_ENABLE_HF_TRANSFER')).toBeLessThan(
      cell3Text.indexOf('from huggingface_hub import'),
    );
  });
});
