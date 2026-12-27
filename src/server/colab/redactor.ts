import 'server-only';

const ANSI_ESCAPE_REGEX =
  /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]/g;

export function stripAnsi(input: string): string {
  return input.replace(ANSI_ESCAPE_REGEX, '');
}

/**
 * Redacts OAuth tokens, authorization headers, cookies, query codes,
 * and local credential paths before returning text to clients or logs.
 */
export function redactSensitiveText(input: string): string {
  if (!input) {
    return '';
  }

  let text = stripAnsi(input);

  // Authorization / Cookie / X-Goog-Colab-Token / API key headers
  text = text.replace(
    /\b(Authorization|Cookie|Set-Cookie|X-Goog-Colab-Token|X-Api-Key|Api-Key)\s*:\s*[^\r\n]+/gi,
    '$1: [REDACTED]',
  );

  // Bearer tokens
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');

  // Google OAuth access tokens (ya29.*), refresh tokens (1//*), and Gemini API keys (AIza...)
  text = text.replace(/\bya29\.[A-Za-z0-9._-]{8,}/g, '[REDACTED_GOOGLE_TOKEN]');
  text = text.replace(/\b1\/\/[A-Za-z0-9._-]{8,}/g, '[REDACTED_REFRESH_TOKEN]');
  text = text.replace(/\bAIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_GOOGLE_API_KEY]');

  // Hugging Face tokens (hf_...) and generated Colab session API keys (sk-colab-...), preserving public placeholder 'sk-colab-local'
  text = text.replace(/\bhf_[A-Za-z0-9]{10,}/g, '[REDACTED_HF_TOKEN]');
  text = text.replace(
    /\bsk-colab-(?!local\b)[A-Za-z0-9_-]{8,}/g,
    '[REDACTED_LLM_API_KEY]',
  );
  // Generic API keys (sk-...), preserving public placeholder 'sk-colab-local'
  text = text.replace(
    /\bsk-(?!colab-local\b)[A-Za-z0-9_-]{16,}/g,
    '[REDACTED_API_KEY]',
  );

  // Query parameters or key=value pairs carrying secrets or auth codes
  text = text.replace(
    /\b(access_token|refresh_token|id_token|client_secret|oauth_token|token|code|key)=([^&\s"']+)/gi,
    '$1=[REDACTED]',
  );

  // JSON secret fields
  text = text.replace(
    /"(access_token|refresh_token|id_token|client_secret|oauth_token|token|code)"\s*:\s*"[^"]*"/gi,
    '"$1": "[REDACTED]"',
  );

  // Local credential file paths
  text = text.replace(
    /[^\s"']*?(?:token\.json|application_default_credentials\.json|oauth_config\.json|colab-cli-oauth-config\.json)/gi,
    '[REDACTED_CREDENTIAL_PATH]',
  );

  return text;
}
