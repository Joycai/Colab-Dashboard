'use client';

import type { ReactNode } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { triggerTextDownload } from '@/lib/download';
import { useCopyFeedback } from '@/lib/hooks/use-copy-feedback';

export type GuideOutputTab = 'cli' | 'python' | 'notebook' | 'client';

export interface GuideCliStep {
  step: number;
  title: string;
  command: string;
  note: string;
}

export interface GuideClientSnippet {
  key: string;
  title: string;
  copyLabel: string;
  code: string;
}

interface OutputArtifactsSectionProps {
  title: string;
  keyPrefix: string;
  activeTab: GuideOutputTab;
  onTabChange: (tab: GuideOutputTab) => void;
  cliSteps: readonly GuideCliStep[];
  pythonScript: string;
  pythonFilename: string;
  pythonHint?: ReactNode;
  notebookJson: string;
  notebookFilename: string;
  notebookDescription: ReactNode;
  notebookCells?: readonly string[];
  clientSnippets?: readonly GuideClientSnippet[];
}

export function OutputArtifactsSection({
  title,
  keyPrefix,
  activeTab,
  onTabChange,
  cliSteps,
  pythonScript,
  pythonFilename,
  pythonHint,
  notebookJson,
  notebookFilename,
  notebookDescription,
  notebookCells,
  clientSnippets,
}: OutputArtifactsSectionProps) {
  const { copiedKey, copyText } = useCopyFeedback(1_600);

  const tabs: Array<{ id: GuideOutputTab; label: string }> = [
    { id: 'cli', label: clientSnippets ? 'CLI 步骤' : 'CLI 执行步骤' },
    { id: 'python', label: clientSnippets ? 'Python 脚本' : 'Python 脚本 (.py)' },
    {
      id: 'notebook',
      label: clientSnippets ? 'Colab Notebook' : 'Colab Notebook (.ipynb)',
    },
  ];
  if (clientSnippets && clientSnippets.length > 0) {
    tabs.push({ id: 'client', label: '本地调用代码' });
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-medium">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'cli' && (
        <div className="space-y-2.5">
          {cliSteps.map((step) => {
            const stepKey = `${keyPrefix}-step-${step.step}`;
            return (
              <div
                key={step.step}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    步骤 {step.step}：{step.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(stepKey, step.command)}
                    className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === stepKey ? (
                      <>
                        <Check
                          key="check"
                          className="copy-icon-pop h-3 w-3 text-emerald-600"
                        />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                        <span>复制命令</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                  {step.command}
                </pre>
                <p className="mt-1.5 text-[11px] text-slate-500">{step.note}</p>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'python' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-600">
              {pythonHint ?? (
                <>
                  保存为{' '}
                  <span className="font-mono font-semibold">
                    {pythonFilename}
                  </span>{' '}
                  后可直接配合{' '}
                  <span className="font-mono">
                    colab exec -f {pythonFilename} --timeout 0
                  </span>{' '}
                  运行。
                </>
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText(`${keyPrefix}-python`, pythonScript)}
                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedKey === `${keyPrefix}-python` ? (
                  <>
                    <Check
                      key="check"
                      className="copy-icon-pop h-3 w-3 text-emerald-600"
                    />
                    <span>已复制</span>
                  </>
                ) : (
                  <>
                    <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                    <span>复制脚本</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    pythonFilename,
                    pythonScript,
                    'text/x-python;charset=utf-8',
                  )
                }
                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                <span>下载 {pythonFilename}</span>
              </button>
            </div>
          </div>
          <pre className="max-h-64 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
            {pythonScript}
          </pre>
        </div>
      )}

      {activeTab === 'notebook' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900">
                标准 4-Cell Colab Notebook（nbformat 4.5）
              </p>
              <p className="text-[11px] text-slate-600">
                {notebookDescription}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(`${keyPrefix}-notebook`, notebookJson)
                }
                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedKey === `${keyPrefix}-notebook` ? (
                  <>
                    <Check
                      key="check"
                      className="copy-icon-pop h-3 w-3 text-emerald-600"
                    />
                    <span>已复制 JSON</span>
                  </>
                ) : (
                  <>
                    <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                    <span>复制 .ipynb</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    notebookFilename,
                    notebookJson,
                    'application/x-ipynb+json;charset=utf-8',
                  )
                }
                className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                <span>下载 {notebookFilename}</span>
              </button>
            </div>
          </div>

          {notebookCells && notebookCells.length > 0 && (
            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {notebookCells.map((label) => (
                <li
                  key={label}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700"
                >
                  {label}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {activeTab === 'client' && clientSnippets && (
        <div className="space-y-3">
          {clientSnippets.map((snippet) => {
            const snippetKey = `${keyPrefix}-${snippet.key}`;
            return (
              <div
                key={snippet.key}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {snippet.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(snippetKey, snippet.code)}
                    className="btn-press inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === snippetKey ? (
                      <>
                        <Check
                          key="check"
                          className="copy-icon-pop h-3 w-3 text-emerald-600"
                        />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy key="copy" className="copy-icon-pop h-3 w-3" />
                        <span>{snippet.copyLabel}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                  {snippet.code}
                </pre>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
