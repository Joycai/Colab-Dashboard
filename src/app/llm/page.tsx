import { Suspense } from 'react';
import { LlmGatewayWorkspace } from '@/components/llm/llm-gateway-workspace';

export default function LlmPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          正在加载 LLM API 网关控制台…
        </div>
      }
    >
      <LlmGatewayWorkspace />
    </Suspense>
  );
}
