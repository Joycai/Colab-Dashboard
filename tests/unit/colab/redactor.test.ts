import { describe, expect, it } from 'vitest';
import { redactSensitiveText, stripAnsi } from '@/server/colab/redactor';

describe('redactor', () => {
  it('strips ANSI escape sequences cleanly', () => {
    const raw = '\u001b[32mVersion:\u001b[0m 0.8.1';
    expect(stripAnsi(raw)).toBe('Version: 0.8.1');
  });

  it('redacts Bearer tokens, Google OAuth tokens, headers, query secrets, and credential paths', () => {
    const input = [
      'Authorization: Bearer ya29.a0AfB_byExampleSecretTokenValue12345',
      'X-Goog-Colab-Token: colab-xsrf-secret',
      'Cookie: SID=secretCookieValue',
      'refresh=1//0gExampleRefreshToken1234567890',
      'https://example.test/callback?code=4/0AsecretAuthCode&access_token=abc123',
      '{"access_token": "tok_secret", "refresh_token": "ref_secret"}',
      'Loaded /Users/alice/.config/colab-cli/token.json and /home/bob/.colab-cli-oauth-config.json',
    ].join('\n');

    const redacted = redactSensitiveText(input);

    expect(redacted).not.toContain('ya29.a0AfB_byExampleSecretTokenValue12345');
    expect(redacted).not.toContain('colab-xsrf-secret');
    expect(redacted).not.toContain('secretCookieValue');
    expect(redacted).not.toContain('1//0gExampleRefreshToken1234567890');
    expect(redacted).not.toContain('4/0AsecretAuthCode');
    expect(redacted).not.toContain('tok_secret');
    expect(redacted).not.toContain('ref_secret');
    expect(redacted).not.toContain('token.json');
    expect(redacted).not.toContain('colab-cli-oauth-config.json');
    expect(redacted).toContain('[REDACTED]');
    expect(redacted).toContain('[REDACTED_CREDENTIAL_PATH]');
  });

  it('redacts Hugging Face tokens and generated Colab API keys while keeping sk-colab-local placeholder', () => {
    const input = [
      'HF_TOKEN=hf_ExampleSecretHuggingFaceToken123456',
      'Authorization: Bearer sk-colab-abcdef1234567890',
      '--api-key sk-colab-secretkey987654',
      'sample client placeholder api_key="sk-colab-local"',
    ].join('\n');

    const redacted = redactSensitiveText(input);

    expect(redacted).not.toContain('hf_ExampleSecretHuggingFaceToken123456');
    expect(redacted).not.toContain('sk-colab-abcdef1234567890');
    expect(redacted).not.toContain('sk-colab-secretkey987654');
    expect(redacted).toContain('[REDACTED_HF_TOKEN]');
    expect(redacted).toContain('[REDACTED_LLM_API_KEY]');
    expect(redacted).toContain('sk-colab-local');
  });
});
