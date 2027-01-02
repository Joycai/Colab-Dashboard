'use client';

import { useState } from 'react';
import { FolderOpen } from 'lucide-react';
import {
  DirectorCenterTabs,
  type DirectorCenterTabId,
} from '@/components/director/workspace/director-center-tabs';
import { DirectorTopBar } from '@/components/director/workspace/director-top-bar';
import { useDirectorProject } from '@/components/director/workspace/use-director-project';
import { RuntimeBar } from '@/components/studio/runtime-bar';
import type { DirectorShotItem } from '@/lib/schemas/director';
import { GenerationPanel } from './generation-panel';
import { McpConfigModal } from './mcp-config-modal';
import { ProjectAssetPanel } from './project-asset-panel';

export function DirectorWorkspace() {
  const dp = useDirectorProject();
  const [runtimeOpen, setRuntimeOpen] = useState(false);
  const [centerTab, setCenterTab] = useState<DirectorCenterTabId>('3d');
  const [externalEngineTab, setExternalEngineTab] = useState<{
    nonce: number;
    tab: 'h3' | 'mcp';
  } | null>(null);
  const [standeeReq, setStandeeReq] = useState<{
    nonce: number;
    label: string;
    imageUrl: string;
  } | null>(null);
  const [mannequinReq, setMannequinReq] = useState<{
    nonce: number;
    label: string;
    heightMeters: number;
  } | null>(null);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);

  return (
    <div className="space-y-4">
      <DirectorTopBar
        pathInput={dp.pathInput}
        onChangePathInput={dp.setPathInput}
        onOpenProject={(p) => void dp.openProjectByPath(p)}
        onPickFolder={() => void dp.handlePickFolder()}
        openingProject={dp.openingProject}
        project={dp.project}
        workspace={dp.workspace}
        onSelectRecentProject={(id) => void dp.loadProjectById(id)}
        blenderStatus={dp.blenderStatus}
        mcpServerCount={dp.mcpServers.length}
        onOpenMcpConfig={() => setMcpModalOpen(true)}
        runtimeOpen={runtimeOpen}
        onToggleRuntime={() => setRuntimeOpen((v) => !v)}
        comfyReady={Boolean(dp.runtime?.comfyReady)}
      />

      {runtimeOpen && (
        <RuntimeBar
          activeModelId="minimax-h3"
          instances={dp.readyInstances}
          selectedSession={dp.selectedSession}
          onSelectSession={dp.setSelectedSession}
          runtime={dp.runtime}
          onRefreshRuntime={dp.refreshRuntime}
          presets={dp.presets}
        />
      )}

      {!dp.project ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FolderOpen className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-sm font-semibold text-slate-800">
            打开一个本地视频项目目录开始导演工作台
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            支持标准的 `01_project/`、`02_references/`、`03_previs_3d/`、`04_prompts/`、`05_outputs/` 结构，会自动隔离 `99_archive/` 与 `00_inbox/`，也兼容扫描任意包含图片/视频/3D 模型的文件夹。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[310px_minmax(0,1fr)_390px]">
          <ProjectAssetPanel
            project={dp.project}
            activeShotId={dp.activeShotId}
            convertingModelRelPath={dp.convertingModelRelPath}
            onSelectShot={dp.handleSelectShot}
            onAddShot={dp.handleAddShot}
            onSyncShotList={dp.handleSyncShotList}
            onInsertPromptText={(txt) =>
              dp.setPrompt((prev) =>
                prev.trim() ? `${prev.trim()}, ${txt}` : txt,
              )
            }
            onAddReference={(item) => {
              dp.setRefs((prev) =>
                prev.some((x) => x.key === item.key) ? prev : [...prev, item],
              );
              dp.notify({
                type: 'success',
                message: `已添加参考图：${item.label}`,
              });
            }}
            onSetFirstFrame={(item) => {
              dp.setFirstFrame(item);
              dp.notify({
                type: 'success',
                message: `已设为 H3 首帧：${item.label}`,
              });
            }}
            onSetLastFrame={(item) => {
              dp.setLastFrame(item);
              dp.notify({
                type: 'success',
                message: `已设为 H3 尾帧：${item.label}`,
              });
            }}
            onSpawnStandee={(label, imageUrl) => {
              setCenterTab('3d');
              setStandeeReq({ nonce: Date.now(), label, imageUrl });
            }}
            onSpawnMannequin={(label, heightMeters) => {
              setCenterTab('3d');
              setMannequinReq({ nonce: Date.now(), label, heightMeters });
            }}
            onLoadModel={async (model, entryId) => {
              setCenterTab('3d');
              await dp.handleLoadModel(model, entryId);
            }}
          />

          <DirectorCenterTabs
            centerTab={centerTab}
            onChangeTab={setCenterTab}
            project={dp.project}
            activeModel={dp.activeModel}
            allCameras={dp.allCameras}
            loadingModel={Boolean(dp.convertingModelRelPath)}
            standeeReq={standeeReq}
            mannequinReq={mannequinReq}
            onSaveCustomCamera={dp.handleSaveCustomCamera}
            onSnapshot={dp.handleSnapshot}
            activeShotId={dp.activeShotId}
            readyInstances={dp.readyInstances}
            activePrompt={dp.prompt}
            refs={dp.refs}
            onRemoveRef={(key) =>
              dp.setRefs((prev) => prev.filter((x) => x.key !== key))
            }
            firstFrame={dp.firstFrame}
            videoJobs={dp.videoJobs}
            onApplyVideoPrompt={(nextPrompt, ensureFrame) => {
              dp.setPrompt(nextPrompt);
              if (ensureFrame) dp.setFirstFrame(ensureFrame);
              setExternalEngineTab({ nonce: Date.now(), tab: 'h3' });
              dp.notify({
                type: 'success',
                message: '已填入视频 Prompt 至右侧生成台',
              });
            }}
            onApplyRefImagePrompt={(imgPrompt) => {
              dp.setPrompt(imgPrompt);
              setExternalEngineTab({ nonce: Date.now(), tab: 'mcp' });
              dp.notify({
                type: 'success',
                message: '已填入参考图 Prompt 并切至 MCP 生图',
              });
            }}
            onAddShotFromOption={(opt) => {
              if (!dp.project) return;
              const id = `sh_${String(dp.project.shots.length + 1).padStart(3, '0')}_${opt.id}`;
              const newShot: DirectorShotItem = {
                id,
                sceneId: dp.project.references.scenes[0]?.id ?? '',
                characterIds: [],
                framingAndMotion: opt.cameraAndMotion || opt.transitionType,
                durationSec: 5,
                summary: `${opt.title}：${opt.storyBeat}`.slice(0, 200),
                previsStatus: 'todo',
                promptStatus: 'wip',
                outputStatus: 'todo',
                prompt: opt.flowVideoPrompt,
                negativePrompt: dp.negativePrompt,
                refRelPaths: [],
                firstFrameRelPath: null,
                lastFrameRelPath: null,
                activeCameraName: null,
              };
              dp.setProject({
                ...dp.project,
                shots: [...dp.project.shots, newShot],
              });
              dp.setActiveShotId(id);
              dp.notify({ type: 'success', message: `已添加分镜 ${id}` });
            }}
            onAddReference={(item) => {
              dp.setRefs((prev) =>
                prev.some((x) => x.key === item.key) ? prev : [...prev, item],
              );
              dp.notify({
                type: 'success',
                message: `已添加参考图：${item.label}`,
              });
            }}
            onSetFirstFrame={(item) => {
              dp.setFirstFrame(item);
              dp.notify({
                type: 'success',
                message: `已设为首帧：${item.label}`,
              });
            }}
            onSpawnStandee={(label, imageUrl) => {
              setCenterTab('3d');
              setStandeeReq({ nonce: Date.now(), label, imageUrl });
            }}
            onProjectMutated={() =>
              dp.project
                ? dp.loadProjectById(dp.project.summary.id)
                : Promise.resolve()
            }
            notify={dp.notify}
          />

          <GenerationPanel
            projectId={dp.project.summary.id}
            activeShotId={dp.activeShotId}
            prompt={dp.prompt}
            onPromptChange={dp.setPrompt}
            negativePrompt={dp.negativePrompt}
            onNegativePromptChange={dp.setNegativePrompt}
            visualStyleAnchors={dp.project.styleBible.visualStyleAnchors}
            globalNegativePrompt={dp.project.styleBible.globalNegativePrompt}
            refs={dp.refs}
            onRemoveRef={(key) =>
              dp.setRefs((prev) => prev.filter((r) => r.key !== key))
            }
            firstFrame={dp.firstFrame}
            onClearFirstFrame={() => dp.setFirstFrame(null)}
            lastFrame={dp.lastFrame}
            onClearLastFrame={() => dp.setLastFrame(null)}
            onAddRefFromStudioAsset={(asset, label) => {
              const key = `studio:${asset.id}`;
              dp.setRefs((prev) =>
                prev.some((x) => x.key === key)
                  ? prev
                  : [
                      ...prev,
                      {
                        key,
                        label,
                        url: asset.url,
                        source: { type: 'studio_asset', assetId: asset.id },
                      },
                    ],
              );
              dp.notify({ type: 'success', message: '已加入参考图' });
            }}
            onSetFirstFrameFromStudioAsset={(asset, label) => {
              dp.setFirstFrame({
                key: `studio:${asset.id}`,
                label,
                url: asset.url,
                source: { type: 'studio_asset', assetId: asset.id },
              });
              dp.notify({ type: 'success', message: '已设为 H3 首帧' });
            }}
            selectedSession={dp.selectedSession}
            comfyReady={Boolean(dp.runtime?.comfyReady)}
            gpuModel={
              dp.selectedInstance?.acceleratorType === 'gpu' &&
              dp.selectedInstance.acceleratorModel
                ? dp.selectedInstance.acceleratorModel
                : undefined
            }
            mcpServers={dp.mcpServers}
            externalEngineTab={externalEngineTab}
            onOpenMcpConfig={() => setMcpModalOpen(true)}
            onH3JobSubmitted={(job, autoSave) => {
              if (autoSave && dp.project) {
                dp.autoSaveJobsRef.current.set(job.id, {
                  projectId: dp.project.summary.id,
                  shotId: dp.activeShotId ?? undefined,
                });
              }
              dp.setVideoJobs((prev) => [job, ...prev]);
              setCenterTab('outputs');
            }}
            onProjectMutated={() =>
              dp.project
                ? dp.loadProjectById(dp.project.summary.id)
                : Promise.resolve()
            }
            notify={dp.notify}
          />
        </div>
      )}

      <McpConfigModal
        open={mcpModalOpen}
        servers={dp.mcpServers}
        onClose={() => setMcpModalOpen(false)}
        onChanged={dp.refreshMcpServers}
        notify={dp.notify}
      />
    </div>
  );
}
