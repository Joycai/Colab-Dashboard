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

function copyDereferenced(src, dest, isWindows, ancestors = new Set()) {
  let stat;
  try {
    stat = fs.statSync(src);
  } catch {
    // Skip broken/dangling symlinks (e.g. unused optional platform targets).
    return;
  }

  if (stat.isDirectory()) {
    const real = fs.realpathSync(src);
    if (ancestors.has(real)) {
      return;
    }
    fs.mkdirSync(dest, { recursive: true });
    ancestors.add(real);
    try {
      for (const entry of fs.readdirSync(src)) {
        copyDereferenced(
          path.join(src, entry),
          path.join(dest, entry),
          isWindows,
          ancestors,
        );
      }
    } finally {
      ancestors.delete(real);
    }
    return;
  }

  if (stat.isFile()) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    if (!isWindows) {
      fs.chmodSync(dest, stat.mode & 0o777);
    }
  }
}

function assertNoSymlinks(rootDir) {
  const symlinks = [];
  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) {
      symlinks.push(path.relative(ROOT_DIR, current));
      continue;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(current)) {
        stack.push(path.join(current, entry));
      }
    }
  }
  if (symlinks.length > 0) {
    throw new Error(
      `Standalone bundle still contains ${symlinks.length} symlink(s) (Tauri skips symlinks):\n` +
        symlinks.slice(0, 10).join('\n'),
    );
  }
}

function copyPackageIfMissing(src, dest, isWindows) {
  if (fs.existsSync(dest)) {
    return;
  }
  copyDereferenced(src, dest, isWindows);
}

/**
 * Flattens pnpm's symlinked `.pnpm/<pkg>/node_modules/<pkg>` tree into a flat
 * `node_modules/` layout so Tauri's resource bundler (which skips symlinks)
 * produces a self-contained Next.js standalone server with working peer lookup.
 */
function stageFlatNodeModules(srcNodeModules, destNodeModules, isWindows) {
  fs.mkdirSync(destNodeModules, { recursive: true });

  const pnpmDir = path.join(srcNodeModules, '.pnpm');
  if (fs.existsSync(pnpmDir)) {
    for (const storeEntry of fs.readdirSync(pnpmDir)) {
      const storeNm = path.join(pnpmDir, storeEntry, 'node_modules');
      if (!fs.existsSync(storeNm)) {
        continue;
      }
      for (const item of fs.readdirSync(storeNm)) {
        const itemPath = path.join(storeNm, item);
        let lstat;
        try {
          lstat = fs.lstatSync(itemPath);
        } catch {
          continue;
        }
        if (item.startsWith('@') && !lstat.isSymbolicLink() && lstat.isDirectory()) {
          for (const scopedName of fs.readdirSync(itemPath)) {
            const scopedPath = path.join(itemPath, scopedName);
            let scopedStat;
            try {
              scopedStat = fs.lstatSync(scopedPath);
            } catch {
              continue;
            }
            if (!scopedStat.isSymbolicLink()) {
              copyPackageIfMissing(
                scopedPath,
                path.join(destNodeModules, item, scopedName),
                isWindows,
              );
            }
          }
        } else if (!lstat.isSymbolicLink()) {
          copyPackageIfMissing(
            itemPath,
            path.join(destNodeModules, item),
            isWindows,
          );
        }
      }
    }
  }

  for (const item of fs.readdirSync(srcNodeModules)) {
    if (item === '.pnpm' || item === '.bin') {
      continue;
    }
    const itemPath = path.join(srcNodeModules, item);
    if (item.startsWith('@')) {
      let stat;
      try {
        stat = fs.statSync(itemPath);
      } catch {
        continue;
      }
      if (stat.isDirectory()) {
        for (const scopedName of fs.readdirSync(itemPath)) {
          copyPackageIfMissing(
            path.join(itemPath, scopedName),
            path.join(destNodeModules, item, scopedName),
            isWindows,
          );
        }
      }
    } else {
      copyPackageIfMissing(
        itemPath,
        path.join(destNodeModules, item),
        isWindows,
      );
    }
  }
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
  fs.mkdirSync(STANDALONE_DEST, { recursive: true });

  for (const entry of fs.readdirSync(STANDALONE_SRC)) {
    if (entry === 'node_modules') {
      continue;
    }
    copyDereferenced(
      path.join(STANDALONE_SRC, entry),
      path.join(STANDALONE_DEST, entry),
      isWindows,
    );
  }

  const srcNm = path.join(STANDALONE_SRC, 'node_modules');
  const destNm = path.join(STANDALONE_DEST, 'node_modules');
  if (fs.existsSync(srcNm)) {
    stageFlatNodeModules(srcNm, destNm, isWindows);
  }

  if (fs.existsSync(STATIC_SRC)) {
    const staticDest = path.join(STANDALONE_DEST, '.next', 'static');
    copyDereferenced(STATIC_SRC, staticDest, isWindows);
  }

  if (fs.existsSync(PUBLIC_SRC)) {
    const publicDest = path.join(STANDALONE_DEST, 'public');
    copyDereferenced(PUBLIC_SRC, publicDest, isWindows);
  }

  // Documented macOS preload loaded via `node --require sidecar-preload.cjs server.js`
  // so Next.js cannot mutate `process.title` (which confuses LaunchServices) while
  // keeping `require.main === module` intact in standalone server.js.
  const preloadDest = path.join(STANDALONE_DEST, 'sidecar-preload.cjs');
  const preloadSource = `'use strict';
if (process.platform === 'darwin') {
  try {
    Object.defineProperty(process, 'title', {
      configurable: true,
      enumerable: true,
      get() {
        return 'node';
      },
      set() {},
    });
  } catch {
    // ignore if runtime already locked process.title
  }
}
`;
  fs.writeFileSync(preloadDest, preloadSource, { encoding: 'utf8', mode: 0o644 });

  assertNoSymlinks(STANDALONE_DEST);
  const requiredPkgs = [
    path.join(STANDALONE_DEST, 'node_modules', 'next', 'package.json'),
    path.join(STANDALONE_DEST, 'node_modules', 'styled-jsx', 'package.json'),
  ];
  for (const reqPkg of requiredPkgs) {
    if (!fs.existsSync(reqPkg)) {
      throw new Error(`Missing required package after staging standalone bundle: ${reqPkg}`);
    }
  }

  const nodeBinSrc = process.env.COLAB_DESKTOP_NODE_BIN?.trim() || process.execPath;
  if (!fs.existsSync(nodeBinSrc)) {
    throw new Error(`Node sidecar binary not found at: ${nodeBinSrc}`);
  }

  const expectedArch = triple.startsWith('aarch64')
    ? 'arm64'
    : triple.startsWith('x86_64')
      ? 'x64'
      : null;
  const expectedPlatform = triple.includes('apple-darwin')
    ? 'darwin'
    : triple.includes('windows')
      ? 'win32'
      : triple.includes('linux')
        ? 'linux'
        : null;
  const isCrossTarget =
    (expectedArch !== null && process.arch !== expectedArch) ||
    (expectedPlatform !== null && process.platform !== expectedPlatform);
  if (!process.env.COLAB_DESKTOP_NODE_BIN?.trim() && isCrossTarget) {
    throw new Error(
      `Cross-target Node sidecar mismatch: host is ${process.platform}-${process.arch} but target triple is ${triple}. Set COLAB_DESKTOP_NODE_BIN to the matching Node binary.`,
    );
  }

  const nodeBinName = `node-${triple}${isWindows ? '.exe' : ''}`;
  const nodeBinDest = path.join(BINARIES_DEST, nodeBinName);
  fs.mkdirSync(BINARIES_DEST, { recursive: true });
  fs.copyFileSync(nodeBinSrc, nodeBinDest);
  if (!isWindows) {
    fs.chmodSync(nodeBinDest, 0o755);
  }

  const nodeVersion = isCrossTarget
    ? `skipped (cross-target ${triple})`
    : execFileSync(nodeBinDest, ['-v'], {
        encoding: 'utf8',
      }).trim();

  console.log('[tauri-sidecar] Prepared successfully:');
  console.log(`  - Target triple : ${triple}`);
  console.log(`  - Node sidecar  : ${path.relative(ROOT_DIR, nodeBinDest)} (${nodeVersion})`);
  console.log(`  - Standalone    : ${path.relative(ROOT_DIR, STANDALONE_DEST)} (0 symlinks verified)`);
}

main();
