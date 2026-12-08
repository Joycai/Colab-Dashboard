# 003 — Add subtle press feedback to action buttons

- **Status**: DONE
- **Commit**: `c4ec81d`
- **Severity**: MEDIUM
- **Category**: Physicality & origin / Accessibility
- **Estimated scope**: 9 files (`src/app/globals.css` + 8 component files), ~42 class additions

## Problem

全站没有任何可点击按钮实现 `:active` 按压反馈（检索 `src/` 下 `active:` 匹配数为 0）。由于控制台内多数操作会触发本地 `colab` CLI 子进程调用（通常存在 200–800ms 往返延迟），按钮点击瞬间缺乏物理下压确认感；此外 `src/components/dashboard/dashboard-overview.tsx` 中多处主要按钮（如第 103、126、362、429、498、507 行）甚至缺少 `transition-colors`。

当前代码原文示例：

```tsx
/* src/components/layout/topbar.tsx:130-140 — current */
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>{isRefreshing ? '刷新中…' : '全部刷新'}</span>
          </button>
```

```tsx
/* src/components/dashboard/dashboard-overview.tsx:359-366,426-433,503-511 — current */
                <button
                  type="button"
                  onClick={() => openLaunchModal(null)}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新建实例</span>
                </button>
...
                  <button
                    type="button"
                    onClick={() => openStopModal(inst)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>销毁</span>
                  </button>
...
                  <button
                    type="button"
                    disabled={!canQueryUsage}
                    onClick={() => openLaunchModal(preset)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Play className="h-3 w-3" />
                    <span>启动</span>
                  </button>
```

## Target

1. 在 `src/app/globals.css` 定义通用微按压工具类 `.btn-press`：
   - 仅在未禁用状态下响应按压：`:active:not(:disabled) { transform: scale(0.97); }`。
   - 使用精确的 `transition-property: transform, color, background-color, border-color;`（**严禁 `transition: all`**），时长 `140ms`，曲线 `cubic-bezier(0.23, 1, 0.32, 1)`，避免覆盖 Tailwind 的 `hover:bg-*` 色彩过渡，也避免任何布局属性参与动画。
   - 在 `prefers-reduced-motion: reduce` 下取消 `scale`，保留 `100ms` 的轻微透明度反馈 `opacity: 0.85`。
2. Tailwind CSS v4 默认将 `hover:*` 编译在 `@media (hover: hover)` 内，本方案不添加额外无条件 `:hover` 位移或缩放规则。

```css
/* target — src/app/globals.css */
/* 若 :root 尚未包含 --ease-out 与 --duration-press，先补充：
   --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
   --duration-press: 140ms; */
.btn-press {
  transition-property: transform, color, background-color, border-color;
  transition-duration: var(--duration-press, 140ms);
  transition-timing-function: var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

.btn-press:active:not(:disabled) {
  transform: scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  .btn-press:active:not(:disabled) {
    transform: none;
    opacity: 0.85;
    transition-duration: 100ms;
  }
}
```

## Repo conventions to follow

- 全局复用的语义化工具类放在 `src/app/globals.css`（例如 `.tabular-nums` 位于 `src/app/globals.css:23-25`），组件中直接将类名拼接到 `className` 末尾或替换孤立的 `transition-colors`。
- 按钮原有尺寸、圆角、边框与颜色类保持不变，仅补充 `btn-press`（若原有 `transition-colors` 冲突可保留或移除，`.btn-press` 已包含 `color, background-color, border-color` 与 `transform` 过渡）。

## Steps

1. 编辑 `src/app/globals.css`：确认 `:root` 中已定义 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1);` 与 `--duration-press: 140ms;`，并在文件末尾追加上方 `Target` 中的 `.btn-press` 样式块。
2. 为以下 8 个组件文件中的操作按钮 `className` 追加 `btn-press`（每处均为普通操作按钮，保持原有样式与逻辑不变）：
   - `src/components/layout/topbar.tsx`：第 99 行（移动端 CLI 状态按钮）、第 118 行（移动端登录按钮）、第 134 行（全部刷新按钮）。
   - `src/components/dashboard/dashboard-overview.tsx`：第 103 行（打开 CLI 诊断）、第 126 行（登录 Google Colab）、第 362 行（新建实例）、第 429 行（销毁）、第 498 行（配置部署方案图标按钮）、第 507 行（启动）。
   - `src/components/instances/instances-view.tsx`：第 132 行（刷新实例）、第 144 行（新建实例）、第 187 行（登录 Google Colab）、第 215 行（空状态新建实例）、第 289 行（详情）、第 298 行（GCP 授权）、第 307 行（销毁）、第 353 行（生成授权指引）、第 373 行（复制命令）。
   - `src/components/presets/presets-view.tsx`：第 158 行（刷新）、第 169 行（新建模板）、第 286 行（以此模板创建实例）、第 303 行（配置与部署方案）、第 324 行（编辑）、第 332 行（复制）、第 340 行（删除）、第 393 行（删除弹窗取消）、第 401 行（删除弹窗确认删除）。
   - `src/components/instances/stop-instance-modal.tsx`：第 122 行（取消）、第 130 行（确认销毁实例）。
   - `src/components/instances/launch-instance-modal.tsx`：第 540 行（取消）、第 547 行（确认创建并启动）。
   - `src/components/auth/auth-modals.tsx`：第 238 行（复制授权链接）、第 286 行（取消）、第 293 行（提交授权码）、第 312 行（重试获取链接）、第 351 行（退出弹窗取消）、第 359 行（确认退出登录）。
   - `src/components/cli/cli-diagnostics-drawer.tsx`：第 189 行（重新检测）、第 277 行（保存并检测）、第 286 行（清除自定义路径）、第 321 行（复制命令）。

## Boundaries

- **禁止**给高频核心导航 `<Link>`（`src/components/layout/sidebar.tsx:145`、`src/components/layout/topbar.tsx:154`）添加 `btn-press`。
- **禁止**给整行宽度的折叠面板标题按钮（如 `src/components/studio/forms/minimax-h3-form.tsx:593`、`src/components/layout/sidebar.tsx:177`）添加 `scale(0.97)`，宽容器缩放会导致内部文字明显位移。
- **禁止**对 `disabled` 按钮触发缩放（必须保留 `:active:not(:disabled)`）。
- **禁止**使用小于 `0.95` 的缩放值或大于 `160ms` 的按压时长，禁止使用 `transition: all`。

## Verification

- **Mechanical**:
  - 运行 `pnpm typecheck && pnpm lint && pnpm build`，全部退出码为 `0`。
- **Feel check**:
  - 启动 `pnpm dev` 打开 `http://127.0.0.1:3000`：
    - 按住并松开「全部刷新」「新建实例」「启动」「销毁」按钮，确认按下瞬间有干脆微弱的 `0.97` 下压感（`140ms` 内完成），松手立即回弹，不显粘滞。
    - 找一个处于 `disabled` 状态的按钮（如未登录时的「启动」或刷新中的「全部刷新」），点击确认**不会**触发缩放。
    - 打开 DevTools → **Animations** 10% 慢放，确认仅 `transform` 与颜色属性变化，无任何布局重排。
    - 在 DevTools → **Rendering** 开启 `prefers-reduced-motion: reduce`，确认按压缩放完全取消，改为极轻微的 `100ms` `opacity: 0.85` 反馈。
- **Done when**: 8 个组件文件的目标操作按钮均接入 `.btn-press`，无导航/宽条误加，通过构建校验与手感验证。
