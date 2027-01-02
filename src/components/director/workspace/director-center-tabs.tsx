'use client';

import dynamic from 'next/dynamic';
import { Box, Clapperboard, Image as ImageIcon, Sparkles, Trash2 } from 'lucide-react';
import type {
  BlenderCameraNote,
  DirectorContinuationOption,
  DirectorProjectDetail,
} from '@/lib/schemas/director';
import type { ColabInstance } from '@/lib/schemas/instance';
import type { PublicStudioJob } from '@/lib/schemas/studio';
import { FlowRelayPanel } from '../flow-relay-panel';
import type { ActivePrevisModel } from '../previs-3d-stage';
import type { SelectedReferenceItem } from '../project-asset-panel';

const Previs3DStage = dynamic(
  () => import('../previs-3d-stage').then((m) => m.Previs3DStage),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[430px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-950 text-xs text-slate-400">
        正在初始化 Three.js 3D 预演视口…
      </div>
    ),
  },
);

export type DirectorCenterTabId = '3d' | 'flow' | 'refs' | 'outputs';

interface DirectorCenterTabsProps {
  centerTab: DirectorCenterTabId;
  onChangeTab: (tab: DirectorCenterTabId) => void;
  project: DirectorProjectDetail;
  activeModel: ActivePrevisModel | null;
  allCameras: BlenderCameraNote[];
  loadingModel: boolean;
  standeeReq: { nonce: number; label: string; imageUrl: string } | null;
  mannequinReq: { nonce: number; label: string; heightMeters: number } | null;
  onSaveCustomCamera: (cam: BlenderCameraNote) => Promise<void>;
  onSnapshot: (
    dataUrl: string,
    target: 'ref' | 'firstFrame' | 'saveRender',
  ) => Promise<void>;
  activeShotId: string | null;
  readyInstances: ColabInstance[];
  activePrompt: string;
  refs: SelectedReferenceItem[];
  onRemoveRef: (key: string) => void;
  firstFrame: SelectedReferenceItem | null;
  videoJobs: PublicStudioJob[];
  onApplyVideoPrompt: (
    nextPrompt: string,
    ensureFrame?: SelectedReferenceItem | null,
  ) => void;
  onApplyRefImagePrompt: (imgPrompt: string) => void;
  onAddShotFromOption: (opt: DirectorContinuationOption) => void;
  onAddReference: (item: SelectedReferenceItem) => void;
  onSetFirstFrame: (item: SelectedReferenceItem) => void;
  onSpawnStandee: (label: string, imageUrl: string) => void;
  onProjectMutated: () => Promise<void>;
  notify: (notice: { type: 'success' | 'error'; message: string }) => void;
}

export function DirectorCenterTabs({
  centerTab,
  onChangeTab,
  project,
  activeModel,
  allCameras,
  loadingModel,
  standeeReq,
  mannequinReq,
  onSaveCustomCamera,
  onSnapshot,
  activeShotId,
  readyInstances,
  activePrompt,
  refs,
  onRemoveRef,
  firstFrame,
  videoJobs,
  onApplyVideoPrompt,
  onApplyRefImagePrompt,
  onAddShotFromOption,
  onAddReference,
  onSetFirstFrame,
  onSpawnStandee,
  onProjectMutated,
  notify,
}: DirectorCenterTabsProps) {
  return (
    <main className="flex min-h-[560px] flex-col rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-1">
          {(
            [
              { id: '3d', label: '3D 预演台', icon: Box },
              { id: 'flow', label: 'Flow 续拍接力', icon: Sparkles },
              {
                id: 'refs',
                label: `参考拼板 (${refs.length})`,
                icon: ImageIcon,
              },
              {
                id: 'outputs',
                label: `成片与队列 (${project.outputs.dailies.length + videoJobs.length})`,
                icon: Clapperboard,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  centerTab === item.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <span className="font-mono text-[11px] text-slate-500">
          {project.summary.name} ·{' '}
          {project.layoutMode === 'standard' ? '标准工程' : '通用目录'}
        </span>
      </div>

      <div className={centerTab === '3d' ? '' : 'hidden'}>
        <Previs3DStage
          active={centerTab === '3d'}
          activeModel={activeModel}
          cameras={allCameras}
          loadingModel={loadingModel}
          standeeRequest={standeeReq}
          mannequinRequest={mannequinReq}
          onSaveCustomCamera={(cam) => void onSaveCustomCamera(cam)}
          onSnapshot={onSnapshot}
        />
      </div>

      {centerTab === 'flow' && (
        <FlowRelayPanel
          key={project.summary.id}
          project={project}
          activeShotId={activeShotId}
          readyInstances={readyInstances}
          activePrompt={activePrompt}
          refs={refs}
          firstFrame={firstFrame}
          onApplyVideoPrompt={onApplyVideoPrompt}
          onApplyRefImagePrompt={onApplyRefImagePrompt}
          onAddShotFromOption={onAddShotFromOption}
          onAddReference={onAddReference}
          onSetFirstFrame={onSetFirstFrame}
          onSpawnStandee={onSpawnStandee}
          onProjectMutated={onProjectMutated}
          notify={notify}
        />
      )}

      {centerTab === 'refs' && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {refs.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-400">
              暂未选入参考图，可从左侧设定库添加或从 3D 预演台截帧
            </div>
          ) : (
            refs.map((r) => (
              <div
                key={r.key}
                className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.url}
                  alt={r.label}
                  className="h-44 w-full object-cover"
                />
                <div className="flex items-center justify-between gap-2 p-2">
                  <span className="truncate text-[11px] text-slate-700">
                    {r.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveRef(r.key)}
                    className="text-rose-600 hover:text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {centerTab === 'outputs' && (
        <div className="space-y-4">
          {videoJobs.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-800">
                近期 MiniMax-H3 任务队列
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {videoJobs.slice(0, 6).map((job) => (
                  <div
                    key={job.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-700">
                        {job.id.slice(0, 8)}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600">
                        {job.status}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      {job.progressText}
                    </p>
                    {job.outputAssets[0] && (
                      <video
                        src={job.outputAssets[0].url}
                        controls
                        className="mt-2 max-h-40 w-full rounded-lg bg-black"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-800">
              项目 `05_outputs/dailies/` ({project.outputs.dailies.length})
            </h3>
            {project.outputs.dailies.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">
                暂无已归档的 dailies 产物
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {project.outputs.dailies.map((item) => (
                  <div
                    key={item.relPath}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {item.kind === 'video' ? (
                      <video
                        src={item.url}
                        controls
                        className="h-36 w-full bg-black"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.url}
                        alt={item.name}
                        className="h-36 w-full object-cover"
                      />
                    )}
                    <p className="truncate px-2 py-1 font-mono text-[10px] text-slate-600">
                      {item.name}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
