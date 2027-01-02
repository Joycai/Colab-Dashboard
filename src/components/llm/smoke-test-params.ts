export type SnippetTab = 'python' | 'curl' | 'gui';

export const DEFAULT_LLM_TEMPERATURE = 0.7;
export const DEFAULT_LLM_MAX_TOKENS = 512;

export function parseLlmTemperature(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LLM_TEMPERATURE;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_TEMPERATURE;
  return Math.min(2, Math.max(0, parsed));
}

export function parseLlmMaxTokens(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LLM_MAX_TOKENS;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return DEFAULT_LLM_MAX_TOKENS;
  return Math.min(4096, Math.max(16, Math.round(parsed)));
}

export function parseLlmSmokeTestParams(input: {
  temperatureText: string;
  maxTokensText: string;
}): { temperature: number; maxTokens: number } {
  return {
    temperature: parseLlmTemperature(input.temperatureText),
    maxTokens: parseLlmMaxTokens(input.maxTokensText),
  };
}
