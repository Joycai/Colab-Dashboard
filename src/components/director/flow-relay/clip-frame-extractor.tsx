'use client';

import { useRef } from 'react';
import { Camera, Loader2, RefreshCw, Upload } from 'lucide-react';
import type { DownloadCandidate, ProjectMediaFile } from '@/lib/schemas/director';
import type { SelectedReferenceItem } from '../project-asset-panel';

interface ClipFrameExtractorProps {
  downloads: DownloadCandidate[];
  selectedDownload: string;
  onSelectDownload: (filename: string) => void;
  importingClip: boolean;
  onRefreshDownloads: () => void;
  onImportDownload: () => void;
  onUploadClip: (file: File) => void;
  projectVideos: ProjectMediaFile[];
  selectedVideo: ProjectMediaFile | null;
  onSelectVideoRel: (relPath: string) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  capturingFrame: boolean;
  onCaptureFrame: (seekToEnd: boolean) => void;
  extractedFrames: SelectedReferenceItem[];
  onAddReference: (item: SelectedReferenceItem) => void;
  onSetFirstFrame: (item: SelectedReferenceItem) => void;
  onSpawnStandee: (label: string, imageUrl: string) => void;
}

export function ClipFrameExtractor({
  downloads,
  selectedDownload,
  onSelectDownload,
  importingClip,
  onRefreshDownloads,
  onImportDownload,
  onUploadClip,
  projectVideos,
  selectedVideo,
  onSelectVideoRel,
  videoRef,
  capturingFrame,
  onCaptureFrame,
  extractedFrames,
  onAddReference,
  onSetFirstFrame,
  onSpawnStandee,
}: ClipFrameExtractorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900">
          1. 导入 Google Flow 片段并抽取尾帧
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadClip(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={importingClip}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <Upload className="h-3 w-3" />
            <span>上传视频</span>
          </button>
          <button
            type="button"
            onClick={onRefreshDownloads}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
            title="刷新 ~/Downloads 最近视频"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="下载目录最近视频"
          value={selectedDownload}
          onChange={(e) => onSelectDownload(e.target.value)}
          className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
        >
          {downloads.length === 0 ? (
            <option value="">~/Downloads 暂无媒体文件</option>
          ) : (
            downloads.map((d) => (
              <option key={d.filename} value={d.filename}>
                [{d.kind === 'video' ? '视频' : '图'}] {d.filename}
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          disabled={importingClip || !selectedDownload}
          onClick={onImportDownload}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {importingClip && <Loader2 className="h-3 w-3 animate-spin" />}
          <span>从下载导入 dailies/</span>
        </button>
      </div>

      {projectVideos.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="选择项目视频"
              value={selectedVideo?.relPath ?? ''}
              onChange={(e) => onSelectVideoRel(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px]"
            >
              {projectVideos.map((v) => (
                <option key={v.relPath} value={v.relPath}>
                  {v.relPath}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={capturingFrame || !selectedVideo}
              onClick={() => onCaptureFrame(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {capturingFrame ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Camera className="h-3 w-3" />
              )}
              <span>一键抽取尾帧</span>
            </button>
            <button
              type="button"
              disabled={capturingFrame || !selectedVideo}
              onClick={() => onCaptureFrame(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <span>截取当前帧</span>
            </button>
          </div>

          {selectedVideo && (
            <video
              ref={videoRef}
              key={selectedVideo.url}
              src={selectedVideo.url}
              controls
              crossOrigin="anonymous"
              className="max-h-56 w-full rounded-xl border border-slate-200 bg-black"
            />
          )}
        </div>
      )}

      {extractedFrames.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {extractedFrames.map((f) => (
            <div
              key={f.key}
              className="w-28 overflow-hidden rounded-lg border border-slate-200 bg-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.url}
                alt={f.label}
                className="h-16 w-full object-cover"
              />
              <div className="flex gap-0.5 p-1">
                <button
                  type="button"
                  onClick={() => onAddReference(f)}
                  className="flex-1 rounded bg-slate-900 px-1 py-0.5 text-[9px] text-white"
                >
                  +参考
                </button>
                <button
                  type="button"
                  onClick={() => onSetFirstFrame(f)}
                  className="rounded border border-slate-200 px-1 py-0.5 text-[9px] text-slate-700"
                >
                  首帧
                </button>
                <button
                  type="button"
                  onClick={() => onSpawnStandee('Flow帧', f.url)}
                  className="rounded border border-indigo-200 bg-indigo-50 px-1 py-0.5 text-[9px] text-indigo-700"
                >
                  立牌
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
