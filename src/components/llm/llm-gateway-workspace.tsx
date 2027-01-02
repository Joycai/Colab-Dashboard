'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { LlmEndpointCard } from '@/components/llm/llm-endpoint-card';
import { LlmModelConfigCard } from '@/components/llm/llm-model-config-card';
import { LlmRuntimeBar } from '@/components/llm/llm-runtime-bar';
import { LlmSmokeChatCard } from '@/components/llm/llm-smoke-chat-card';
import { useLlmGatewayRuntime } from '@/components/llm/use-llm-gateway-runtime';
import { DriveMountModal } from '@/components/studio/drive-mount-modal';
import { generateOpenAiClientSnippets } from '@/lib/deployments/hf-gguf-llm';

export {
  DEFAULT_LLM_MAX_TOKENS,
  DEFAULT_LLM_TEMPERATURE,
  parseLlmMaxTokens,
  parseLlmSmokeTestParams,
  parseLlmTemperature,
} from '@/components/llm/smoke-test-params';

export function LlmGatewayWorkspace() {
  const searchParams = useSearchParams();
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const runtime = useLlmGatewayRuntime({
    requestedPresetId: searchParams.get('presetId'),
    requestedSession: searchParams.get('session'),
  });

  const displayBaseUrl =
    runtime.snapshot?.baseUrl ??
    `http://127.0.0.1:${runtime.config.localPort}/v1`;
  const displayModelId =
    runtime.snapshot?.modelAlias ?? runtime.config.modelAlias;
  const displayApiKey = runtime.snapshot?.apiKey ?? null;

  const clientSnippets = useMemo(
    () =>
      generateOpenAiClientSnippets({
        baseUrl: displayBaseUrl,
        modelAlias: displayModelId,
        apiKey: displayApiKey,
      }),
    [displayBaseUrl, displayModelId, displayApiKey],
  );

  const serverReady = Boolean(runtime.snapshot?.serverReady);
  const tunnelConnected = runtime.snapshot?.tunnel?.status === 'connected';
  const validationError = runtime.validation.success
    ? null
    : (runtime.validation.error.issues[0]?.message ?? '部署参数格式无效');

  return (
    <div className="space-y-5">
      <LlmRuntimeBar
        gpuInstances={runtime.gpuInstances}
        selectedSession={runtime.selectedSession}
        onSelectSession={runtime.setSelectedSession}
        canInteract={runtime.canInteract}
        onOpenLaunch={() => runtime.openLaunchModal(runtime.launchDefaultPreset)}
        driveMounted={Boolean(runtime.snapshot?.driveMounted)}
        onOpenDriveModal={() => setDriveModalOpen(true)}
        llmPresets={runtime.llmPresets}
        selectedPresetId={runtime.selectedPresetId}
        onApplyPreset={runtime.handleApplyPreset}
        usage={runtime.usage}
        loadingSnapshot={runtime.loadingSnapshot}
        onRefreshSnapshot={() =>
          void runtime.fetchSnapshot(runtime.selectedSession)
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          <LlmModelConfigCard
            activeInstance={runtime.activeInstance}
            activeGpuProfile={runtime.activeGpuProfile}
            config={runtime.config}
            onChangeConfig={runtime.setConfig}
            useDriveCache={runtime.useDriveCache}
            onChangeUseDriveCache={runtime.setUseDriveCache}
            validationError={validationError}
            snapshot={runtime.snapshot}
            canInteract={runtime.canInteract}
            selectedSession={runtime.selectedSession}
            preparing={runtime.preparing}
            cancelling={runtime.cancelling}
            togglingTunnel={runtime.togglingTunnel}
            showLogs={runtime.showLogs}
            onToggleLogs={() => runtime.setShowLogs((v) => !v)}
            onPrepare={(opts) => void runtime.handlePrepare(opts)}
            onCancelPrepare={() => void runtime.handleCancelPrepare()}
            onTunnelAction={(action) => void runtime.handleTunnelAction(action)}
          />
        </div>

        <div className="space-y-5 lg:col-span-6">
          <LlmEndpointCard
            snapshot={runtime.snapshot}
            serverReady={serverReady}
            tunnelConnected={tunnelConnected}
            localPort={runtime.config.localPort}
            displayBaseUrl={displayBaseUrl}
            displayModelId={displayModelId}
            displayApiKey={displayApiKey}
            clientSnippets={clientSnippets}
          />

          <LlmSmokeChatCard
            selectedSession={runtime.selectedSession}
            model={displayModelId}
            serverReady={serverReady}
          />
        </div>
      </div>

      <DriveMountModal
        open={driveModalOpen}
        sessionName={runtime.selectedSession || null}
        onClose={() => setDriveModalOpen(false)}
        onMounted={() => {
          if (runtime.selectedSession) {
            void runtime.fetchSnapshot(runtime.selectedSession);
          }
        }}
      />
    </div>
  );
}
