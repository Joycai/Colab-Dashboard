'use client';

import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ShieldCheck,
} from 'lucide-react';
import type { SnippetTab } from '@/components/llm/smoke-test-params';
import { useCopyFeedback } from '@/lib/hooks/use-copy-feedback';
import type { LlmRuntimeSnapshot } from '@/lib/schemas/llm';

interface LlmEndpointCardProps {
  snapshot: LlmRuntimeSnapshot | null;
  serverReady: boolean;
  tunnelConnected: boolean;
  localPort: number;
  displayBaseUrl: string;
  displayModelId: string;
  displayApiKey: string | null;
  clientSnippets: {
    pythonSdk: string;
    curl: string;
    guiConfigSummary: string;
  };
}

export function LlmEndpointCard({
  snapshot,
  serverReady,
  tunnelConnected,
  localPort,
  displayBaseUrl,
  displayModelId,
  displayApiKey,
  clientSnippets,
}: LlmEndpointCardProps) {
  const [snippetTab, setSnippetTab] = useState<SnippetTab>('python');
  const { copiedKey, copyText } = useCopyFeedback(1_600);

  const activeSnippet =
    snippetTab === 'python'
      ? clientSnippets.pythonSdk
      : snippetTab === 'curl'
        ? clientSnippets.curl
        : clientSnippets.guiConfigSummary;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4.5 w-4.5 text-slate-800" />
          <h2 className="text-sm font-semibold text-slate-900">
            2. 本地 OpenAI API 接入端点
          </h2>
        </div>

        {serverReady ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>/health 与 /v1/models 就绪</span>
          </span>
        ) : tunnelConnected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
            <span>隧道已通，等待远端服务</span>
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            未连接隧道
          </span>
        )}
      </div>

      {snapshot?.tunnel?.portFallback && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          首选本地端口 {localPort} 已被占用，已自动改用空闲回环端口{' '}
          <span className="font-mono font-semibold">
            {snapshot.tunnel.localPort}
          </span>
          。
        </div>
      )}

      <div className="space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
              API Base URL（仅供本机回环调用）
            </p>
            <p className="truncate font-mono text-xs font-semibold text-slate-900">
              {displayBaseUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyText('base-url', displayBaseUrl)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            {copiedKey === 'base-url' ? (
              <>
                <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                <span>已复制</span>
              </>
            ) : (
              <>
                <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                <span>复制</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-slate-500">Model ID</p>
              <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                {displayModelId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('model-id', displayModelId)}
              className="rounded border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
              title="复制 Model ID"
            >
              {copiedKey === 'model-id' ? (
                <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
              ) : (
                <Copy key="copy" className="copy-icon-pop h-3 w-3" />
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] font-medium text-slate-500">API Key</p>
              <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                {displayApiKey ? displayApiKey : '无需校验（可填 sk-colab-local）'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void copyText('api-key', displayApiKey ?? 'sk-colab-local')
              }
              className="rounded border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
              title="复制 API Key"
            >
              {copiedKey === 'api-key' ? (
                <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
              ) : (
                <Copy key="copy" className="copy-icon-pop h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        {snapshot && snapshot.loadedModels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
            <span>已探测 /v1/models：</span>
            {snapshot.loadedModels.map((m) => (
              <span
                key={m}
                className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700"
              >
                {m}
              </span>
            ))}
          </div>
        )}

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-medium">
              {(
                [
                  { id: 'python', label: 'Python SDK' },
                  { id: 'curl', label: 'cURL' },
                  { id: 'gui', label: '客户端配置' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSnippetTab(t.id)}
                  className={`rounded-md px-2 py-1 ${
                    snippetTab === t.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                void copyText(`snippet-${snippetTab}`, activeSnippet)
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedKey === `snippet-${snippetTab}` ? (
                <>
                  <Check key="check" className="copy-icon-pop h-3 w-3 text-emerald-600" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                  <span>复制代码</span>
                </>
              )}
            </button>
          </div>

          <pre className="max-h-44 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
            {activeSnippet}
          </pre>
        </div>
      </div>
    </section>
  );
}
