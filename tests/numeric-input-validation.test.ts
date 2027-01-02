import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LLM_MAX_TOKENS,
  DEFAULT_LLM_TEMPERATURE,
  parseLlmMaxTokens,
  parseLlmSmokeTestParams,
  parseLlmTemperature,
} from '@/components/llm/llm-gateway-workspace';

const repoRoot = process.cwd();

describe('LLM smoke test parameter parsing', () => {
  it('parses default values accurately', () => {
    expect(
      parseLlmSmokeTestParams({
        temperatureText: '0.7',
        maxTokensText: '512',
      }),
    ).toEqual({
      temperature: 0.7,
      maxTokens: 512,
    });
  });

  it('preserves zero temperature instead of falling back to 0.7', () => {
    expect(parseLlmTemperature('0')).toBe(0);
    expect(parseLlmTemperature('0.0')).toBe(0);
  });

  it('accepts arbitrary float temperatures and clamps to [0, 2]', () => {
    expect(parseLlmTemperature('0.75')).toBe(0.75);
    expect(parseLlmTemperature('-1')).toBe(0);
    expect(parseLlmTemperature('5')).toBe(2);
    expect(parseLlmTemperature('')).toBe(DEFAULT_LLM_TEMPERATURE);
    expect(parseLlmTemperature('abc')).toBe(DEFAULT_LLM_TEMPERATURE);
  });

  it('rounds and clamps maxTokens to [16, 4096]', () => {
    expect(parseLlmMaxTokens('512')).toBe(512);
    expect(parseLlmMaxTokens('1024')).toBe(1024);
    expect(parseLlmMaxTokens('512.6')).toBe(513);
    expect(parseLlmMaxTokens('1')).toBe(16);
    expect(parseLlmMaxTokens('99999')).toBe(4096);
    expect(parseLlmMaxTokens('')).toBe(DEFAULT_LLM_MAX_TOKENS);
    expect(parseLlmMaxTokens('NaN')).toBe(DEFAULT_LLM_MAX_TOKENS);
  });
});

describe('HTML5 number input stepMismatch regression guards', () => {
  it('does not regress LLM smoke test or ctxSize step attributes', () => {
    const llmSmokeChat = fs.readFileSync(
      path.join(repoRoot, 'src/components/llm/llm-smoke-chat-card.tsx'),
      'utf8',
    );
    expect(llmSmokeChat).not.toMatch(/id="llm-chat-max-tokens"[\s\S]{0,160}step=\{64\}/);
    expect(llmSmokeChat).toMatch(/id="llm-chat-max-tokens"[\s\S]{0,160}step=\{1\}/);
    expect(llmSmokeChat).toMatch(/id="llm-chat-temp"[\s\S]{0,160}step="any"/);

    const llmModelConfig = fs.readFileSync(
      path.join(repoRoot, 'src/components/llm/llm-model-config-card.tsx'),
      'utf8',
    );
    expect(llmModelConfig).not.toMatch(/id="llm-ctx-size"[\s\S]{0,160}step=\{1024\}/);
    expect(llmModelConfig).toMatch(/id="llm-ctx-size"[\s\S]{0,160}step=\{1\}/);

    const presetModal = fs.readFileSync(
      path.join(repoRoot, 'src/components/presets/editor/llm-deployment-fields.tsx'),
      'utf8',
    );
    expect(presetModal).not.toMatch(/id="preset-llm-ctx"[\s\S]{0,160}step=\{1024\}/);
    expect(presetModal).toMatch(/id="preset-llm-ctx"[\s\S]{0,160}step=\{1\}/);
  });

  it('uses step=1 for custom video dims and step="any" for float inputs', () => {
    const h3Resolution = fs.readFileSync(
      path.join(
        repoRoot,
        'src/components/studio/forms/minimax-h3/h3-resolution-controls.tsx',
      ),
      'utf8',
    );
    expect(h3Resolution).not.toMatch(/id="studio-minimax-width"[\s\S]{0,160}step=\{32\}/);
    expect(h3Resolution).not.toMatch(/id="studio-minimax-height"[\s\S]{0,160}step=\{32\}/);

    const charDir = path.join(
      repoRoot,
      'src/components/studio/forms/character-studio',
    );
    const charFormSources = [
      fs.readFileSync(
        path.join(repoRoot, 'src/components/studio/forms/character-studio-form.tsx'),
        'utf8',
      ),
      ...fs
        .readdirSync(charDir)
        .filter((file) => file.endsWith('.tsx'))
        .map((file) => fs.readFileSync(path.join(charDir, file), 'utf8')),
    ].join('\n');
    expect(charFormSources).not.toMatch(/step=\{0\.05\}/);
    expect(charFormSources).not.toMatch(/step=\{0\.5\}/);
    expect(charFormSources).not.toMatch(/step=\{0\.1\}/);

    const genPanel = fs.readFileSync(
      path.join(repoRoot, 'src/components/director/generation/mcp-generation-tab.tsx'),
      'utf8',
    );
    expect(genPanel).toContain("step={type === 'integer' ? 1 : 'any'}");
  });
});
