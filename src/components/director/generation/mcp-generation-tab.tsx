'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plug, Settings2 } from 'lucide-react';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type {
  McpCallResult,
  McpImageBinding,
  PublicMcpServerConfig,
} from '@/lib/schemas/director';
import type { PublicStudioAsset } from '@/lib/schemas/studio';
import type { SelectedReferenceItem } from '../project-asset-panel';

interface McpGenerationTabProps {
  projectId: string | null;
  activeShotId: string | null;
  prompt: string;
  refs: SelectedReferenceItem[];
  autoSaveDaily: boolean;
  mcpServers: PublicMcpServerConfig[];
  onOpenMcpConfig: () => void;
  onAddRefFromStudioAsset: (asset: PublicStudioAsset, label: string) => void;
  onSetFirstFrameFromStudioAsset: (
    asset: PublicStudioAsset,
    label: string,
  ) => void;
  onProjectMutated: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

export function McpGenerationTab({
  projectId,
  activeShotId,
  prompt,
  refs,
  autoSaveDaily,
  mcpServers,
  onOpenMcpConfig,
  onAddRefFromStudioAsset,
  onSetFirstFrameFromStudioAsset,
  onProjectMutated,
  notify,
}: McpGenerationTabProps) {
  const enabledMcpServers = useMemo(
    () => mcpServers.filter((s) => s.enabled),
    [mcpServers],
  );
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [selectedToolName, setSelectedToolName] = useState<string>('');
  const [toolArgs, setToolArgs] = useState<Record<string, unknown>>({});
  const [rawJsonOpen, setRawJsonOpen] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('{}');
  const [imageFieldName, setImageFieldName] = useState<string>('');
  const [imageEncoding, setImageEncoding] = useState<
    'local_path' | 'data_uri' | 'base64'
  >('data_uri');
  const [callingMcp, setCallingMcp] = useState(false);
  const [mcpResult, setMcpResult] = useState<McpCallResult | null>(null);

  useEffect(() => {
    if (enabledMcpServers.length === 0) {
      if (selectedServerId !== '') {
        setSelectedServerId('');
        setToolArgs({});
      }
      return;
    }
    if (!enabledMcpServers.some((s) => s.id === selectedServerId)) {
      setSelectedServerId(enabledMcpServers[0].id);
      setToolArgs({});
    }
  }, [enabledMcpServers, selectedServerId]);

  const activeServer = useMemo(
    () => enabledMcpServers.find((s) => s.id === selectedServerId) ?? null,
    [enabledMcpServers, selectedServerId],
  );

  useEffect(() => {
    if (!activeServer) {
      setSelectedToolName('');
      return;
    }
    if (!activeServer.cachedTools.some((t) => t.name === selectedToolName)) {
      setSelectedToolName(activeServer.cachedTools[0]?.name ?? '');
    }
  }, [activeServer, selectedToolName]);

  const activeTool = useMemo(
    () =>
      activeServer?.cachedTools.find((t) => t.name === selectedToolName) ??
      null,
    [activeServer, selectedToolName],
  );

  const toolProperties = useMemo(() => {
    const schema = activeTool?.inputSchema as
      | {
          properties?: Record<string, Record<string, unknown>>;
          required?: string[];
        }
      | undefined;
    const props = schema?.properties ?? {};
    const requiredSet = new Set(schema?.required ?? []);
    return Object.entries(props).map(([name, meta]) => ({
      name,
      meta,
      required: requiredSet.has(name),
    }));
  }, [activeTool]);

  useEffect(() => {
    setRawJsonText(JSON.stringify(toolArgs, null, 2));
  }, [toolArgs]);

  useEffect(() => {
    const guess = toolProperties.find((p) => /image|ref|frame/i.test(p.name));
    setImageFieldName(guess ? guess.name : '');
  }, [toolProperties]);

  const handleCallMcp = async () => {
    if (!activeServer || !selectedToolName) {
      notify({
        type: 'error',
        message: '请先选择已配置并测试通过的 MCP 服务和工具',
      });
      return;
    }

    let parsedArgs: Record<string, unknown> = toolArgs;
    if (rawJsonOpen) {
      try {
        parsedArgs = JSON.parse(rawJsonText) as Record<string, unknown>;
      } catch {
        notify({ type: 'error', message: '原始 JSON 参数格式有误' });
        return;
      }
    }

    const imageBindings: McpImageBinding[] = [];
    if (imageFieldName && refs.length > 0 && projectId) {
      const targetMeta = toolProperties.find(
        (p) => p.name === imageFieldName,
      )?.meta;
      const isArray = targetMeta?.type === 'array';
      const toBind = isArray ? refs : refs.slice(0, 1);
      for (const r of toBind) {
        imageBindings.push({
          fieldName: imageFieldName,
          isArray,
          encoding: imageEncoding,
          source:
            r.source.type === 'project_file'
              ? { type: 'project_file', projectId, relPath: r.source.relPath }
              : { type: 'studio_asset', assetId: r.source.assetId },
        });
      }
    }

    setCallingMcp(true);
    setMcpResult(null);
    try {
      const res = await apiRequest<McpCallResult>('/api/director/mcp/call', {
        method: 'POST',
        body: JSON.stringify({
          serverId: activeServer.id,
          toolName: selectedToolName,
          args: parsedArgs,
          imageBindings,
          saveToProject:
            autoSaveDaily && projectId
              ? {
                  projectId,
                  shotId: activeShotId ?? undefined,
                  targetDir: 'dailies',
                }
              : undefined,
        }),
      });
      setMcpResult(res);
      if (res.savedProjectFiles.length > 0) {
        await onProjectMutated();
      }
      notify({
        type: res.isError ? 'error' : 'success',
        message: res.isError
          ? 'MCP 工具返回错误，请查看下方输出'
          : `MCP 调用完成（${res.elapsedSec}s），获得 ${res.outputAssets.length} 个媒体产物`,
      });
    } catch (err) {
      notify({
        type: 'error',
        message:
          err instanceof ApiClientError ? err.message : '调用 MCP 工具失败',
      });
    } finally {
      setCallingMcp(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <select
          value={selectedServerId}
          onChange={(e) => {
            setSelectedServerId(e.target.value);
            setToolArgs({});
          }}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          {enabledMcpServers.length === 0 ? (
            <option value="">暂无已启用的 MCP 服务</option>
          ) : (
            enabledMcpServers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.transport})
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          onClick={onOpenMcpConfig}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Settings2 className="h-3.5 w-3.5" />
          <span>配置</span>
        </button>
      </div>

      {activeServer && (
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-700">
            MCP 工具
          </label>
          <select
            value={selectedToolName}
            onChange={(e) => {
              setSelectedToolName(e.target.value);
              setToolArgs({});
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
          >
            {activeServer.cachedTools.length === 0 ? (
              <option value="">请先在配置中点击「测试发现」</option>
            ) : (
              activeServer.cachedTools.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))
            )}
          </select>
          {activeTool?.description && (
            <p className="mt-1 text-[11px] text-slate-500">
              {activeTool.description}
            </p>
          )}
        </div>
      )}

      {toolProperties.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
          {toolProperties.map(({ name, meta, required }) => {
            const type = typeof meta.type === 'string' ? meta.type : 'string';
            const enumVals = Array.isArray(meta.enum) ? meta.enum : null;
            const val = toolArgs[name];
            const isPromptField = /prompt|text|description/i.test(name);

            return (
              <div key={name}>
                <div className="mb-0.5 flex items-center justify-between gap-1">
                  <label className="font-mono text-[10px] font-semibold text-slate-700">
                    {name}
                    {required && <span className="ml-0.5 text-rose-500">*</span>}
                  </label>
                  {isPromptField && (
                    <button
                      type="button"
                      onClick={() =>
                        setToolArgs((prev) => ({ ...prev, [name]: prompt }))
                      }
                      className="text-[10px] font-medium text-indigo-700 hover:underline"
                    >
                      填入当前提示词
                    </button>
                  )}
                </div>
                {enumVals ? (
                  <select
                    value={String(val ?? '')}
                    onChange={(e) =>
                      setToolArgs((prev) => ({
                        ...prev,
                        [name]: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="">默认</option>
                    {enumVals.map((ev) => (
                      <option key={String(ev)} value={String(ev)}>
                        {String(ev)}
                      </option>
                    ))}
                  </select>
                ) : type === 'boolean' ? (
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) =>
                      setToolArgs((prev) => ({
                        ...prev,
                        [name]: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                ) : type === 'number' || type === 'integer' ? (
                  <input
                    type="number"
                    step={type === 'integer' ? 1 : 'any'}
                    value={val === undefined ? '' : String(val)}
                    onChange={(e) => {
                      const num = Number(e.target.value);
                      setToolArgs((prev) => ({
                        ...prev,
                        [name]: e.target.value === '' ? undefined : num,
                      }));
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                  />
                ) : (
                  <input
                    type="text"
                    value={val === undefined ? '' : String(val)}
                    placeholder={
                      typeof meta.description === 'string'
                        ? meta.description.slice(0, 60)
                        : ''
                    }
                    onChange={(e) =>
                      setToolArgs((prev) => ({
                        ...prev,
                        [name]: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {refs.length > 0 && toolProperties.length > 0 && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-2">
          <div>
            <label className="mb-0.5 block text-[10px] font-medium text-indigo-800">
              绑定参考图到参数
            </label>
            <select
              value={imageFieldName}
              onChange={(e) => setImageFieldName(e.target.value)}
              className="w-full rounded border border-indigo-200 bg-white px-1.5 py-1 font-mono text-[11px]"
            >
              <option value="">不自动注入</option>
              {toolProperties.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-0.5 block text-[10px] font-medium text-indigo-800">
              传输编码
            </label>
            <select
              value={imageEncoding}
              onChange={(e) =>
                setImageEncoding(
                  e.target.value as 'local_path' | 'data_uri' | 'base64',
                )
              }
              className="w-full rounded border border-indigo-200 bg-white px-1.5 py-1 text-[11px]"
            >
              <option value="data_uri">Data URI</option>
              <option value="base64">纯 Base64</option>
              <option value="local_path">本地绝对路径</option>
            </select>
          </div>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setRawJsonOpen((o) => !o)}
          className="text-[11px] font-medium text-slate-600 hover:underline"
        >
          {rawJsonOpen ? '收起原始 JSON 参数' : '展开原始 JSON 参数编辑器'}
        </button>
        {rawJsonOpen && (
          <textarea
            rows={5}
            value={rawJsonText}
            onChange={(e) => setRawJsonText(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-950 p-2 font-mono text-[11px] text-slate-100"
          />
        )}
      </div>

      <button
        type="button"
        disabled={callingMcp || !activeServer || !selectedToolName}
        onClick={() => void handleCallMcp()}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {callingMcp ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plug className="h-4 w-4" />
        )}
        <span>{callingMcp ? '正在调用 MCP 工具…' : '调用 MCP 生成图片 / 视频'}</span>
      </button>

      {mcpResult && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span className="font-semibold">
              {mcpResult.serverName} · {mcpResult.toolName}
            </span>
            <span>{mcpResult.elapsedSec}s</span>
          </div>
          {mcpResult.outputAssets.map((asset) => (
            <div
              key={asset.id}
              className="overflow-hidden rounded-lg border border-slate-200 bg-white"
            >
              {asset.kind === 'video' ? (
                <video
                  src={asset.url}
                  controls
                  className="max-h-48 w-full bg-black"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={asset.url}
                  alt={asset.filename}
                  className="max-h-48 w-full bg-slate-100 object-contain"
                />
              )}
              <div className="flex gap-1 border-t border-slate-100 p-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onAddRefFromStudioAsset(asset, `MCP · ${asset.filename}`)
                  }
                  className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white"
                >
                  + 参考图
                </button>
                {asset.kind === 'image' && (
                  <button
                    type="button"
                    onClick={() =>
                      onSetFirstFrameFromStudioAsset(
                        asset,
                        `MCP · ${asset.filename}`,
                      )
                    }
                    className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-800"
                  >
                    设为 H3 首帧
                  </button>
                )}
              </div>
            </div>
          ))}
          {mcpResult.textOutputs.length > 0 && (
            <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-2 font-mono text-[10px] text-slate-700">
              {mcpResult.textOutputs.join('\n\n')}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
