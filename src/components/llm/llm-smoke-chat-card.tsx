'use client';

import { useState } from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';
import {
  DEFAULT_LLM_MAX_TOKENS,
  DEFAULT_LLM_TEMPERATURE,
  parseLlmMaxTokens,
  parseLlmSmokeTestParams,
  parseLlmTemperature,
} from '@/components/llm/smoke-test-params';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import type { LlmChatResponse } from '@/lib/schemas/llm';

interface LlmSmokeChatCardProps {
  selectedSession: string;
  model: string;
  serverReady: boolean;
}

export function LlmSmokeChatCard({
  selectedSession,
  model,
  serverReady,
}: LlmSmokeChatCardProps) {
  const [systemPrompt, setSystemPrompt] = useState(
    'You are a helpful assistant.',
  );
  const [prompt, setPrompt] = useState(
    '请用中文简短自我介绍，并确认当前 OpenAI API 通路工作正常。',
  );
  const [temperatureText, setTemperatureText] = useState(
    String(DEFAULT_LLM_TEMPERATURE),
  );
  const [maxTokensText, setMaxTokensText] = useState(
    String(DEFAULT_LLM_MAX_TOKENS),
  );
  const [chatting, setChatting] = useState(false);
  const [chatResult, setChatResult] = useState<LlmChatResponse | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const handleSendTestChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || chatting || !prompt.trim()) return;
    const { temperature, maxTokens } = parseLlmSmokeTestParams({
      temperatureText,
      maxTokensText,
    });
    setTemperatureText(String(temperature));
    setMaxTokensText(String(maxTokens));
    setChatting(true);
    setChatError(null);
    try {
      const result = await apiRequest<LlmChatResponse>('/api/llm/chat', {
        method: 'POST',
        body: JSON.stringify({
          sessionName: selectedSession,
          model,
          systemPrompt: systemPrompt.trim() || undefined,
          prompt: prompt.trim(),
          temperature,
          maxTokens,
        }),
      });
      setChatResult(result);
    } catch (err) {
      setChatError(
        err instanceof ApiClientError ? err.message : '发送测试对话失败',
      );
    } finally {
      setChatting(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4.5 w-4.5 text-slate-800" />
          <h2 className="text-sm font-semibold text-slate-900">
            3. OpenAI API 对话冒烟测试台
          </h2>
        </div>
        <span className="text-[11px] text-slate-500">
          验证 /v1/chat/completions 连通性与吐字速度
        </span>
      </div>

      <form onSubmit={handleSendTestChat} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="space-y-1 sm:col-span-6">
            <label
              htmlFor="llm-chat-system"
              className="block text-[11px] font-medium text-slate-700"
            >
              System Prompt（可选）
            </label>
            <input
              id="llm-chat-system"
              type="text"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>
          <div className="space-y-1 sm:col-span-3">
            <label
              htmlFor="llm-chat-temp"
              className="block text-[11px] font-medium text-slate-700"
            >
              Temperature
            </label>
            <input
              id="llm-chat-temp"
              type="number"
              min={0}
              max={2}
              step="any"
              value={temperatureText}
              onChange={(e) => setTemperatureText(e.target.value)}
              onBlur={() =>
                setTemperatureText(String(parseLlmTemperature(temperatureText)))
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div className="space-y-1 sm:col-span-3">
            <label
              htmlFor="llm-chat-max-tokens"
              className="block text-[11px] font-medium text-slate-700"
            >
              Max Tokens
            </label>
            <input
              id="llm-chat-max-tokens"
              type="number"
              min={16}
              max={4096}
              step={1}
              value={maxTokensText}
              onChange={(e) => setMaxTokensText(e.target.value)}
              onBlur={() =>
                setMaxTokensText(String(parseLlmMaxTokens(maxTokensText)))
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="llm-chat-prompt"
            className="block text-[11px] font-medium text-slate-700"
          >
            测试提示词
          </label>
          <textarea
            id="llm-chat-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setPrompt(
                '请使用 Python 实现一个支持自定义比较键的快速排序函数，并给出时间复杂度分析。',
              )
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
          >
            填入代码测试题
          </button>
          <button
            type="submit"
            disabled={!serverReady || chatting || !prompt.trim()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {chatting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>等待模型响应…</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>发送测试请求</span>
              </>
            )}
          </button>
        </div>
      </form>

      {chatError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {chatError}
        </div>
      )}

      {chatResult && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="font-mono font-semibold text-slate-800">
              model: {chatResult.model}
            </span>
            <div className="flex flex-wrap items-center gap-2 font-mono">
              <span>{chatResult.latencyMs} ms</span>
              {chatResult.tokensPerSecond ? (
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
                  {chatResult.tokensPerSecond} tok/s
                </span>
              ) : null}
              {chatResult.usage ? (
                <span>
                  tokens: {chatResult.usage.promptTokens}+
                  {chatResult.usage.completionTokens}
                </span>
              ) : null}
            </div>
          </div>

          {chatResult.reasoningContent && (
            <details className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
              <summary className="cursor-pointer font-medium text-slate-700">
                模型思考过程（reasoning_content）
              </summary>
              <pre className="mt-1.5 whitespace-pre-wrap font-mono leading-relaxed">
                {chatResult.reasoningContent}
              </pre>
            </details>
          )}

          <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 leading-relaxed text-slate-900">
            {chatResult.content}
          </div>
        </div>
      )}
    </section>
  );
}
