import { describe, expect, it } from 'vitest';
import {
  parseHelpCommands,
  parseSessionLinesWithDiagnostics,
} from '@/server/colab/parsers';
import { redactSensitiveText, redactWithExtraSecrets } from '@/server/colab/redactor';

describe('parsers & redactor hardening regressions', () => {
  it('parses plain Typer/Click Commands sections without Unicode box chars', () => {
    const plainHelp = [
      'Usage: colab [OPTIONS] COMMAND [ARGS]...',
      '',
      'Commands:',
      '  sessions   List active sessions',
      '  status     Show session status',
      '  usage      Show compute units',
      '',
      'Options:',
      '  --help     Show this message and exit.',
    ].join('\n');

    expect(parseHelpCommands(plainHelp)).toEqual(['sessions', 'status', 'usage']);
  });

  it('surfaces parseStatus=degraded when sessions output is non-empty and unparseable', () => {
    const degraded = parseSessionLinesWithDiagnostics(
      'unexpected new CLI table format: foo | bar | baz',
    );
    expect(degraded.parseStatus).toBe('degraded');
    expect(degraded.instances).toEqual([]);
    expect(degraded.unmatchedLines.length).toBeGreaterThan(0);

    const empty = parseSessionLinesWithDiagnostics('[colab] No active sessions.');
    expect(empty.parseStatus).toBe('ok');
    expect(empty.instances).toEqual([]);
  });

  it('redacts quoted headers, Basic auth, sessions.json, and extra secrets without corrupting exit code=1', () => {
    const raw = [
      "headers={'X-Goog-Colab-Token': 'xsrf-secret-999'}",
      'Authorization: Basic dXNlcjpzZWNyZXQ=',
      'reading /home/alice/.config/colab-cli/sessions.json',
      'process exited with exit code=1 and {"code": "INVALID_INPUT"}',
      'custom vendor token myCustomSecretTokenValue',
    ].join('\n');

    const cleaned = redactWithExtraSecrets(raw, ['myCustomSecretTokenValue']);
    expect(cleaned).not.toContain('xsrf-secret-999');
    expect(cleaned).not.toContain('dXNlcjpzZWNyZXQ=');
    expect(cleaned).not.toContain('sessions.json');
    expect(cleaned).not.toContain('myCustomSecretTokenValue');
    expect(cleaned).toContain('exit code=1');
    expect(cleaned).toContain('"code": "INVALID_INPUT"');

    expect(redactSensitiveText('https://example.test/?code=4/0AsecretCode')).not.toContain(
      '4/0AsecretCode',
    );
  });

  it('redacts lastExecution lines in sessions parser and Python single-quoted dict secrets', () => {
    const output = [
      '[my-sess] ep-123 | Hardware: A100 | Shape: High-RAM | Variant: GPU | Status: idle',
      '  Last Execution: python3 run.py --token=ya29.superSecretTokenValue1234',
    ].join('\n');
    const parsed = parseSessionLinesWithDiagnostics(output);
    expect(parsed.instances).toHaveLength(1);
    expect(parsed.instances[0].lastExecution).not.toContain(
      'ya29.superSecretTokenValue1234',
    );

    const pyDict =
      "{'access_token': 'py_tok_secret', 'apiKey': 'camel_secret'}";
    const redactedDict = redactSensitiveText(pyDict);
    expect(redactedDict).not.toContain('py_tok_secret');
    expect(redactedDict).not.toContain('camel_secret');

    expect(
      redactSensitiveText("Proxy-Authorization: Basic abcdef1234"),
    ).not.toContain('abcdef1234');
    expect(
      redactSensitiveText("X-Auth-Token: xauth-secret"),
    ).not.toContain('xauth-secret');
  });
});
