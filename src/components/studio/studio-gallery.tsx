'use client';

import { useState } from 'react';
import { ACTIVE_STUDIO_JOB_STATUSES } from '@/components/studio/forms/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Film,
  ImageIcon,
  Loader2,
  StopCircle,
  Trash2,
  XCircle,
} from 'lucide-react';
import { ApiClientError, apiRequest, formatLocalTime } from '@/lib/api-client';
import type { PublicStudioJob, StudioModality } from '@/lib/schemas/studio';
import { useConsoleActions } from '@/components/console-provider';

interface StudioGalleryProps {
  jobs: PublicStudioJob[];
  onRefreshJobs: () => Promise<void>;
  onReuseParams: (job: PublicStudioJob) => void;
}

const ACTIVE_STATUSES = ACTIVE_STUDIO_JOB_STATUSES;

export function StudioGallery({
  jobs,
  onRefreshJobs,
  onReuseParams,
}: StudioGalleryProps) {
  const { notify } = useConsoleActions();
  const [filter, setFilter] = useState<'all' | StudioModality>('all');
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [confirmDeleteJobId, setConfirmDeleteJobId] = useState<string | null>(null);

  const activeJobs = jobs.filter((job) => ACTIVE_STATUSES.has(job.status));
  const archivedJobs = jobs.filter((job) => !ACTIVE_STATUSES.has(job.status));
  const filteredArchived =
    filter === 'all'
      ? archivedJobs
      : archivedJobs.filter((job) => job.modality === filter);

  const handleCancel = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await apiRequest(`/api/studio/jobs/${jobId}?mode=cancel`, {
        method: 'DELETE',
      });
      await onRefreshJobs();
      notify({ type: 'success', message: '已发送任务取消请求。' });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '取消任务失败',
      });
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDelete = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await apiRequest(`/api/studio/jobs/${jobId}?mode=remove`, {
        method: 'DELETE',
      });
      setConfirmDeleteJobId(null);
      await onRefreshJobs();
      notify({ type: 'success', message: '已删除该本地生成记录及输出文件。' });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof ApiClientError ? err.message : '删除记录失败',
      });
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Active running jobs */}
      {activeJobs.length > 0 && (
        <section className="space-y-2.5 rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-semibold text-sky-900">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>进行中的生成任务 ({activeJobs.length})</span>
            </h3>
            <span className="text-[11px] text-sky-700">每 2.5 秒自动刷新</span>
          </div>

          <div className="space-y-2">
            {activeJobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white p-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-sky-800">
                      {job.params.mode}
                    </span>
                    <span className="font-medium text-slate-900">
                      {job.progressText}
                    </span>
                    {typeof job.elapsedSec === 'number' && (
                      <span className="tabular-nums text-[11px] text-slate-500">
                        {job.elapsedSec.toFixed(1)}s
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-slate-500">
                    {job.params.prompt}
                  </p>
                  {job.fallbackNotice && (
                    <p className="text-[11px] text-amber-700">
                      {job.fallbackNotice}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busyJobId === job.id}
                  onClick={() => void handleCancel(job.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <StopCircle className="h-3.5 w-3.5" />
                  <span>取消</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Local persistent output gallery */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              本地作品画廊 ({filteredArchived.length})
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              所有生成的视频/图片自动拉回本地保存；销毁 Colab 实例后作品依然保留。
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'video', label: '视频' },
                { id: 'image', label: '图片' },
                { id: 'character', label: '换人换装' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredArchived.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
            <Film className="h-8 w-8 text-slate-300" />
            <p className="text-xs font-medium text-slate-600">
              暂无本地生成记录
            </p>
            <p className="max-w-sm text-[11px] text-slate-400">
              在左侧上传参考图或输入提示词，生成完成后的视频与高清图片将自动下载至此并支持播放、预览与导出。
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {filteredArchived.map((job) => {
              const primaryOutput = job.outputAssets[0] ?? null;
              return (
                <article
                  key={job.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/40"
                >
                  {primaryOutput && primaryOutput.kind === 'video' && (
                    <div className="bg-slate-950">
                      <video
                        controls
                        preload="metadata"
                        src={primaryOutput.url}
                        className="max-h-[360px] w-full object-contain"
                      />
                    </div>
                  )}

                  {primaryOutput && primaryOutput.kind === 'image' && (
                    <div className="bg-slate-950/5 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={primaryOutput.url}
                        alt={job.params.prompt}
                        className="mx-auto max-h-[360px] w-auto rounded-lg object-contain"
                      />
                    </div>
                  )}

                  <div className="space-y-2.5 bg-white p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.status === 'succeeded' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            成功
                          </span>
                        ) : job.status === 'cancelled' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            <XCircle className="h-3 w-3" />
                            已取消
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            失败
                          </span>
                        )}

                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700">
                          {job.params.modelId === 'qwen-image-edit-2511'
                            ? `Qwen-2511 · ${job.params.mode} · ${job.params.steps} 步`
                            : job.params.modelId === 'minimax-h3-image'
                              ? `H3-Image · ${job.params.mode} · ${job.params.steps} 步`
                              : `${job.params.mode} · ${job.params.turboMode}${job.params.enableCharacterSwapLora ? ' · Swap-LoRA' : ''}`}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                          {job.params.width === 0 && job.params.height === 0
                            ? '自动尺寸'
                            : `${job.params.width}×${job.params.height}`}
                        </span>
                        {job.gpuModel && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {job.gpuModel}
                          </span>
                        )}
                        {typeof job.elapsedSec === 'number' && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500">
                            <Clock className="h-3 w-3" />
                            {job.elapsedSec.toFixed(1)}s
                          </span>
                        )}
                      </div>

                      <span className="text-[11px] text-slate-400">
                        {formatLocalTime(job.createdAt)}
                      </span>
                    </div>

                    <p className="line-clamp-3 text-xs leading-relaxed text-slate-700">
                      {job.params.prompt}
                    </p>

                    {job.inputAssets.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <ImageIcon className="h-3 w-3" />
                          输入素材：
                        </span>
                        {job.inputAssets.map((asset, idx) => (
                          <a
                            key={asset.id}
                            href={asset.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
                          >
                            {asset.kind === 'video' ? (
                              <Film className="h-2.5 w-2.5 text-indigo-600" />
                            ) : (
                              <ImageIcon className="h-2.5 w-2.5 text-slate-500" />
                            )}
                            <span>#{idx + 1}</span>
                            <span className="max-w-[100px] truncate">
                              {asset.filename}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}

                    {job.fallbackNotice && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                        {job.fallbackNotice}
                      </p>
                    )}

                    {job.errorMessage && (
                      <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                        {job.errorMessage}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        onClick={() => onReuseParams(job)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Copy className="h-3 w-3" />
                        <span>复用参数</span>
                      </button>

                      {primaryOutput && (
                        <a
                          href={`${primaryOutput.url}?download=1`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3" />
                          <span>下载</span>
                        </a>
                      )}

                      {confirmDeleteJobId === job.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyJobId === job.id}
                            onClick={() => void handleDelete(job.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            <span>确认删除</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyJobId === job.id}
                            onClick={() => setConfirmDeleteJobId(null)}
                            className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyJobId === job.id}
                          onClick={() => setConfirmDeleteJobId(job.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>删除</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
