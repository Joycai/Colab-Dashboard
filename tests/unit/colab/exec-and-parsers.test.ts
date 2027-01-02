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
});
