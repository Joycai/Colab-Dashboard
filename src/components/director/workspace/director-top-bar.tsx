'use client';

import {
  ChevronDown,
  FolderOpen,
  FolderSearch,
  Loader2,
  Plug,
  RefreshCw,
} from 'lucide-react';
import type {
  BlenderStatus,
  DirectorProjectDetail,
  DirectorWorkspaceState,
} from '@/lib/schemas/director';

interface DirectorTopBarProps {
  pathInput: string;
  onChangePathInput: (value: string) => void;
  onOpenProject: (path: string) => void;
  onPickFolder: () => void;
  openingProject: boolean;
  project: DirectorProjectDetail | null;
  workspace: DirectorWorkspaceState | null;
  onSelectRecentProject: (projectId: string) => void;
  blenderStatus: BlenderStatus | null;
  mcpServerCount: number;
  onOpenMcpConfig: () => void;
  runtimeOpen: boolean;
  onToggleRuntime: () => void;
  comfyReady: boolean;
}

export function DirectorTopBar({
  pathInput,
  onChangePathInput,
  onOpenProject,
  onPickFolder,
  openingProject,
  project,
  workspace,
  onSelectRecentProject,
  blenderStatus,
  mcpServerCount,
  onOpenMcpConfig,
  runtimeOpen,
  onToggleRuntime,
  comfyReady,
}: DirectorTopBarProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="flex min-w-[260px] flex-1 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5">
            <FolderOpen className="h-4 w-4 shrink-0 text-slate-500" />
            <input
              type="text"
              value={pathInput}
              onChange={(e) => onChangePathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onOpenProject(pathInput);
              }}
              placeholder="输入或选择视频项目目录（如 .../video_project/chinese_girl）"
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onPickFolder}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FolderSearch className="h-3.5 w-3.5" />
            <span>选择文件夹</span>
          </button>

          <button
            type="button"
            disabled={openingProject || !pathInput.trim()}
            onClick={() => onOpenProject(pathInput)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {openingProject ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{project ? '重新扫描' : '打开项目'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {workspace && workspace.recentProjects.length > 0 && (
            <select
              aria-label="最近项目"
              value={project?.summary.id ?? ''}
              onChange={(e) => {
                if (e.target.value) onSelectRecentProject(e.target.value);
              }}
              className="max-w-[180px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="">最近项目…</option>
              {workspace.recentProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <span
            className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium ${
              blenderStatus?.available
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {blenderStatus?.available
              ? `Blender ${blenderStatus.version ?? 'OK'}`
              : '未检测到 Blender'}
          </span>

          <button
            type="button"
            onClick={onOpenMcpConfig}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
          >
            <Plug className="h-3.5 w-3.5" />
            <span>MCP 服务 ({mcpServerCount})</span>
          </button>

          <button
            type="button"
            onClick={onToggleRuntime}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                comfyReady ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
            <span>H3 运行时</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                runtimeOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>
    </section>
  );
}
