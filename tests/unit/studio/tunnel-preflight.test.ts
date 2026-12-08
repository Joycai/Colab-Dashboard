import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildSafeColabProxyCommand,
  findColabSshPublicKey,
} from '@/server/studio/tunnel-manager';

let tempHome: string;

beforeEach(async () => {
  tempHome = await fs.mkdtemp(path.join(os.tmpdir(), 'colab-ssh-preflight-'));
});

afterEach(async () => {
  await fs.rm(tempHome, { recursive: true, force: true });
});

describe('Studio SSH tunnel preflight', () => {
  it('returns null when ~/.ssh does not exist or contains no default public key', async () => {
    await expect(findColabSshPublicKey(tempHome)).resolves.toBeNull();

    await fs.mkdir(path.join(tempHome, '.ssh'), { recursive: true });
    await fs.writeFile(path.join(tempHome, '.ssh', 'known_hosts'), '');
    await expect(findColabSshPublicKey(tempHome)).resolves.toBeNull();
  });

  it('falls back to id_ecdsa.pub when only ECDSA public key exists', async () => {
    const sshDir = path.join(tempHome, '.ssh');
    await fs.mkdir(sshDir, { recursive: true });
    const ecdsaPub = path.join(sshDir, 'id_ecdsa.pub');
    await fs.writeFile(ecdsaPub, 'ecdsa-sha2-nistp256 AAAAtest');

    await expect(findColabSshPublicKey(tempHome)).resolves.toBe(ecdsaPub);
  });

  it('prefers id_ed25519.pub over id_ecdsa.pub when both exist', async () => {
    const sshDir = path.join(tempHome, '.ssh');
    await fs.mkdir(sshDir, { recursive: true });
    const ed25519Pub = path.join(sshDir, 'id_ed25519.pub');
    const ecdsaPub = path.join(sshDir, 'id_ecdsa.pub');
    await fs.writeFile(ecdsaPub, 'ecdsa-sha2-nistp256 AAAAtest');
    await fs.writeFile(ed25519Pub, 'ssh-ed25519 AAAAtest');

    await expect(findColabSshPublicKey(tempHome)).resolves.toBe(ed25519Pub);
  });

  it('builds safe ProxyCommand without shell interpolation of sessionName', () => {
    expect(buildSafeColabProxyCommand('/usr/local/bin/colab', 'minimax-h3-9r3b')).toBe(
      "'/usr/local/bin/colab' ssh --proxy-mode -s minimax-h3-9r3b",
    );
    expect(() =>
      buildSafeColabProxyCommand('/usr/local/bin/colab', 'bad;rm -rf /'),
    ).toThrow();
  });
});
