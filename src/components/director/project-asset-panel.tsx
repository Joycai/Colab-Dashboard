'use client';

import { useState } from 'react';
import {
  Box,
  ChevronDown,
  Clapperboard,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  User,
} from 'lucide-react';
import {
  DIRECTOR_ASSET_CATEGORIES,
  type DirectorAssetCategory,
  type DirectorProjectDetail,
  type DirectorShotItem,
  type ProjectPrevisModel,
} from '@/lib/schemas/director';

const CATEGORY_LABELS: Record<DirectorAssetCategory, string> = {
  characters: '角色',
  scenes: '场景',
  props: '道具',
  factions: '势力',
  concepts: '风格',
};

export interface SelectedReferenceItem {
  key: string;
  label: string;
  url: string;
  source:
    | { type: 'project_file'; relPath: string }
    | { type: 'studio_asset'; assetId: string };
}

interface ProjectAssetPanelProps {
  project: DirectorProjectDetail;
  activeShotId: string | null;
  convertingModelRelPath: string | null;
  onSelectShot: (shot: DirectorShotItem) => void;
  onAddShot: () => void;
  onSyncShotList: () => Promise<void>;
  onInsertPromptText: (text: string) => void;
  onAddReference: (item: SelectedReferenceItem) => void;
  onSetFirstFrame: (item: SelectedReferenceItem) => void;
  onSetLastFrame: (item: SelectedReferenceItem) => void;
  onSpawnStandee: (label: string, imageUrl: string) => void;
  onSpawnMannequin: (label: string, heightMeters: number) => void;
  onLoadModel: (model: ProjectPrevisModel, entryId: string) => Promise<void>;
}

export function ProjectAssetPanel({
  project,
  activeShotId,
  convertingModelRelPath,
  onSelectShot,
  onAddShot,
  onSyncShotList,
  onInsertPromptText,
  onAddReference,
  onSetFirstFrame,
  onSetLastFrame,
  onSpawnStandee,
  onSpawnMannequin,
  onLoadModel,
}: ProjectAssetPanelProps) {
  const [tab, setTab] = useState<'refs' | 'previs' | 'shots'>('refs');
  const [category, setCategory] = useState<DirectorAssetCategory>('characters');
  const [expandedSpecId, setExpandedSpecId] = useState<string | null>(null);
  const [syncingShots, setSyncingShots] = useState(false);

  const entities = project.references[category] ?? [];

  return (
    <aside className="flex h-full min-h-[560px] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xs">
      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-slate-200 p-2">
        {(
          [
            { id: 'refs', label: '设定与参考', icon: ImageIcon },
            { id: 'previs', label: '3D 资产', icon: Box },
            { id: 'shots', label: `分镜 (${project.shots.length})`, icon: Clapperboard },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors ${
                tab === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="max-h-[680px] flex-1 overflow-y-auto p-3">
        {tab === 'refs' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1">
              {DIRECTOR_ASSET_CATEGORIES.map((cat) => {
                const count = project.references[cat]?.length ?? 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      category === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]} {count > 0 ? `(${count})` : ''}
                  </button>
                );
              })}
            </div>

            {entities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
                当前分类暂无已采纳（approved）资产
              </div>
            ) : (
              entities.map((entity) => {
                const isExpanded = expandedSpecId === entity.id;
                return (
                  <div
                    key={entity.id}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-slate-900">
                            {entity.displayName}
                          </span>
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
                            {entity.status}
                          </span>
                        </div>
                        <p className="truncate font-mono text-[10px] text-slate-500">
                          {entity.id}
                          {entity.heightMeters ? ` · ${entity.heightMeters}m` : ''}
                        </p>
                      </div>

                      {entity.category === 'characters' && (
                        <button
                          type="button"
                          onClick={() =>
                            onSpawnMannequin(
                              entity.displayName,
                              entity.heightMeters ?? 1.65,
                            )
                          }
                          title="按角色身高放入 3D 占位人偶"
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <User className="h-3 w-3" />
                          <span>人偶</span>
                        </button>
                      )}
                    </div>

                    {entity.promptAnchors.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {entity.promptAnchors.map((anchor, idx) => (
                          <button
                            key={`${entity.id}-anchor-${idx}`}
                            type="button"
                            onClick={() => onInsertPromptText(anchor.text)}
                            title={anchor.text}
                            className="rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800 hover:bg-indigo-100"
                          >
                            + {anchor.label.slice(0, 18)}
                          </button>
                        ))}
                      </div>
                    )}

                    {entity.images.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {entity.images.map((img) => {
                          const refItem: SelectedReferenceItem = {
                            key: `proj:${img.relPath}`,
                            label: `${entity.displayName} · ${img.name}`,
                            url: img.url,
                            source: { type: 'project_file', relPath: img.relPath },
                          };
                          return (
                            <div
                              key={img.relPath}
                              className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img.url}
                                alt={img.name}
                                className="h-24 w-full object-cover"
                              />
                              <div className="truncate px-1.5 py-0.5 text-[9px] text-slate-500">
                                {img.group !== 'root' ? `${img.group}/` : ''}
                                {img.name}
                              </div>
                              <div className="flex flex-wrap gap-0.5 border-t border-slate-100 bg-slate-50 p-1">
                                <button
                                  type="button"
                                  onClick={() => onAddReference(refItem)}
                                  className="rounded bg-slate-900 px-1.5 py-0.5 text-[9px] font-medium text-white hover:bg-slate-700"
                                >
                                  +参考
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSetFirstFrame(refItem)}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] text-slate-700 hover:bg-slate-100"
                                >
                                  首帧
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSetLastFrame(refItem)}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] text-slate-700 hover:bg-slate-100"
                                >
                                  尾帧
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSpawnStandee(entity.displayName, img.url)
                                  }
                                  className="rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] text-indigo-700 hover:bg-indigo-100"
                                >
                                  立牌
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {entity.specContent && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSpecId(isExpanded ? null : entity.id)
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 hover:text-slate-900"
                        >
                          <FileText className="h-3 w-3" />
                          <span>{isExpanded ? '收起设定文档' : '查看 spec.md'}</span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isExpanded && (
                          <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10px] leading-relaxed text-slate-700">
                            {entity.specContent}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'previs' && (
          <div className="space-y-3">
            {project.previs3d.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
                在 `03_previs_3d/` 中未检测到 3D 场景或模型文件
              </div>
            ) : (
              project.previs3d.map((entry) => (
                <div
                  key={`${entry.scope}-${entry.id}`}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {entry.displayName}
                      </span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[9px] text-slate-700">
                        {entry.scope}
                      </span>
                    </div>
                    <p className="truncate font-mono text-[10px] text-slate-500">
                      {entry.id} · {entry.cameras.length} 个机位记录
                    </p>
                  </div>

                  {entry.models.map((model) => {
                    const isConverting = convertingModelRelPath === model.relPath;
                    return (
                      <button
                        key={model.relPath}
                        type="button"
                        disabled={Boolean(convertingModelRelPath)}
                        onClick={() => void onLoadModel(model, entry.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs transition-colors hover:border-slate-900 disabled:opacity-60"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {isConverting ? (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-600" />
                          ) : (
                            <Box className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          )}
                          <span className="truncate font-mono text-[11px]">
                            {model.name}
                          </span>
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] uppercase text-slate-600">
                          {model.format === 'blend' ? '转换加载' : model.format}
                        </span>
                      </button>
                    );
                  })}

                  {entry.renders.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {entry.renders.map((r) => {
                        const refItem: SelectedReferenceItem = {
                          key: `proj:${r.relPath}`,
                          label: `${entry.displayName} · ${r.name}`,
                          url: r.url,
                          source: { type: 'project_file', relPath: r.relPath },
                        };
                        return (
                          <div
                            key={r.relPath}
                            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={r.url}
                              alt={r.name}
                              className="h-20 w-full object-cover"
                            />
                            <div className="flex gap-0.5 p-1">
                              <button
                                type="button"
                                onClick={() => onAddReference(refItem)}
                                className="flex-1 rounded bg-slate-900 px-1 py-0.5 text-[9px] font-medium text-white"
                              >
                                +参考
                              </button>
                              <button
                                type="button"
                                onClick={() => onSetFirstFrame(refItem)}
                                className="rounded border border-slate-200 px-1 py-0.5 text-[9px] text-slate-700"
                              >
                                首帧
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'shots' && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAddShot}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>新建分镜</span>
              </button>
              <button
                type="button"
                disabled={syncingShots}
                onClick={async () => {
                  setSyncingShots(true);
                  try {
                    await onSyncShotList();
                  } finally {
                    setSyncingShots(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                title="保存并同步写回 01_project/shot_list.md"
              >
                <Save className="h-3.5 w-3.5" />
                <span>写回 MD</span>
              </button>
            </div>

            {project.shots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
                `shot_list.md` 当前为空，点击上方「新建分镜」开始规划镜头
              </div>
            ) : (
              project.shots.map((shot) => {
                const active = activeShotId === shot.id;
                return (
                  <button
                    key={shot.id}
                    type="button"
                    onClick={() => onSelectShot(shot)}
                    className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold">
                        {shot.id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {shot.durationSec}s
                      </span>
                    </div>
                    <p
                      className={`mt-1 line-clamp-2 text-[11px] ${
                        active ? 'text-slate-200' : 'text-slate-500'
                      }`}
                    >
                      {shot.summary || shot.framingAndMotion || '未填写镜头说明'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
