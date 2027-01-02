'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useConsole } from '@/components/console-provider';
import { LlmDeploymentGuideContent } from '@/components/presets/llm-deployment-guide-content';
import { MiniMaxH3DeploymentGuideContent } from '@/components/presets/minimax-h3-deployment-guide-content';
import { MiniMaxH3ImageDeploymentGuideContent } from '@/components/presets/minimax-h3-image-deployment-guide-content';
import { QwenImageEditDeploymentGuideContent } from '@/components/presets/qwen-image-edit-deployment-guide-content';

export function DeploymentGuideModal() {
  const { deploymentGuideTarget, closeDeploymentGuide } = useConsole();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const savingRef = useRef(false);

  const handleSavingChange = useCallback((next: boolean) => {
    savingRef.current = next;
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (deploymentGuideTarget && !dialog.open) {
      savingRef.current = false;
      dialog.showModal();
    } else if (!deploymentGuideTarget && dialog.open) {
      dialog.close();
    }
  }, [deploymentGuideTarget]);

  const templateId = deploymentGuideTarget?.preset.deployment?.templateId;
  const contentKey = deploymentGuideTarget
    ? `${deploymentGuideTarget.preset.id}:${deploymentGuideTarget.sessionName ?? ''}:${deploymentGuideTarget.gpuModel ?? ''}:${deploymentGuideTarget.highMem ?? ''}`
    : '';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="deployment-guide-title"
      onCancel={(e) => {
        if (savingRef.current) e.preventDefault();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (!savingRef.current) closeDeploymentGuide();
      }}
      className="m-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {deploymentGuideTarget &&
        (templateId === 'hf-gguf-llm' ? (
          <LlmDeploymentGuideContent
            key={contentKey}
            target={deploymentGuideTarget}
            onSavingChange={handleSavingChange}
          />
        ) : templateId === 'minimax-h3-image' ? (
          <MiniMaxH3ImageDeploymentGuideContent
            key={contentKey}
            target={deploymentGuideTarget}
            onSavingChange={handleSavingChange}
          />
        ) : templateId === 'qwen-image-edit-2511' ? (
          <QwenImageEditDeploymentGuideContent
            key={contentKey}
            target={deploymentGuideTarget}
            onSavingChange={handleSavingChange}
          />
        ) : (
          <MiniMaxH3DeploymentGuideContent
            key={contentKey}
            target={deploymentGuideTarget}
            onSavingChange={handleSavingChange}
          />
        ))}
    </dialog>
  );
}
