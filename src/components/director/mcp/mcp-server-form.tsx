'use client';

import type { Dispatch, SetStateAction } from 'react';
import { Loader2 } from 'lucide-react';
import {
  KvListEditor,
  type KvRow,
} from '@/components/director/mcp/kv-list-editor';
import type { McpOutputKind, McpTransportType } from '@/lib/schemas/director';

export interface McpServerDraft {
  id: string | null;
  name: string;
  enabled: boolean;
  transport: McpTransportType;
  command: string;
  argsText: string;
  cwd: string;
  url: string;
  defaultOutputKind: McpOutputKind;
  timeoutSec: number;
  envRows: KvRow[];
  headerRows: KvRow[];
}

export function createEmptyMcpServerDraft(): McpServerDraft {
  return {
    id: null,
    name: '',
    enabled: true,
    transport: 'stdio',
    command: 'npx',
    argsText: '',
    cwd: '',
    url: '',
    defaultOutputKind: 'auto',
    timeoutSec: 180,
    envRows: [],
    headerRows: [],
  };
}

interface McpServerFormProps {
  draft: McpServerDraft;
  onChange: Dispatch<SetStateAction<McpServerDraft>>;
  saving: boolean;
  onCancelEdit: () => void;
  onSave: () => void;
}

export function McpServerForm({
  draft,
  onChange,
  saving,
  onCancelEdit,
  onSave,
}: McpServerFormProps) {
  const updateKvRow = (
    field: 'envRows' | 'headerRows',
    idx: number,
    patch: Partial<KvRow>,
  ) => {
    onChange((prev) => {
      const copy = [...prev[field]];
      copy[idx] = { ...copy[idx], ...patch };
      return { ...prev, [field]: copy };
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            服务名称
          </label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => onChange((p) => ({ ...p, name: e.target.value }))}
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
              onChange((p) => ({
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
                  onChange((p) => ({ ...p, command: e.target.value }))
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
                  onChange((p) => ({ ...p, cwd: e.target.value }))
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
                onChange((p) => ({ ...p, argsText: e.target.value }))
              }
              placeholder={'-y\n@example/image-mcp-server'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
            />
          </div>

          <KvListEditor
            title="环境变量 (Env)"
            addLabel="+ 添加变量"
            keyPlaceholder="API_KEY"
            valuePlaceholder="输入值"
            rows={draft.envRows}
            onAdd={() =>
              onChange((p) => ({
                ...p,
                envRows: [...p.envRows, { key: '', value: '' }],
              }))
            }
            onUpdate={(idx, patch) => updateKvRow('envRows', idx, patch)}
            onRemove={(idx) =>
              onChange((p) => ({
                ...p,
                envRows: p.envRows.filter((_, i) => i !== idx),
              }))
            }
          />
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
              onChange={(e) => onChange((p) => ({ ...p, url: e.target.value }))}
              placeholder="https://example.com/mcp"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
            />
          </div>

          <KvListEditor
            title="HTTP 请求头 (Headers)"
            addLabel="+ 添加 Header"
            keyPlaceholder="Authorization"
            valuePlaceholder="Bearer sk-..."
            rows={draft.headerRows}
            onAdd={() =>
              onChange((p) => ({
                ...p,
                headerRows: [...p.headerRows, { key: '', value: '' }],
              }))
            }
            onUpdate={(idx, patch) => updateKvRow('headerRows', idx, patch)}
            onRemove={(idx) =>
              onChange((p) => ({
                ...p,
                headerRows: p.headerRows.filter((_, i) => i !== idx),
              }))
            }
          />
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
              onChange((p) => ({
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
              onChange((p) => ({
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
              onChange((p) => ({ ...p, enabled: e.target.checked }))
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
            onClick={onCancelEdit}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            取消编辑
          </button>
        )}
        <button
          type="button"
          disabled={saving || !draft.name.trim()}
          onClick={onSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{draft.id ? '保存修改' : '添加 MCP 服务'}</span>
        </button>
      </div>
    </div>
  );
}
