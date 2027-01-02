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

  // Authorization / Cookie / X-Goog-Colab-Token / API key headers (including quoted Python/JSON dict keys)
  text = text.replace(
    /(['"]?)\b(Authorization|Proxy-Authorization|Cookie|Set-Cookie|X-Goog-Colab-Token|X-Api-Key|X-Auth-Token|Api-Key)\b\1\s*:\s*[^\r\n]+/gi,
    '$1$2$1: [REDACTED]',
  );

  // Bearer and Basic auth credentials
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
  text = text.replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [REDACTED]');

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
  // Keep benign phrases like `exit code=1` unredacted and preserve specific [REDACTED_*] markers.
  text = text.replace(
    /\b(access_token|refresh_token|id_token|client_secret|oauth_token|auth_code|oauth_code|api_key|secret_key|hf_token|password|secret|accessToken|refreshToken|apiKey|clientSecret|token)=(?!\[REDACTED)([^&\s"']+)/gi,
    '$1=[REDACTED]',
  );
  text = text.replace(
    /([?&])(code|key)=([^&\s"']+)/gi,
    '$1$2=[REDACTED]',
  );

  // JSON or Python-dict secret fields (avoid generic "code" which is used for error codes)
  text = text.replace(
    /(['"])(access_token|refresh_token|id_token|client_secret|oauth_token|token|auth_code|api_key|hf_token|password|secret|accessToken|refreshToken|apiKey|clientSecret|X-Goog-Colab-Token)\1\s*:\s*(['"])(?:\\.|(?!\3).)*\3/gi,
    '$1$2$1: $3[REDACTED]$3',
  );

  // Local credential file paths
  text = text.replace(
    /[^\s"']*?(?:token\.json|sessions\.json|application_default_credentials\.json|oauth_config\.json|colab-cli-oauth-config\.json)/gi,
    '[REDACTED_CREDENTIAL_PATH]',
  );

  return text;
}

/**
 * Scrubs explicit secret values (length >= 6) before running pattern-based redaction.
 */
export function redactWithExtraSecrets(
  input: string,
  secrets: readonly (string | undefined | null)[],
): string {
  if (!input) {
    return '';
  }
  let text = input;
  const uniqueSecrets = Array.from(
    new Set(
      secrets
        .filter((s): s is string => typeof s === 'string' && s.length >= 6)
        .sort((a, b) => b.length - a.length),
    ),
  );
  for (const secret of uniqueSecrets) {
    text = text.split(secret).join('[REDACTED]');
  }
  return redactSensitiveText(text);
}
