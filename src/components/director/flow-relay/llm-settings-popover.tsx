'use client';

import {
  SECRET_KEEP_SENTINEL,
  type DirectorLlmMode,
  type PublicDirectorLlmConfig,
} from '@/lib/schemas/director';

interface LlmSettingsPopoverProps {
  llmMode: DirectorLlmMode;
  llmConfig: PublicDirectorLlmConfig | null;
  showLlmSettings: boolean;
  sendFramesToVision: boolean;
  onToggleSendFrames: (checked: boolean) => void;
  draftBaseUrl: string;
  onChangeBaseUrl: (value: string) => void;
  draftModel: string;
  onChangeModel: (value: string) => void;
  draftApiKey: string;
  onChangeApiKey: (value: string) => void;
  draftVision: boolean;
  onChangeVision: (checked: boolean) => void;
  savingCfg: boolean;
  onSaveConfig: () => void;
}

export function LlmSettingsPopover({
  llmMode,
  llmConfig,
  showLlmSettings,
  sendFramesToVision,
  onToggleSendFrames,
  draftBaseUrl,
  onChangeBaseUrl,
  draftModel,
  onChangeModel,
  draftApiKey,
  onChangeApiKey,
  draftVision,
  onChangeVision,
  savingCfg,
  onSaveConfig,
}: LlmSettingsPopoverProps) {
  if (!showLlmSettings && llmMode !== 'openai-compatible') {
    return null;
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
      {llmMode === 'openai-compatible' && (
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[10px] text-slate-600">
            {llmConfig?.model ?? 'gemini-2.5-flash'} ·{' '}
            {llmConfig?.hasApiKey ? '已配 Key' : '未配 Key'}
          </span>
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-700">
            <input
              type="checkbox"
              checked={sendFramesToVision}
              onChange={(e) => onToggleSendFrames(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            <span>将抽取尾帧发给视觉模型</span>
          </label>
        </div>
      )}

      {showLlmSettings && (
        <div className="space-y-2 border-t border-slate-200 pt-2">
          <input
            type="url"
            value={draftBaseUrl}
            onChange={(e) => onChangeBaseUrl(e.target.value)}
            placeholder="https://generativelanguage.googleapis.com/v1beta/openai"
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={draftModel}
              onChange={(e) => onChangeModel(e.target.value)}
              placeholder="gemini-2.5-flash"
              className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
            />
            <div className="flex items-center gap-1">
              <input
                type="password"
                value={draftApiKey === SECRET_KEEP_SENTINEL ? '' : draftApiKey}
                onChange={(e) => onChangeApiKey(e.target.value)}
                placeholder={
                  llmConfig?.hasApiKey && draftApiKey === SECRET_KEEP_SENTINEL
                    ? `已保存 (${llmConfig.maskedApiKey})，留空保留`
                    : '输入 API Key'
                }
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
              />
              {llmConfig?.hasApiKey && draftApiKey === SECRET_KEEP_SENTINEL && (
                <button
                  type="button"
                  onClick={() => onChangeApiKey('')}
                  className="shrink-0 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-1 text-[10px] font-medium text-rose-700 hover:bg-rose-100"
                >
                  清空
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={draftVision}
                onChange={(e) => onChangeVision(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300"
              />
              <span>支持视觉多模态 (image_url)</span>
            </label>
            <button
              type="button"
              disabled={savingCfg}
              onClick={onSaveConfig}
              className="rounded-md bg-slate-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {savingCfg ? '保存中…' : '保存配置'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
