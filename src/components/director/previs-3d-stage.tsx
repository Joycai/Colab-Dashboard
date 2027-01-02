'use client';

import { Loader2 } from 'lucide-react';
import { PrevisOutliner } from '@/components/director/previs/previs-outliner';
import { PrevisToolbar } from '@/components/director/previs/previs-toolbar';
import {
  type ActivePrevisModel,
  type OutlinerItem,
  PREVIS_ASPECT_RATIOS,
} from '@/components/director/previs/three-helpers';
import { usePrevisScene } from '@/components/director/previs/use-previs-scene';
import type { BlenderCameraNote } from '@/lib/schemas/director';

export type { ActivePrevisModel, OutlinerItem };

export interface Previs3DStageProps {
  active?: boolean;
  activeModel: ActivePrevisModel | null;
  cameras: BlenderCameraNote[];
  loadingModel?: boolean;
  standeeRequest?: { nonce: number; label: string; imageUrl: string } | null;
  mannequinRequest?: {
    nonce: number;
    label: string;
    heightMeters: number;
  } | null;
  onSaveCustomCamera: (cam: BlenderCameraNote) => void;
  onSnapshot: (
    dataUrl: string,
    target: 'ref' | 'firstFrame' | 'saveRender',
  ) => Promise<void>;
}

export function Previs3DStage({
  active = true,
  activeModel,
  cameras,
  loadingModel = false,
  standeeRequest,
  mannequinRequest,
  onSaveCustomCamera,
  onSnapshot,
}: Previs3DStageProps) {
  const stage = usePrevisScene({
    active,
    activeModel,
    standeeRequest,
    mannequinRequest,
    onSaveCustomCamera,
    onSnapshot,
  });

  const activeAspect =
    PREVIS_ASPECT_RATIOS.find((a) => a.id === stage.aspectId) ??
    PREVIS_ASPECT_RATIOS[0];

  return (
    <div className="flex flex-col gap-3">
      <PrevisToolbar
        gizmoMode={stage.gizmoMode}
        onChangeGizmoMode={stage.setGizmoMode}
        lightingMode={stage.lightingMode}
        onToggleLighting={() =>
          stage.setLightingMode((m) => (m === 'day' ? 'night' : 'day'))
        }
        focalLength={stage.focalLength}
        onChangeFocalLength={stage.setFocalLength}
        aspectId={stage.aspectId}
        onChangeAspectId={stage.setAspectId}
        showGrid={stage.showGrid}
        onToggleGrid={() => stage.setShowGrid((s) => !s)}
        hasSelection={Boolean(stage.selectedUuid)}
        onAddMannequin={stage.addMannequin}
        onAddBoxProp={stage.addBoxProp}
        onDeleteSelected={stage.deleteSelected}
      />

      <div className="relative h-[430px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
        <div ref={stage.containerRef} className="h-full w-full" />

        {stage.showGrid && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div
              style={{ aspectRatio: String(activeAspect.ratio) }}
              className="relative max-h-full max-w-full border border-white/50 shadow-[0_0_0_9999px_rgba(2,6,23,0.32)]"
            >
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
            </div>
          </div>
        )}

        {(loadingModel || stage.modelError) && (
          <div className="absolute inset-x-4 top-4 flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900/85 px-3 py-2 text-xs text-white backdrop-blur">
            {loadingModel ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                <span>正在调用本地 Blender 转换并加载 3D 场景…</span>
              </>
            ) : (
              <span className="text-rose-300">{stage.modelError}</span>
            )}
          </div>
        )}

        {activeModel && !loadingModel && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-900/75 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur">
            {activeModel.name}
          </div>
        )}

        {stage.selectedTransformText && (
          <div className="pointer-events-none absolute right-3 bottom-3 rounded-lg bg-slate-900/75 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur">
            X:{stage.selectedTransformText.x} Y:{stage.selectedTransformText.y}{' '}
            Z:{stage.selectedTransformText.z} · R:
            {stage.selectedTransformText.ry}°
          </div>
        )}
      </div>

      <PrevisOutliner
        cameras={cameras}
        outliner={stage.outliner}
        selectedUuid={stage.selectedUuid}
        capturing={stage.capturing}
        onSaveCamera={stage.handleSaveCamera}
        onApplyCameraPreset={stage.applyCameraPreset}
        onCaptureFrame={(target) => void stage.captureFrame(target)}
        onSelectObject={stage.selectByUuid}
      />
    </div>
  );
}
