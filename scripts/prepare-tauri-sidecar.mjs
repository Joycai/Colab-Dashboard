import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const NEXT_DIR = path.join(ROOT_DIR, '.next');
const STANDALONE_SRC = path.join(NEXT_DIR, 'standalone');
const STATIC_SRC = path.join(NEXT_DIR, 'static');
const PUBLIC_SRC = path.join(ROOT_DIR, 'public');

const TAURI_DIR = path.join(ROOT_DIR, 'src-tauri');
const STANDALONE_DEST = path.join(TAURI_DIR, 'resources', 'standalone');
const BINARIES_DEST = path.join(TAURI_DIR, 'binaries');

function detectTargetTriple() {
  const fromEnv = process.env.TAURI_ENV_TARGET_TRIPLE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const output = execFileSync('rustc', ['-vV'], { encoding: 'utf8' });
  const match = /^host:\s*(\S+)$/m.exec(output);
  if (!match) {
    throw new Error('Could not determine Rust host target triple from `rustc -vV`.');
  }
  return match[1];
}

function main() {
  const skipBuild = process.argv.includes('--skip-build');
  const triple = detectTargetTriple();
  const isWindows = triple.includes('windows');

  if (!skipBuild) {
    console.log('[tauri-sidecar] Running `pnpm build`...');
    execFileSync(isWindows ? 'pnpm.cmd' : 'pnpm', ['build'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: isWindows,
    });
  } else {
    console.log('[tauri-sidecar] Skipping build (--skip-build).');
  }

  const serverJs = path.join(STANDALONE_SRC, 'server.js');
  if (!fs.existsSync(serverJs)) {
    throw new Error(
      `Missing ${serverJs}. Ensure next.config.ts has output: 'standalone' and build succeeded.`,
    );
  }

  console.log(`[tauri-sidecar] Staging standalone bundle -> ${STANDALONE_DEST}`);
  fs.rmSync(STANDALONE_DEST, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(STANDALONE_DEST), { recursive: true });
  fs.cpSync(STANDALONE_SRC, STANDALONE_DEST, {
    recursive: true,
    dereference: true,
  });

  if (fs.existsSync(STATIC_SRC)) {
    const staticDest = path.join(STANDALONE_DEST, '.next', 'static');
    fs.mkdirSync(path.dirname(staticDest), { recursive: true });
    fs.cpSync(STATIC_SRC, staticDest, {
      recursive: true,
      dereference: true,
    });
  }

  if (fs.existsSync(PUBLIC_SRC)) {
    const publicDest = path.join(STANDALONE_DEST, 'public');
    fs.cpSync(PUBLIC_SRC, publicDest, {
      recursive: true,
      dereference: true,
    });
  }

  const nodeBinSrc = process.env.COLAB_DESKTOP_NODE_BIN?.trim() || process.execPath;
  if (!fs.existsSync(nodeBinSrc)) {
    throw new Error(`Node sidecar binary not found at: ${nodeBinSrc}`);
  }

  const nodeBinName = `node-${triple}${isWindows ? '.exe' : ''}`;
  const nodeBinDest = path.join(BINARIES_DEST, nodeBinName);
  fs.mkdirSync(BINARIES_DEST, { recursive: true });
  fs.copyFileSync(nodeBinSrc, nodeBinDest);
  if (!isWindows) {
    fs.chmodSync(nodeBinDest, 0o755);
  }

  const nodeVersion = execFileSync(nodeBinDest, ['-v'], {
    encoding: 'utf8',
  }).trim();

  console.log('[tauri-sidecar] Prepared successfully:');
  console.log(`  - Target triple : ${triple}`);
  console.log(`  - Node sidecar  : ${path.relative(ROOT_DIR, nodeBinDest)} (${nodeVersion})`);
  console.log(`  - Standalone    : ${path.relative(ROOT_DIR, STANDALONE_DEST)}`);
}

main();
