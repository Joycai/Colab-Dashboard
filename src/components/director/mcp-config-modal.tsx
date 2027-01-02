'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  SECRET_KEEP_SENTINEL,
  type McpDiscoveredTool,
  type McpOutputKind,
  type McpTransportType,
  type PublicMcpServerConfig,
} from '@/lib/schemas/director';

interface KvRow {
  key: string;
  value: string;
  isKeptSecret?: boolean;
  maskedHint?: string;
}

interface McpConfigModalProps {
  open: boolean;
  servers: PublicMcpServerConfig[];
  onClose: () => void;
  onChanged: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

function emptyDraft() {
  return {
    id: null as string | null,
    name: '',
    enabled: true,
    transport: 'stdio' as McpTransportType,
    command: 'npx',
    argsText: '',
    cwd: '',
    url: '',
    defaultOutputKind: 'auto' as McpOutputKind,
    timeoutSec: 180,
    envRows: [] as KvRow[],
    headerRows: [] as KvRow[],
  };
}

export function McpConfigModal({
  open,
  servers,
  onClose,
  onChanged,
  notify,
}: McpConfigModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [draft, setDraft] = useState(() => emptyDraft());
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    serverId: string;
    latencyMs: number;
    tools: McpDiscoveredTool[];
  } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const loadForEdit = (server: PublicMcpServerConfig) => {
    setDraft({
      id: server.id,
      name: server.name,
      enabled: server.enabled,
      transport: server.transport,
      command: server.command ?? 'npx',
      argsText: (server.args ?? []).join('\n'),
      cwd: server.cwd ?? '',
      url: server.url ?? '',
      defaultOutputKind: server.defaultOutputKind,
      timeoutSec: Math.round((server.timeoutMs || 180_000) / 1000),
      envRows: server.envKeys.map((item) => ({
        key: item.key,
        value: SECRET_KEEP_SENTINEL,
        isKeptSecret: true,
        maskedHint: item.maskedValue,
      })),
      headerRows: server.headerKeys.map((item) => ({
        key: item.key,
        value: SECRET_KEEP_SENTINEL,
        isKeptSecret: true,
        maskedHint: item.maskedValue,
      })),
    });
    setTestResult({
      serverId: server.id,
      latencyMs: 0,
      tools: server.cachedTools,
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const envObj: Record<string, string> = {};
      for (const row of draft.envRows) {
        const k = row.key.trim();
        if (!k) continue;
        envObj[k] = row.value;
      }
      const headerObj: Record<string, string> = {};
      for (const row of draft.headerRows) {
        const k = row.key.trim();
        if (!k) continue;
        headerObj[k] = row.value;
      }
      const args = draft.argsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      const payload = {
        name: draft.name.trim(),
        enabled: draft.enabled,
        transport: draft.transport,
        command: draft.transport === 'stdio' ? draft.command.trim() : undefined,
        args: draft.transport === 'stdio' ? args : [],
        cwd: draft.transport === 'stdio' ? draft.cwd.trim() || undefined : undefined,
        env: draft.transport === 'stdio' ? envObj : undefined,
        url: draft.transport !== 'stdio' ? draft.url.trim() : undefined,
        headers: draft.transport !== 'stdio' ? headerObj : undefined,
        defaultOutputKind: draft.defaultOutputKind,
        timeoutMs: Math.min(600_000, Math.max(5_000, draft.timeoutSec * 1000)),
      };

      if (draft.id) {
        await apiRequest<PublicMcpServerConfig>(
          `/api/director/mcp/servers/${draft.id}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
        );
        notify({ type: 'success', message: `已更新 MCP 服务「${payload.name}」` });
      } else {
        await apiRequest<PublicMcpServerConfig>('/api/director/mcp/servers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify({ type: 'success', message: `已添加 MCP 服务「${payload.name}」` });
      }
      setDraft(emptyDraft());
      await onChanged();
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '保存 MCP 配置失败',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (server: PublicMcpServerConfig) => {
    try {
      await apiRequest(`/api/director/mcp/servers/${server.id}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      if (draft.id === server.id) setDraft(emptyDraft());
      if (testResult?.serverId === server.id) setTestResult(null);
      notify({ type: 'success', message: `已删除 MCP 服务「${server.name}」` });
      await onChanged();
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '删除 MCP 服务失败',
      });
    }
  };

  const handleTest = async (serverId: string) => {
    setTestingId(serverId);
    try {
      const res = await apiRequest<{
        ok: boolean;
        latencyMs: number;
        tools: McpDiscoveredTool[];
      }>(`/api/director/mcp/servers/${serverId}/test`, { method: 'POST' });
      setTestResult({ serverId, latencyMs: res.latencyMs, tools: res.tools });
      notify({
        type: 'success',
        message: `MCP 连通成功，发现 ${res.tools.length} 个工具（${res.latencyMs}ms）`,
      });
      await onChanged();
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : 'MCP 测试失败',
      });
    } finally {
      setTestingId(null);
    }
  };

  const updateKvRow = (
    field: 'envRows' | 'headerRows',
    idx: number,
    patch: Partial<KvRow>,
  ) => {
    setDraft((prev) => {
      const copy = [...prev[field]];
      copy[idx] = { ...copy[idx], ...patch };
      return { ...prev, [field]: copy };
    });
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="m-auto w-[min(96vw,960px)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            MCP 生图 / 生视频服务配置
          </h2>
          <p className="text-xs text-slate-500">
            支持本地 Stdio 命令与远端 Streamable HTTP / SSE，密钥以 0600 权限本地保存并自动脱敏展示
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid max-h-[75vh] grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-[280px_1fr]">
        {/* Left: server list */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setDraft(emptyDraft());
              setTestResult(null);
              setConfirmDeleteId(null);
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新增 MCP 服务</span>
          </button>

          {servers.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-center text-xs text-slate-500">
              尚未配置任何 MCP 服务
            </p>
          ) : (
            <div className="space-y-2">
              {servers.map((srv) => (
                <div
                  key={srv.id}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    draft.id === srv.id
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadForEdit(srv)}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {srv.name}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        {srv.transport}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      {srv.transport === 'stdio'
                        ? `${srv.command ?? ''} ${(srv.args ?? []).join(' ')}`
                        : srv.url}
                    </p>
                  </button>

                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <span className="text-[10px] text-slate-500">
                      {srv.cachedTools.length} 个工具
                      {srv.lastError ? ' · 上次异常' : ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={testingId === srv.id}
                        onClick={() => void handleTest(srv.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {testingId === srv.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        <span>测试发现</span>
                      </button>
                      {confirmDeleteId === srv.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(srv)}
                            className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700"
                          >
                            确认删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(srv.id)}
                          aria-label={`删除 ${srv.name}`}
                          className="rounded-md p-1 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: editor form */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                服务名称
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="例如：Nano Banana 生图 / 远端视频 MCP"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                传输协议
              </label>
              <select
                value={draft.transport}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    transport: e.target.value as McpTransportType,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="stdio">Stdio（本地命令启动）</option>
                <option value="streamable-http">Streamable HTTP（推荐远端）</option>
                <option value="sse">SSE（旧版 HTTP 事件流）</option>
              </select>
            </div>
          </div>

          {draft.transport === 'stdio' ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    启动命令 (Command)
                  </label>
                  <input
                    type="text"
                    value={draft.command}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, command: e.target.value }))
                    }
                    placeholder="npx / uvx / python3"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    工作目录 (可选 cwd)
                  </label>
                  <input
                    type="text"
                    value={draft.cwd}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, cwd: e.target.value }))
                    }
                    placeholder="/path/to/mcp-server"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  启动参数 Args（每行一个参数）
                </label>
                <textarea
                  rows={3}
                  value={draft.argsText}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, argsText: e.target.value }))
                  }
                  placeholder={'-y\n@example/image-mcp-server'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    环境变量 (Env)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        envRows: [...p.envRows, { key: '', value: '' }],
                      }))
                    }
                    className="text-[11px] font-medium text-sky-700 hover:underline"
                  >
                    + 添加变量
                  </button>
                </div>
                {draft.envRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        updateKvRow('envRows', idx, { key: e.target.value })
                      }
                      placeholder="API_KEY"
                      className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
                    />
                    <input
                      type="password"
                      value={row.isKeptSecret ? '' : row.value}
                      placeholder={
                        row.isKeptSecret
                          ? `已保存 (${row.maskedHint ?? '••••'})，留空保持不变`
                          : '输入值'
                      }
                      onChange={(e) =>
                        updateKvRow('envRows', idx, {
                          value: e.target.value,
                          isKeptSecret: false,
                        })
                      }
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          envRows: p.envRows.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  MCP 端点 URL
                </label>
                <input
                  type="url"
                  value={draft.url}
                  onChange={(e) => setDraft((p) => ({ ...p, url: e.target.value }))}
                  placeholder="https://example.com/mcp"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    HTTP 请求头 (Headers)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        headerRows: [...p.headerRows, { key: '', value: '' }],
                      }))
                    }
                    className="text-[11px] font-medium text-sky-700 hover:underline"
                  >
                    + 添加 Header
                  </button>
                </div>
                {draft.headerRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        updateKvRow('headerRows', idx, { key: e.target.value })
                      }
                      placeholder="Authorization"
                      className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
                    />
                    <input
                      type="password"
                      value={row.isKeptSecret ? '' : row.value}
                      placeholder={
                        row.isKeptSecret
                          ? `已保存 (${row.maskedHint ?? '••••'})，留空保持不变`
                          : 'Bearer sk-...'
                      }
                      onChange={(e) =>
                        updateKvRow('headerRows', idx, {
                          value: e.target.value,
                          isKeptSecret: false,
                        })
                      }
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          headerRows: p.headerRows.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                默认产物类型
              </label>
              <select
                value={draft.defaultOutputKind}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultOutputKind: e.target.value as McpOutputKind,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="auto">自动识别（图/视频）</option>
                <option value="image">图片</option>
                <option value="video">视频</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                超时时间（秒）
              </label>
              <input
                type="number"
                min={5}
                max={600}
                value={draft.timeoutSec}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    timeoutSec: Number.parseInt(e.target.value, 10) || 180,
                  }))
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <label className="flex items-end gap-2 pb-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, enabled: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>启用该服务</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            {draft.id && (
              <button
                type="button"
                onClick={() => setDraft(emptyDraft())}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                取消编辑
              </button>
            )}
            <button
              type="button"
              disabled={saving || !draft.name.trim()}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{draft.id ? '保存修改' : '添加 MCP 服务'}</span>
            </button>
          </div>

          {testResult && testResult.tools.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  已发现 {testResult.tools.length} 个 MCP 工具
                  {testResult.latencyMs > 0 ? `（${testResult.latencyMs}ms）` : ''}
                </span>
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {testResult.tools.map((tool) => (
                  <div
                    key={tool.name}
                    className="rounded-lg border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-800">
                      <Wrench className="h-3 w-3 text-emerald-600" />
                      <span>{tool.name}</span>
                    </div>
                    {tool.description && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                        {tool.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
