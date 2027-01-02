'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Copy,
  ImageIcon,
  Layers,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Shirt,
  SlidersHorizontal,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { formatHardwareLabel } from '@/components/instances/launch-instance-modal';
import {
  type PresetEditorState,
  PresetEditorModal,
} from '@/components/presets/preset-editor-modal';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { type DeploymentConfig } from '@/lib/schemas/deployment';
import { type InstancePreset, isSingleShapeModel } from '@/lib/schemas/preset';

type PresetFilter = 'all' | 'deployment' | 'cpu' | 'gpu' | 'tpu';

const FILTER_OPTIONS: { id: PresetFilter; label: string }[] = [
  { id: 'all', label: '全部模板' },
  { id: 'deployment', label: '部署模板' },
  { id: 'cpu', label: 'CPU' },
  { id: 'gpu', label: 'GPU' },
  { id: 'tpu', label: 'TPU' },
];

function formatTurboBadge(
  deployment: Extract<DeploymentConfig, { templateId: 'minimax-h3' }>,
): string {
  if (deployment.turboMode === 'turbo-8step') return 'Turbo 8-Step';
  if (deployment.turboMode === 'turbo-4step') return 'Turbo 4-Step';
  return '原版 30 步';
}

function getShortHfRepoName(repoId: string): string {
  const parts = repoId.split('/');
  return parts[1] || repoId;
}

export function PresetsView() {
  const {
    cliStatus,
    authStatus,
    presets,
    presetsLoading,
    refreshPresets,
    openLaunchModal,
    openDeploymentGuide,
    notify,
  } = useConsole();

  const [filter, setFilter] = useState<PresetFilter>('all');
  const [editor, setEditor] = useState<PresetEditorState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InstancePreset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;

    if (deleteTarget && !dialog.open) {
      setDeleteError(null);
      dialog.showModal();
    } else if (!deleteTarget && dialog.open) {
      dialog.close();
    }
  }, [deleteTarget]);

  const canLaunch =
    cliStatus?.status === 'ready' && authStatus?.status === 'authenticated';

  const filteredPresets = presets.filter((preset) => {
    if (filter === 'all') return true;
    if (filter === 'deployment') return Boolean(preset.deployment);
    return preset.acceleratorType === filter;
  });

  const handleSaved = async (
    saved: InstancePreset,
    mode: PresetEditorState['mode'],
  ) => {
    await refreshPresets();
    notify({
      type: 'success',
      message:
        mode === 'edit'
          ? `已更新模板「${saved.name}」`
          : `已创建模板「${saved.name}」`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      await apiRequest<{ deleted: boolean; id: string }>(
        `/api/presets/${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE' },
      );
      const removedName = deleteTarget.name;
      setDeleteTarget(null);
      await refreshPresets();
      notify({ type: 'success', message: `已删除模板「${removedName}」` });
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError ? err.message : '删除模板失败',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div
          role="group"
          aria-label="按硬件类型筛选模板"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === opt.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshPresets()}
            disabled={presetsLoading}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${presetsLoading ? 'animate-spin' : ''}`}
            />
            <span>刷新</span>
          </button>

          <button
            type="button"
            onClick={() => setEditor({ mode: 'create', preset: null })}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建模板</span>
          </button>
        </div>
      </div>

      {/* Info Banner */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-2xs">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <p>
          模板以原子化 JSON 保存在本地数据目录的{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-800">
            presets.json
          </code>{' '}
          中，支持自定义增删改与一键基于模板启动 Colab 实例。
        </p>
      </div>

      {/* Preset Cards Grid */}
      {filteredPresets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-10 text-center text-xs text-slate-500">
          当前筛选分类下暂无配置模板，点击右上角「新建模板」即可添加。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPresets.map((preset) => (
            <article
              key={preset.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {preset.name}
                  </h2>
                  {preset.pinned && (
                    <span
                      title="已置顶到首页"
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700"
                    >
                      <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                      <span>置顶</span>
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                    {formatHardwareLabel(preset)}
                  </span>
                  {preset.highMem && (
                    <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                      High-RAM
                    </span>
                  )}
                  {(preset.acceleratorType === 'tpu' ||
                    isSingleShapeModel(preset.acceleratorModel)) && (
                    <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      单内存规格
                    </span>
                  )}
                  {preset.deployment?.templateId === 'minimax-h3' && (
                    <>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        部署模板
                      </span>
                      <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                        Drive 缓存
                      </span>
                      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        {formatTurboBadge(preset.deployment)}
                      </span>
                      {preset.deployment.enableCharacterSwapLora && (
                        <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                          Swap-LoRA
                        </span>
                      )}
                    </>
                  )}
                  {preset.deployment?.templateId === 'minimax-h3-image' && (
                    <>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        4K 生图模板
                      </span>
                      <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                        6-Step CFG-1
                      </span>
                      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        {preset.deployment.quantPreset} · Drive 复用
                      </span>
                    </>
                  )}
                  {preset.deployment?.templateId === 'qwen-image-edit-2511' && (
                    <>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        换人/换装/一致性
                      </span>
                      <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                        4-Step Lightning
                      </span>
                      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        L4 友好 · 社区 LoRA
                      </span>
                    </>
                  )}
                  {preset.deployment?.templateId === 'hf-gguf-llm' && (
                    <>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        OpenAI API
                      </span>
                      <span
                        title={preset.deployment.hfRepoId}
                        className="max-w-[160px] truncate rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-700"
                      >
                        {getShortHfRepoName(preset.deployment.hfRepoId)}
                      </span>
                      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        :{preset.deployment.localPort}
                      </span>
                    </>
                  )}
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  {preset.description || '无附加说明'}
                </p>
              </div>

              <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>默认会话前缀</span>
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                    {preset.sessionNamePrefix ?? 'colab'}
                  </code>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={!canLaunch}
                    onClick={() => openLaunchModal(preset)}
                    title={
                      canLaunch
                        ? '使用此硬件预设启动新实例'
                        : '请先确保 Colab CLI 就绪并完成登录'
                    }
                    className="btn-press inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>以此模板创建实例</span>
                  </button>

                  {preset.deployment && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openDeploymentGuide({ preset })}
                        className="btn-press inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>配置与部署方案</span>
                      </button>
                      {preset.deployment.templateId === 'minimax-h3' && (
                        <Link
                          href="/studio?modality=video"
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <Video className="h-3.5 w-3.5" />
                          <span>视频工作台</span>
                        </Link>
                      )}
                      {preset.deployment.templateId === 'hf-gguf-llm' && (
                        <Link
                          href={`/llm?presetId=${encodeURIComponent(preset.id)}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <Bot className="h-3.5 w-3.5" />
                          <span>LLM API 控制台</span>
                        </Link>
                      )}
                      {preset.deployment.templateId === 'minimax-h3-image' && (
                        <Link
                          href="/studio?modality=image"
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>生图工作台</span>
                        </Link>
                      )}
                      {preset.deployment.templateId ===
                        'qwen-image-edit-2511' && (
                        <Link
                          href="/studio?modality=character"
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
                        >
                          <Shirt className="h-3.5 w-3.5" />
                          <span>换人换装工作台</span>
                        </Link>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditor({ mode: 'edit', preset })}
                      className="btn-press inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>编辑</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditor({ mode: 'duplicate', preset })}
                      className="btn-press inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3 w-3" />
                      <span>复制</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(preset)}
                      className="btn-press inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>删除</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <PresetEditorModal
        editor={editor}
        onClose={() => setEditor(null)}
        onSaved={handleSaved}
      />

      {/* Delete Preset Confirmation Modal (autoFocus on Cancel) */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-preset-title"
        onCancel={(e) => {
          if (deleting) e.preventDefault();
        }}
        onClose={() => {
          if (deleteDialogRef.current) deleteDialogRef.current.returnValue = '';
          if (!deleting) setDeleteTarget(null);
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      >
        <div className="p-6">
          <h1 id="delete-preset-title" className="text-base font-semibold">
            确认删除配置模板？
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            即将从本地移除模板「
            <span className="font-semibold text-slate-900">
              {deleteTarget?.name}
            </span>
            」。此操作不会影响当前已在云端运行的 Colab 实例。
          </p>

          {deleteError && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {deleteError}
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="btn-press whitespace-nowrap rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? '删除中…' : '确认删除'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
