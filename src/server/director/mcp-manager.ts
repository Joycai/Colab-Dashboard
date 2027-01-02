import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { FORBIDDEN_MCP_ENV_KEYS } from '@/lib/schemas/director';
import type {
  McpCallRequest,
  McpCallResult,
  McpDiscoveredTool,
  McpImageBinding,
  McpServerConfig,
  ProjectMediaFile,
} from '@/lib/schemas/director';
import type { PublicStudioAsset, StudioAssetKind } from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText, redactWithExtraSecrets } from '@/server/colab/redactor';
import { assertSafeOutboundUrl, fetchWithSafeRedirects } from '@/server/http/url-guard';
import {
  getAssetWithAbsolutePath,
  MAX_VIDEO_UPLOAD_BYTES,
  saveOutputAsset,
  toPublicAsset,
} from '@/server/studio/asset-store';
import { getMcpServerById, updateMcpServerToolsCache } from './mcp-store';
import { buildProjectFileUrl } from './project-scanner';
import {
  resolveProjectRoot,
  resolveSafeExistingProjectPath,
  resolveSafeWritableProjectPath,
} from './project-store';

function inferMimeFromPath(filePath: string): {
  mimeType: string;
  kind: StudioAssetKind;
  ext: string;
} {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') {
    return { mimeType: 'image/jpeg', kind: 'image', ext: 'jpg' };
  }
  if (ext === '.webp') {
    return { mimeType: 'image/webp', kind: 'image', ext: 'webp' };
  }
  if (ext === '.mp4') {
    return { mimeType: 'video/mp4', kind: 'video', ext: 'mp4' };
  }
  if (ext === '.mov') {
    return { mimeType: 'video/quicktime', kind: 'video', ext: 'mov' };
  }
  if (ext === '.webm') {
    return { mimeType: 'video/webm', kind: 'video', ext: 'webm' };
  }
  return { mimeType: 'image/png', kind: 'image', ext: 'png' };
}

const DISALLOWED_STDIO_SHELLS = new Set([
  'sh',
  'bash',
  'zsh',
  'dash',
  'fish',
  'csh',
  'tcsh',
  'cmd',
  'cmd.exe',
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
]);

const SENSITIVE_HOST_ENV_PREFIXES = [
  'COLAB_',
  'AWS_',
  'GOOGLE_',
  'OPENAI_',
  'ANTHROPIC_',
  'HF_TOKEN',
  'HUGGING_FACE',
  'GITHUB_TOKEN',
];

function buildStdioEnv(extraEnv: Record<string, string>): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v !== 'string') continue;
    const upper = k.toUpperCase();
    if (SENSITIVE_HOST_ENV_PREFIXES.some((prefix) => upper.startsWith(prefix))) {
      continue;
    }
    merged[k] = v;
  }
  for (const [k, v] of Object.entries(extraEnv)) {
    if (FORBIDDEN_MCP_ENV_KEYS.has(k.toUpperCase())) {
      continue;
    }
    merged[k] = v;
  }
  return merged;
}

function serverSecretValues(server: McpServerConfig): string[] {
  return [
    ...Object.values(server.env ?? {}),
    ...Object.values(server.headers ?? {}),
  ];
}

function isPathInsideAnyRoot(realPath: string, allowedRoots: string[]): boolean {
  const normalized = path.resolve(realPath);
  return allowedRoots.some((root) => {
    const r = path.resolve(root);
    return normalized === r || normalized.startsWith(`${r}${path.sep}`);
  });
}

const ALLOWED_MEDIA_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.mp4',
  '.mov',
  '.webm',
]);

function detectMediaBuffer(buffer: Buffer): {
  mimeType: string;
  kind: StudioAssetKind;
  ext: string;
} | null {
  if (buffer.length >= 8) {
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return { mimeType: 'image/png', kind: 'image', ext: 'png' };
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { mimeType: 'image/jpeg', kind: 'image', ext: 'jpg' };
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { mimeType: 'image/webp', kind: 'image', ext: 'webp' };
    }
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp'
  ) {
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand.startsWith('qt')) {
      return { mimeType: 'video/quicktime', kind: 'video', ext: 'mov' };
    }
    return { mimeType: 'video/mp4', kind: 'video', ext: 'mp4' };
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { mimeType: 'video/webm', kind: 'video', ext: 'webm' };
  }
  return null;
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label}超时（${Math.round(timeoutMs / 1000)}s）`));
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function connectMcpClient(server: McpServerConfig): Promise<Client> {
  const client = new Client(
    { name: 'colab-dashboard-director', version: '0.1.0' },
    { capabilities: {} },
  );

  let transport:
    | StdioClientTransport
    | SSEClientTransport
    | StreamableHTTPClientTransport;

  if (server.transport === 'stdio') {
    const cmd = server.command?.trim() ?? '';
    if (!cmd || /[;&|`$\r\n]/.test(cmd)) {
      throw new ColabAdapterError('INVALID_INPUT', '非法的 MCP stdio 启动命令');
    }
    const baseName = path.basename(cmd).toLowerCase();
    if (DISALLOWED_STDIO_SHELLS.has(baseName)) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        `出于安全考虑，禁止将 shell 解释器（${baseName}）作为 MCP 启动命令`,
      );
    }
    if (!path.isAbsolute(cmd) && cmd.split(/[\\/]/).includes('..')) {
      throw new ColabAdapterError('INVALID_INPUT', 'MCP 相对启动命令不能包含 ..');
    }
    let validatedCwd: string | undefined;
    if (server.cwd) {
      try {
        const cwdStat = await fs.stat(server.cwd);
        if (!cwdStat.isDirectory()) {
          throw new ColabAdapterError('INVALID_INPUT', 'MCP 工作目录不是有效的文件夹');
        }
        validatedCwd = server.cwd;
      } catch (err) {
        if (err instanceof ColabAdapterError) throw err;
        throw new ColabAdapterError('INVALID_INPUT', 'MCP 工作目录不存在或无权访问');
      }
    }
    transport = new StdioClientTransport({
      command: cmd,
      args: server.args ?? [],
      cwd: validatedCwd,
      env: buildStdioEnv(server.env ?? {}),
      stderr: 'pipe',
    });
  } else {
    if (!server.url) {
      throw new ColabAdapterError('INVALID_INPUT', 'MCP HTTP/SSE 地址不能为空');
    }
    const url = await assertSafeOutboundUrl(server.url, { allowLoopback: true });
    const requestInit: RequestInit = {
      ...(Object.keys(server.headers ?? {}).length > 0
        ? { headers: { ...server.headers } }
        : {}),
      redirect: 'manual',
    };
    const safeFetch: typeof fetch = (input, init) => {
      const target =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      return fetchWithSafeRedirects(target, init, { allowLoopback: true });
    };

    transport =
      server.transport === 'sse'
        ? new SSEClientTransport(url, { requestInit, fetch: safeFetch })
        : new StreamableHTTPClientTransport(url, { requestInit, fetch: safeFetch });
  }

  try {
    await withTimeout(client.connect(transport), 20_000, '连接 MCP 服务');
    return client;
  } catch (err) {
    await client.close().catch(() => undefined);
    await transport.close?.().catch(() => undefined);
    throw err;
  }
}

export async function testMcpServer(
  serverId: string,
  dataDir?: string,
): Promise<{
  ok: boolean;
  latencyMs: number;
  tools: McpDiscoveredTool[];
}> {
  const server = await getMcpServerById(serverId, dataDir);
  if (!server) {
    throw new ColabAdapterError('SESSION_NOT_FOUND', '未找到指定的 MCP 服务配置');
  }

  const startedAt = Date.now();
  let client: Client | null = null;
  try {
    client = await connectMcpClient(server);
    const listed = await withTimeout(client.listTools(), 20_000, '拉取 MCP 工具列表');
    const tools: McpDiscoveredTool[] = (listed.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema:
        t.inputSchema && typeof t.inputSchema === 'object'
          ? (t.inputSchema as Record<string, unknown>)
          : {},
    }));
    await updateMcpServerToolsCache(serverId, { tools, lastError: null }, dataDir);
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      tools,
    };
  } catch (err) {
    const msg = redactWithExtraSecrets(
      err instanceof Error ? err.message : '连接 MCP 服务失败',
      serverSecretValues(server),
    ).slice(0, 800);
    await updateMcpServerToolsCache(serverId, { lastError: msg }, dataDir);
    throw new ColabAdapterError('CLI_EXEC_ERROR', `MCP 连接测试失败：${msg}`);
  } finally {
    if (client) {
      await client.close().catch(() => undefined);
    }
  }
}

async function resolveImageBindingValue(
  binding: McpImageBinding,
  dataDir?: string,
): Promise<string> {
  let absPath: string;
  let mimeType: string;

  if (binding.source.type === 'project_file') {
    const root = await resolveProjectRoot(binding.source.projectId, dataDir);
    absPath = await resolveSafeExistingProjectPath(root, binding.source.relPath);
    mimeType = inferMimeFromPath(absPath).mimeType;
  } else {
    const found = await getAssetWithAbsolutePath(binding.source.assetId, dataDir);
    if (!found) {
      throw new ColabAdapterError(
        'INVALID_INPUT',
        `找不到参考素材：${binding.source.assetId}`,
      );
    }
    absPath = found.absolutePath;
    mimeType = found.asset.mimeType;
  }

  if (binding.encoding === 'local_path') {
    return absPath;
  }
  const buf = await fs.readFile(absPath);
  const b64 = buf.toString('base64');
  if (binding.encoding === 'base64') {
    return b64;
  }
  return `data:${mimeType};base64,${b64}`;
}

async function downloadRemoteMedia(urlString: string): Promise<{
  buffer: Buffer;
  filename: string;
  mimeType: string;
  kind: StudioAssetKind;
} | null> {
  try {
    const url = await assertSafeOutboundUrl(urlString, { allowLoopback: false });
    const res = await fetchWithSafeRedirects(
      url.toString(),
      { signal: AbortSignal.timeout(30_000) },
      { allowLoopback: false },
    );
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_VIDEO_UPLOAD_BYTES) return null;
    const buffer = Buffer.from(arr);
    const detected = detectMediaBuffer(buffer);
    if (!detected) return null;

    const rawBase = path.basename(url.pathname).replace(/[^\w.\-]+/g, '_');
    const rawName = rawBase || `mcp_output.${detected.ext}`;
    return {
      buffer,
      filename: rawName,
      mimeType: detected.mimeType,
      kind: detected.kind,
    };
  } catch {
    return null;
  }
}

function collectMediaRefsFromJson(node: unknown, out: Set<string>): void {
  if (!node) return;
  if (typeof node === 'string') {
    if (
      /^https?:\/\/\S+\.(?:png|jpe?g|webp|mp4|webm|mov)(?:[?#]\S*)?$/i.test(node) ||
      /^\/[^\s"'<>]+\.(?:png|jpe?g|webp|mp4|webm|mov)$/i.test(node)
    ) {
      out.add(node);
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectMediaRefsFromJson(item, out);
    }
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (
        typeof v === 'string' &&
        /url|path|file|image|video/i.test(k) &&
        (v.startsWith('http://') || v.startsWith('https://') || v.startsWith('/'))
      ) {
        out.add(v);
      } else {
        collectMediaRefsFromJson(v, out);
      }
    }
  }
}

function sanitizeDailyPrefix(raw?: string): string {
  const cleaned = (raw ?? 'mcp')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'mcp';
}

export async function copyStudioAssetToProjectDaily(
  input: {
    projectId: string;
    assetId: string;
    shotId?: string;
    label?: string;
  },
  dataDir?: string,
): Promise<ProjectMediaFile> {
  const projectRoot = await resolveProjectRoot(input.projectId, dataDir);
  const found = await getAssetWithAbsolutePath(input.assetId, dataDir);
  if (!found) {
    throw new ColabAdapterError('SESSION_NOT_FOUND', '未找到对应的生成素材');
  }

  const ext = path.extname(found.asset.filename).toLowerCase() || (found.asset.kind === 'video' ? '.mp4' : '.png');
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const prefix = sanitizeDailyPrefix(input.shotId || input.label || 'daily');
  const suffix = randomUUID().slice(0, 6);
  const filename = `${prefix}_${stamp}_${suffix}${ext}`;
  const relPath = `05_outputs/dailies/${filename}`;
  const absTarget = await resolveSafeWritableProjectPath(projectRoot, relPath);

  await fs.mkdir(path.dirname(absTarget), { recursive: true });
  await fs.copyFile(found.absolutePath, absTarget);
  const stat = await fs.stat(absTarget);

  return {
    relPath,
    name: filename,
    group: 'dailies',
    kind: found.asset.kind,
    ext,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    url: buildProjectFileUrl(input.projectId, relPath),
  };
}

export async function callMcpMediaTool(
  request: McpCallRequest,
  dataDir?: string,
): Promise<McpCallResult> {
  const server = await getMcpServerById(request.serverId, dataDir);
  if (!server) {
    throw new ColabAdapterError('SESSION_NOT_FOUND', '未找到指定的 MCP 服务配置');
  }
  if (!server.enabled) {
    throw new ColabAdapterError('INVALID_INPUT', `MCP 服务「${server.name}」当前已禁用`);
  }

  const startedAt = Date.now();
  const resolvedArgs: Record<string, unknown> = { ...request.args };

  for (const binding of request.imageBindings ?? []) {
    const val = await resolveImageBindingValue(binding, dataDir);
    if (binding.isArray) {
      const existing = Array.isArray(resolvedArgs[binding.fieldName])
        ? [...(resolvedArgs[binding.fieldName] as unknown[])]
        : [];
      existing.push(val);
      resolvedArgs[binding.fieldName] = existing;
    } else {
      resolvedArgs[binding.fieldName] = val;
    }
  }

  let client: Client | null = null;
  try {
    client = await connectMcpClient(server);
    const result = await client.callTool(
      {
        name: request.toolName,
        arguments: resolvedArgs,
      },
      undefined,
      { timeout: server.timeoutMs },
    );

    const textOutputs: string[] = [];
    const outputAssets: PublicStudioAsset[] = [];
    const fakeJobId = randomUUID();
    const discoveredRefs = new Set<string>();

    const content = Array.isArray(result.content) ? result.content : [];
    for (const item of content) {
      if (!item || typeof item !== 'object') continue;
      const typed = item as Record<string, unknown>;

      if (typed.type === 'image' && typeof typed.data === 'string') {
        const mime =
          typeof typed.mimeType === 'string' && typed.mimeType.startsWith('image/')
            ? typed.mimeType
            : 'image/png';
        const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
        const buffer = Buffer.from(typed.data, 'base64');
        const saved = await saveOutputAsset(
          {
            jobId: fakeJobId,
            buffer,
            filename: `mcp_${randomUUID().slice(0, 8)}.${ext}`,
            mimeType: mime,
            kind: 'image',
          },
          dataDir,
        );
        outputAssets.push(toPublicAsset(saved));
        continue;
      }

      if (typed.type === 'resource' && typed.resource && typeof typed.resource === 'object') {
        const resObj = typed.resource as Record<string, unknown>;
        if (typeof resObj.blob === 'string') {
          const mime =
            typeof resObj.mimeType === 'string' ? resObj.mimeType : 'image/png';
          const kind: StudioAssetKind = mime.startsWith('video/') ? 'video' : 'image';
          const ext = kind === 'video' ? 'mp4' : mime.includes('jpeg') ? 'jpg' : 'png';
          const saved = await saveOutputAsset(
            {
              jobId: fakeJobId,
              buffer: Buffer.from(resObj.blob, 'base64'),
              filename: `mcp_res_${randomUUID().slice(0, 8)}.${ext}`,
              mimeType: mime,
              kind,
            },
            dataDir,
          );
          outputAssets.push(toPublicAsset(saved));
        } else if (typeof resObj.uri === 'string') {
          discoveredRefs.add(resObj.uri);
        }
        continue;
      }

      if (typed.type === 'text' && typeof typed.text === 'string') {
        const rawText = typed.text;
        textOutputs.push(redactSensitiveText(rawText).slice(0, 4000));

        try {
          const parsedJson = JSON.parse(rawText) as unknown;
          collectMediaRefsFromJson(parsedJson, discoveredRefs);
        } catch {
          for (const m of rawText.matchAll(
            /https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp|mp4|webm|mov)(?:[?#][^\s"'<>]*)?/gi,
          )) {
            discoveredRefs.add(m[0]);
          }
          for (const m of rawText.matchAll(
            /file:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp|mp4|webm|mov)/gi,
          )) {
            discoveredRefs.add(m[0]);
          }
        }
      }
    }

    for (const ref of discoveredRefs) {
      if (ref.startsWith('http://') || ref.startsWith('https://')) {
        const downloaded = await downloadRemoteMedia(ref);
        if (downloaded) {
          const saved = await saveOutputAsset(
            {
              jobId: fakeJobId,
              buffer: downloaded.buffer,
              filename: downloaded.filename,
              mimeType: downloaded.mimeType,
              kind: downloaded.kind,
            },
            dataDir,
          );
          outputAssets.push(toPublicAsset(saved));
        }
        continue;
      }

      // Remote MCP servers (http/sse) must never trigger arbitrary local file reads.
      if (server.transport !== 'stdio') {
        continue;
      }

      const localPath = ref.startsWith('file://') ? new URL(ref).pathname : ref;
      const ext = path.extname(localPath).toLowerCase();
      if (!ALLOWED_MEDIA_EXTS.has(ext)) {
        continue;
      }
      try {
        // Confine stdio local media ingestion to tmpdir, configured server cwd, or active project root.
        const allowedRoots: string[] = [];
        for (const candidateRoot of [
          os.tmpdir(),
          server.cwd,
          request.saveToProject
            ? await resolveProjectRoot(request.saveToProject.projectId, dataDir).catch(() => undefined)
            : undefined,
        ]) {
          if (!candidateRoot) continue;
          try {
            allowedRoots.push(await fs.realpath(candidateRoot));
          } catch {
            // skip missing roots
          }
        }
        const realLocalPath = await fs.realpath(localPath);
        if (!isPathInsideAnyRoot(realLocalPath, allowedRoots)) {
          continue;
        }
        const stat = await fs.stat(realLocalPath);
        if (!stat.isFile() || stat.size === 0 || stat.size > MAX_VIDEO_UPLOAD_BYTES) {
          continue;
        }
        const buf = await fs.readFile(realLocalPath);
        const detected = detectMediaBuffer(buf);
        if (!detected) {
          continue;
        }
        const saved = await saveOutputAsset(
          {
            jobId: fakeJobId,
            buffer: buf,
            filename: path.basename(realLocalPath),
            mimeType: detected.mimeType,
            kind: detected.kind,
          },
          dataDir,
        );
        outputAssets.push(toPublicAsset(saved));
      } catch {
        // ignore unreachable local references
      }
    }

    const savedProjectFiles: ProjectMediaFile[] = [];
    if (request.saveToProject && outputAssets.length > 0) {
      for (const asset of outputAssets) {
        const copied = await copyStudioAssetToProjectDaily(
          {
            projectId: request.saveToProject.projectId,
            assetId: asset.id,
            shotId: request.saveToProject.shotId,
            label: server.name,
          },
          dataDir,
        );
        savedProjectFiles.push(copied);
      }
    }

    return {
      serverId: server.id,
      serverName: server.name,
      toolName: request.toolName,
      elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
      isError: Boolean(result.isError),
      textOutputs,
      outputAssets,
      savedProjectFiles,
    };
  } catch (err) {
    if (err instanceof ColabAdapterError) throw err;
    const msg = redactWithExtraSecrets(
      err instanceof Error ? err.message : '调用 MCP 工具失败',
      serverSecretValues(server),
    ).slice(0, 800);
    throw new ColabAdapterError('CLI_EXEC_ERROR', `调用 MCP 工具失败：${msg}`);
  } finally {
    if (client) {
      await client.close().catch(() => undefined);
    }
  }
}
