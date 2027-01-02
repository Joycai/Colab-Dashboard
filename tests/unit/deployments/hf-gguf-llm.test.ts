import { describe, expect, it } from 'vitest';
import {
  HF_GGUF_LLM_GPU_PROFILES,
  generateHfGgufLlmCliSteps,
  generateHfGgufLlmNotebook,
  generateHfGgufLlmPythonScript,
  generateOpenAiClientSnippets,
  getHfGgufLlmGpuProfile,
  getHfGgufLlmOptimizationAdvice,
  resolveEffectiveMoeOffload,
  resolveEffectiveQuant,
} from '@/lib/deployments/hf-gguf-llm';
import {
  DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
  DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT,
  DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT,
  DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
  hfGgufLlmDeploymentConfigSchema,
} from '@/lib/schemas/deployment';

describe('HF GGUF LLM deployment module', () => {
  it('provides quantization and memory profiles for all 5 Colab GPUs', () => {
    expect(HF_GGUF_LLM_GPU_PROFILES.map((p) => p.gpuModel)).toEqual([
      'G4',
      'H100',
      'A100',
      'L4',
      'T4',
    ]);

    expect(getHfGgufLlmGpuProfile('G4').recommendedQuant).toBe('Q8_0');
    expect(getHfGgufLlmGpuProfile('A100').recommendedQuant).toBe('Q4_K_M');
    expect(getHfGgufLlmGpuProfile('L4')).toMatchObject({
      recommendedQuant: 'IQ4_XS',
      supportsHighMem: false,
      recommendedHighMem: false,
    });
    expect(getHfGgufLlmGpuProfile('T4')).toMatchObject({
      recommendedQuant: 'Q3_K_M',
      moeOffloadRecommended: true,
    });
  });

  it('resolves effective quantization and MoE CPU expert offload by GPU or override', () => {
    expect(resolveEffectiveQuant('A100', DEFAULT_HF_GGUF_LLM_DEPLOYMENT)).toBe(
      'Q4_K_M',
    );
    expect(
      resolveEffectiveQuant('A100', {
        ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
        quantPreference: 'Q6_K',
      }),
    ).toBe('Q6_K');
    expect(
      resolveEffectiveQuant('A100', {
        ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
        customGgufFile: 'sub/Qwen4-35B-A3B-Uncensored-UD-Q4_K_XL.gguf',
      }),
    ).toContain('Qwen4-35B-A3B-Uncensored-UD-Q4_K_XL.gguf');

    expect(
      resolveEffectiveMoeOffload('T4', DEFAULT_HF_GGUF_LLM_DEPLOYMENT),
    ).toBe('cpu-experts');
    expect(
      resolveEffectiveMoeOffload('A100', DEFAULT_HF_GGUF_LLM_DEPLOYMENT),
    ).toBe('none');
  });

  it('rejects path traversal, shell metacharacters, and non-gguf filenames in schema', () => {
    const badRepo = hfGgufLlmDeploymentConfigSchema.safeParse({
      ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
      hfRepoId: 'owner/repo;rm -rf /',
    });
    expect(badRepo.success).toBe(false);

    const badTraversal = hfGgufLlmDeploymentConfigSchema.safeParse({
      ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
      customGgufFile: '../../etc/passwd.gguf',
    });
    expect(badTraversal.success).toBe(false);

    const badExt = hfGgufLlmDeploymentConfigSchema.safeParse({
      ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
      customGgufFile: 'model.safetensors',
    });
    expect(badExt.success).toBe(false);

    const badAlias = hfGgufLlmDeploymentConfigSchema.safeParse({
      ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
      modelAlias: 'bad model;id',
    });
    expect(badAlias.success).toBe(false);
  });

  it('generates safe Python deployment script binding loopback 127.0.0.1 and filtering LoRA/mmproj', () => {
    const script = generateHfGgufLlmPythonScript(
      'A100',
      {
        ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
        remotePort: 8080,
        localPort: 8080,
      },
      { useDriveCache: true, apiKey: 'sk-colab-test123456' },
    );

    expect(script).toContain('"AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF"');
    expect(script).toContain('"--host", "127.0.0.1"');
    expect(script).toContain('"HF_XET_HIGH_PERFORMANCE"');
    expect(script).toContain('"HF_HUB_ENABLE_HF_TRANSFER"');
    expect(script).toContain('"lora" not in f.lower()');
    expect(script).toContain('"mmproj" not in f.lower()');
    expect(script).toContain('[DRIVE_MOUNTED_OK]');
    expect(script).toContain('[LLAMA_SERVER_READY]');
    expect(script).toContain('sk-colab-test123456');
    expect(script).toContain(
      'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10',
    );
    expect(script).not.toContain('/releases/latest');
    expect(script).toContain('subprocess.Popen(');
    expect(script).toContain('llama-bin-cuda-');
    expect(script).toContain('[CACHE_HIT]');
    expect(script).toContain('"-DCMAKE_CUDA_ARCHITECTURES=native"');
    expect(script).toContain('build_jobs = str(max(2, min(os.cpu_count() or 4, 8)))');
    expect(script).toContain('"-j", build_jobs');
    expect(script).toContain('def flatten_llama_bin_dir(');
    expect(script).toContain('"--list-devices"');
    expect(script).toContain('"CUDA" not in dev_out.upper()');
    expect(script).toContain('"-np", "1"');
    expect(script).toContain('def stop_existing_process(');
    expect(script).not.toContain('local_dir_use_symlinks');

    const advice = getHfGgufLlmOptimizationAdvice(
      'T4',
      DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
    );
    expect(advice.some((a) => a.id === 'moe-offload' && a.status === 'warning')).toBe(
      true,
    );
  });

  it('generates 4-step CLI guide, valid 4-cell nbformat 4.5 notebook, and client snippets', () => {
    const steps = generateHfGgufLlmCliSteps({
      sessionName: 'llm-a100-01',
      gpuModel: 'A100',
      highMem: true,
      config: DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
    });
    expect(steps).toHaveLength(4);
    expect(steps[0].command).toBe(
      'colab new -s llm-a100-01 --gpu A100 --high-mem',
    );
    expect(steps[3].command).toContain('127.0.0.1:8080:127.0.0.1:18080');
    const cfSteps = generateHfGgufLlmCliSteps({
      sessionName: 'llm-a100-01',
      gpuModel: 'A100',
      config: {
        ...DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
        exposureMode: 'cloudflared',
      },
    });
    expect(cfSteps[3].command).toContain('colab ssh -s llm-a100-01');
    expect(cfSteps[3].command).not.toContain('colab exec');
    expect(cfSteps[3].command).not.toContain('npx');
    expect(DEFAULT_HF_GGUF_LLM_DEPLOYMENT.remotePort).toBe(18080);
    expect(DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT.remotePort).toBe(18080);

    const nbRaw = generateHfGgufLlmNotebook(
      'L4',
      DEFAULT_HF_GGUF_LLM_DEPLOYMENT,
    );
    const nb = JSON.parse(nbRaw) as {
      nbformat: number;
      nbformat_minor: number;
      cells: Array<{ cell_type: string; source: string[] }>;
    };
    expect(nb.nbformat).toBe(4);
    expect(nb.nbformat_minor).toBe(5);
    expect(nb.cells).toHaveLength(4);

    const snippets = generateOpenAiClientSnippets({
      baseUrl: 'http://127.0.0.1:8080/v1',
      modelAlias: 'qwen4-35b-a3b-uncensored',
      apiKey: null,
    });
    expect(snippets.pythonSdk).toContain('http://127.0.0.1:8080/v1');
    expect(snippets.curl).toContain('http://127.0.0.1:8080/v1/chat/completions');
    expect(snippets.apiKeyDisplay).toBe('sk-colab-local');
  });

  it('validates DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT and keeps dense model moeOffloadMode as none', () => {
    const parsed = hfGgufLlmDeploymentConfigSchema.safeParse(
      DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT,
    );
    expect(parsed.success).toBe(true);
    expect(
      resolveEffectiveMoeOffload('T4', DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT),
    ).toBe('none');

    const script = generateHfGgufLlmPythonScript(
      'A100',
      DEFAULT_GEMMA4_31B_WRITING_DEPLOYMENT,
    );
    expect(script).toContain(
      '"mradermacher/Gemma-4-31B-Abliterated-Uncensored-GGUF"',
    );
    expect(script).toContain('"gemma-4-31b-abliterated"');
    expect(script).toContain('MOE_OFFLOAD = "none"');
  });

  it('validates DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT and enables auto MoE CPU offload on T4', () => {
    const parsed = hfGgufLlmDeploymentConfigSchema.safeParse(
      DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT,
    );
    expect(parsed.success).toBe(true);
    expect(DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT.remotePort).toBe(18080);
    expect(
      resolveEffectiveMoeOffload('L4', DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT),
    ).toBe('none');
    expect(
      resolveEffectiveMoeOffload('T4', DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT),
    ).toBe('cpu-experts');

    const script = generateHfGgufLlmPythonScript(
      'L4',
      DEFAULT_GEMMA4_26B_A4B_MOE_DEPLOYMENT,
    );
    expect(script).toContain(
      '"mradermacher/gemma-4-26B-A4B-it-abliterated-GGUF"',
    );
    expect(script).toContain('"gemma-4-26b-a4b-abliterated"');
  });

  it('validates DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT and enables auto MoE CPU offload on T4', () => {
    const parsed = hfGgufLlmDeploymentConfigSchema.safeParse(
      DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
    );
    expect(parsed.success).toBe(true);
    expect(DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT.remotePort).toBe(18080);
    expect(
      resolveEffectiveMoeOffload('L4', DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT),
    ).toBe('none');
    expect(
      resolveEffectiveMoeOffload('T4', DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT),
    ).toBe('cpu-experts');

    const script = generateHfGgufLlmPythonScript(
      'L4',
      DEFAULT_GEMMA4_26B_A4B_HERETIC_DEPLOYMENT,
    );
    expect(script).toContain(
      '"mradermacher/gemma-4-26B-A4B-it-ultra-uncensored-heretic-GGUF"',
    );
    expect(script).toContain('"gemma-4-26b-a4b-heretic"');
  });
});
