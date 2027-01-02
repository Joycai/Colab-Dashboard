import 'server-only';
import { randomUUID } from 'node:crypto';
import type { StudioAssetKind } from '@/lib/schemas/studio';
import { ColabAdapterError } from '@/server/colab/errors';
import { redactSensitiveText } from '@/server/colab/redactor';
import { assertLoopbackHttpUrl } from '@/server/http/url-guard';

export interface ComfyOutputFileRef {
  filename: string;
  subfolder: string;
  type: string;
  kind: StudioAssetKind;
}

export async function getSystemStats(baseUrl: string): Promise<unknown> {
  assertLoopbackHttpUrl(baseUrl);
  const resp = await fetch(`${baseUrl}/system_stats`, {
    signal: AbortSignal.timeout(4_000),
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `ComfyUI /system_stats 响应异常（HTTP ${resp.status}）`,
    );
  }
  return resp.json();
}

export async function getObjectInfo(
  baseUrl: string,
  nodeClass?: string,
): Promise<Record<string, unknown>> {
  assertLoopbackHttpUrl(baseUrl);
  const endpoint = nodeClass
    ? `${baseUrl}/object_info/${encodeURIComponent(nodeClass)}`
    : `${baseUrl}/object_info`;
  const resp = await fetch(endpoint, {
    signal: AbortSignal.timeout(8_000),
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `查询 ComfyUI 节点信息失败（HTTP ${resp.status}）`,
    );
  }
  return (await resp.json()) as Record<string, unknown>;
}

export function extractChoiceListFromObjectInfo(
  objectInfo: Record<string, unknown>,
  nodeClass: string,
  inputKey: string,
): string[] {
  const nodeMeta = objectInfo[nodeClass] as
    | { input?: { required?: Record<string, unknown> } }
    | undefined;
  const spec = nodeMeta?.input?.required?.[inputKey];
  if (Array.isArray(spec) && Array.isArray(spec[0])) {
    return spec[0].filter((item): item is string => typeof item === 'string');
  }
  return [];
}

export async function uploadMediaToComfy(
  baseUrl: string,
  input: { buffer: Buffer; filename: string; mimeType: string },
): Promise<string> {
  assertLoopbackHttpUrl(baseUrl);
  const form = new FormData();
  const blob = new Blob([new Uint8Array(input.buffer)], {
    type: input.mimeType,
  });
  form.append('image', blob, input.filename);
  form.append('type', 'input');
  form.append('overwrite', 'true');

  const resp = await fetch(`${baseUrl}/upload/image`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(90_000),
    cache: 'no-store',
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `上传输入素材至 ComfyUI 失败（HTTP ${resp.status}）`,
      { details: redactSensitiveText(text) || undefined },
    );
  }

  const data = (await resp.json()) as {
    name?: string;
    subfolder?: string;
  };
  if (!data.name) {
    throw new ColabAdapterError('CLI_EXEC_ERROR', 'ComfyUI 未返回上传文件名');
  }
  return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}

export async function uploadImageToComfy(
  baseUrl: string,
  input: { buffer: Buffer; filename: string; mimeType: string },
): Promise<string> {
  return uploadMediaToComfy(baseUrl, input);
}

export async function queueComfyPrompt(
  baseUrl: string,
  workflow: Record<string, unknown>,
  clientId = randomUUID(),
): Promise<{ promptId: string }> {
  assertLoopbackHttpUrl(baseUrl);
  const resp = await fetch(`${baseUrl}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: workflow,
      client_id: clientId,
    }),
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `提交 ComfyUI 生成任务失败（HTTP ${resp.status}）`,
      { details: redactSensitiveText(errBody).slice(0, 2000) || undefined },
    );
  }

  const parsed = (await resp.json()) as {
    prompt_id?: string;
    node_errors?: unknown;
  };
  if (!parsed.prompt_id) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      'ComfyUI 未返回有效的 prompt_id',
      {
        details: parsed.node_errors
          ? redactSensitiveText(JSON.stringify(parsed.node_errors))
          : undefined,
      },
    );
  }

  return { promptId: parsed.prompt_id };
}

export async function getComfyQueue(baseUrl: string): Promise<{
  runningCount: number;
  pendingCount: number;
  runningPromptIds: string[];
}> {
  assertLoopbackHttpUrl(baseUrl);
  const resp = await fetch(`${baseUrl}/queue`, {
    signal: AbortSignal.timeout(5_000),
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `查询 ComfyUI 队列状态失败（HTTP ${resp.status}）`,
    );
  }
  const data = (await resp.json()) as {
    queue_running?: unknown[][];
    queue_pending?: unknown[][];
  };
  const running = Array.isArray(data.queue_running) ? data.queue_running : [];
  const pending = Array.isArray(data.queue_pending) ? data.queue_pending : [];
  const runningPromptIds = running
    .map((item) => (Array.isArray(item) && typeof item[1] === 'string' ? item[1] : null))
    .filter((id): id is string => Boolean(id));

  return {
    runningCount: running.length,
    pendingCount: pending.length,
    runningPromptIds,
  };
}

export interface ComfyHistoryEntry {
  status?: {
    status_str?: string;
    completed?: boolean;
    messages?: unknown[];
  };
  outputs?: Record<string, Record<string, unknown>>;
}

export async function getComfyHistory(
  baseUrl: string,
  promptId: string,
): Promise<ComfyHistoryEntry | null> {
  assertLoopbackHttpUrl(baseUrl);
  const resp = await fetch(
    `${baseUrl}/history/${encodeURIComponent(promptId)}`,
    {
      signal: AbortSignal.timeout(8_000),
      cache: 'no-store',
    },
  );
  if (resp.status === 404) {
    return null;
  }
  if (!resp.ok) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `查询 ComfyUI 任务历史失败（HTTP ${resp.status}）`,
    );
  }
  const data = (await resp.json()) as Record<string, ComfyHistoryEntry>;
  return data[promptId] ?? null;
}

export function extractComfyOutputFiles(
  historyEntry: ComfyHistoryEntry,
): ComfyOutputFileRef[] {
  const outputs = historyEntry.outputs ?? {};
  const results: ComfyOutputFileRef[] = [];

  for (const nodeOutput of Object.values(outputs)) {
    if (!nodeOutput || typeof nodeOutput !== 'object') continue;

    for (const bucketKey of ['videos', 'gifs', 'images']) {
      const items = nodeOutput[bucketKey];
      if (!Array.isArray(items)) continue;

      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as {
          filename?: unknown;
          subfolder?: unknown;
          type?: unknown;
        };
        if (typeof item.filename !== 'string' || !item.filename) continue;

        const lower = item.filename.toLowerCase();
        const isVideo =
          lower.endsWith('.mp4') ||
          lower.endsWith('.webm') ||
          lower.endsWith('.mov') ||
          bucketKey === 'videos';
        const isImage =
          lower.endsWith('.png') ||
          lower.endsWith('.jpg') ||
          lower.endsWith('.jpeg') ||
          lower.endsWith('.webp');

        if (!isVideo && !isImage) continue;

        results.push({
          filename: item.filename,
          subfolder: typeof item.subfolder === 'string' ? item.subfolder : '',
          type: typeof item.type === 'string' ? item.type : 'output',
          kind: isVideo ? 'video' : 'image',
        });
      }
    }
  }

  return results;
}

const MAX_COMFY_OUTPUT_BYTES = 250 * 1024 * 1024; // 250 MiB

export async function downloadComfyOutputFile(
  baseUrl: string,
  ref: { filename: string; subfolder: string; type: string },
  signal?: AbortSignal,
): Promise<Buffer> {
  assertLoopbackHttpUrl(baseUrl);
  const params = new URLSearchParams({
    filename: ref.filename,
    subfolder: ref.subfolder,
    type: ref.type,
  });

  const timeoutSignal = AbortSignal.timeout(60_000);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  const resp = await fetch(`${baseUrl}/view?${params.toString()}`, {
    signal: combinedSignal,
    cache: 'no-store',
  });

  if (!resp.ok) {
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      `下载 ComfyUI 输出产物失败（HTTP ${resp.status}）`,
    );
  }

  const contentLength = Number.parseInt(
    resp.headers.get('content-length') ?? '',
    10,
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_COMFY_OUTPUT_BYTES) {
    await resp.body?.cancel().catch(() => undefined);
    throw new ColabAdapterError(
      'CLI_EXEC_ERROR',
      'ComfyUI 输出产物超过大小上限（250 MB）',
    );
  }

  if (!resp.body) {
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength > MAX_COMFY_OUTPUT_BYTES) {
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        'ComfyUI 输出产物超过大小上限（250 MB）',
      );
    }
    return Buffer.from(arrayBuf);
  }

  const reader = resp.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_COMFY_OUTPUT_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new ColabAdapterError(
        'CLI_EXEC_ERROR',
        'ComfyUI 输出产物超过大小上限（250 MB）',
      );
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, totalBytes);
}

export async function interruptComfyExecution(baseUrl: string): Promise<void> {
  assertLoopbackHttpUrl(baseUrl);
  await fetch(`${baseUrl}/interrupt`, {
    method: 'POST',
    signal: AbortSignal.timeout(5_000),
    cache: 'no-store',
  }).catch(() => undefined);
}
