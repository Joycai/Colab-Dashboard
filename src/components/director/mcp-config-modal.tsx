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
import {
  type McpServerDraft,
  McpServerForm,
  createEmptyMcpServerDraft,
} from '@/components/director/mcp/mcp-server-form';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import {
  SECRET_KEEP_SENTINEL,
  type McpDiscoveredTool,
  type PublicMcpServerConfig,
} from '@/lib/schemas/director';

interface McpConfigModalProps {
  open: boolean;
  servers: PublicMcpServerConfig[];
  onClose: () => void;
  onChanged: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

export function McpConfigModal({
  open,
  servers,
  onClose,
  onChanged,
  notify,
}: McpConfigModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [draft, setDraft] = useState<McpServerDraft>(() =>
    createEmptyMcpServerDraft(),
  );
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
        if (k) envObj[k] = row.value;
      }
      const headerObj: Record<string, string> = {};
      for (const row of draft.headerRows) {
        const k = row.key.trim();
        if (k) headerObj[k] = row.value;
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
        cwd:
          draft.transport === 'stdio'
            ? draft.cwd.trim() || undefined
            : undefined,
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
        notify({
          type: 'success',
          message: `已更新 MCP 服务「${payload.name}」`,
        });
      } else {
        await apiRequest<PublicMcpServerConfig>('/api/director/mcp/servers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify({
          type: 'success',
          message: `已添加 MCP 服务「${payload.name}」`,
        });
      }
      setDraft(createEmptyMcpServerDraft());
      await onChanged();
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '保存 MCP 配置失败',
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
      if (draft.id === server.id) setDraft(createEmptyMcpServerDraft());
      if (testResult?.serverId === server.id) setTestResult(null);
      notify({ type: 'success', message: `已删除 MCP 服务「${server.name}」` });
      await onChanged();
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '删除 MCP 服务失败',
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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mcp-config-title"
      onClose={onClose}
      className="m-auto w-[min(96vw,960px)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 id="mcp-config-title" className="text-sm font-semibold text-slate-900">
            MCP 生图 / 生视频服务配置
          </h2>
          <p className="text-xs text-slate-500">
            支持本地 Stdio 命令与远端 Streamable HTTP / SSE，密钥以 0600 权限本地保存并自动脱敏展示
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭 MCP 服务配置"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid max-h-[75vh] grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-[280px_1fr]">
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setDraft(createEmptyMcpServerDraft());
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

        <div className="space-y-4">
          <McpServerForm
            draft={draft}
            onChange={setDraft}
            saving={saving}
            onCancelEdit={() => setDraft(createEmptyMcpServerDraft())}
            onSave={() => void handleSave()}
          />

          {testResult && testResult.tools.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  已发现 {testResult.tools.length} 个 MCP 工具
                  {testResult.latencyMs > 0
                    ? `（${testResult.latencyMs}ms）`
                    : ''}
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
