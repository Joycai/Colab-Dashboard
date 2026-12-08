# 002 — Float global notice banner and add symmetric top-edge motion

- **Status**: DONE
- **Commit**: `c4ec81d`
- **Severity**: HIGH
- **Category**: Missed opportunities / Interruptibility
- **Estimated scope**: 2 files (`src/app/globals.css`, `src/components/layout/console-shell.tsx`), ~55 lines changed

## Problem

全局操作反馈通知条当前直接渲染在 `<main>` 的正常文档流顶部：每当用户触发 `notify(...)`（例如新建/编辑模板、启动/销毁实例、退出登录），通知条会瞬间将下方 KPI 卡片与列表整页向下顶移；`4.5s` 后自动消失（见 `src/components/console-provider.tsx:138-143`）或手动点关闭时，整页又瞬间向上跳回，既打断阅读，又没有任何进入/退出过渡。

当前代码原文：

```tsx
/* src/components/layout/console-shell.tsx:30-54 — current */
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {notice && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                notice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <span>{notice.message}</span>
              <button
                type="button"
                onClick={clearNotice}
                aria-label="关闭通知"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] opacity-80 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
                <span>关闭</span>
              </button>
            </div>
          )}

          {children}
        </main>
```

```tsx
/* src/components/console-provider.tsx:132-144 — reference (do not modify) */
  const notify = useCallback((next: ConsoleNotice) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(next);
    if (next.type === 'success') {
      noticeTimerRef.current = setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, 4500);
    }
  }, []);
```

## Target

1. 将通知条移出 `<main>` 文档流，挂载为顶部固定悬浮容器（`fixed inset-x-0 top-4 z-40 flex justify-center px-4 pointer-events-none lg:pl-64`），彻底消除主内容区的整页跳动。
2. 保留 `renderedNotice` 本地状态以支撑退场动画：通知出现时通过 `@starting-style` 从顶部边界滑入（`translateY(calc(-100% - 1rem))` + `opacity: 0` → `translateY(0)` + `opacity: 1`，`220ms cubic-bezier(0.23, 1, 0.32, 1)`）；关闭或超时后沿同一顶部边缘退场（`160ms cubic-bezier(0.23, 1, 0.32, 1)`），`onTransitionEnd` 在 `opacity` 过渡结束且 `!notice` 时卸载内容。
3. 使用纯 CSS transition（禁止 `@keyframes`），保证连续触发两次 `notify()` 时可从当前位置平滑打断重定位。
4. 在 `prefers-reduced-motion: reduce` 下取消垂直位移，仅做 `120ms` 透明度过渡。

```css
/* target — src/app/globals.css */
/* 若 :root 尚未包含 --ease-out，先补充：--ease-out: cubic-bezier(0.23, 1, 0.32, 1); */
.console-notice {
  opacity: 0;
  transform: translateY(calc(-100% - 1rem));
  pointer-events: none;
  visibility: hidden;
  transition:
    transform 160ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    opacity 160ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    visibility 0ms linear 160ms;
}

.console-notice[data-open="true"] {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
  visibility: visible;
  transition:
    transform 220ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    opacity 220ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    visibility 0ms linear 0ms;
}

@starting-style {
  .console-notice[data-open="true"] {
    opacity: 0;
    transform: translateY(calc(-100% - 1rem));
  }
}

@media (prefers-reduced-motion: reduce) {
  .console-notice,
  .console-notice[data-open="true"] {
    transform: none;
  }

  .console-notice {
    transition:
      opacity 120ms ease-out,
      visibility 0ms linear 120ms;
  }

  .console-notice[data-open="true"] {
    transition:
      opacity 120ms ease-out,
      visibility 0ms linear 0ms;
  }

  @starting-style {
    .console-notice[data-open="true"] {
      opacity: 0;
      transform: none;
    }
  }
}
```

## Repo conventions to follow

- 壳层层级约定：`Topbar` 使用 `z-20`（`src/components/layout/topbar.tsx:73`），`Sidebar` 使用 `z-30` 与 `lg:w-64`（`src/components/layout/sidebar.tsx:112`），原生 `<dialog>` 位于浏览器 Top Layer；因此浮层通知使用 `z-40` 与 `lg:pl-64` 可精准居中于主内容区上方且不遮挡弹窗。
- 无需改动 `console-provider.tsx`：通过 `type NoticeState = NonNullable<ReturnType<typeof useConsole>['notice']>;` 直接复用 `useConsole()` 返回类型。

## Steps

1. 编辑 `src/app/globals.css`：
   - 确认 `:root` 中已定义 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1);`（若未定义则补上）。
   - 在文件末尾追加上方 `Target` 中的 `.console-notice`、`@starting-style` 与 `@media (prefers-reduced-motion: reduce)` 样式块。
2. 编辑 `src/components/layout/console-shell.tsx`：
   - 在文件顶部引入 `useEffect` 与 `useState`：`import { useEffect, useState } from 'react';`
   - 在 `ConsoleShellFrame` 内定义：
     ```tsx
     type NoticeData = NonNullable<ReturnType<typeof useConsole>['notice']>;
     const [renderedNotice, setRenderedNotice] = useState<NoticeData | null>(notice);

     useEffect(() => {
       if (notice) {
         setRenderedNotice(notice);
       }
     }, [notice]);
     ```
   - 从 `<main>` 内部移除原有的 `{notice && (...)}` 块，使 `<main>` 仅包含 `{children}`。
   - 在 `<div className="min-h-screen bg-slate-50 text-slate-900">` 内、`<CliDiagnosticsDrawer ... />` 之前，渲染浮层容器：
     ```tsx
     {renderedNotice && (
       <div className="pointer-events-none fixed inset-x-0 top-4 z-40 flex justify-center px-4 lg:pl-64">
         <div
           role="status"
           aria-live="polite"
           aria-hidden={!notice}
           data-open={notice ? 'true' : 'false'}
           onTransitionEnd={(e) => {
             if (e.target === e.currentTarget && e.propertyName === 'opacity' && !notice) {
               setRenderedNotice(null);
             }
           }}
           className={`console-notice flex w-full max-w-xl items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg ${
             renderedNotice.type === 'success'
               ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
               : 'border-rose-200 bg-rose-50 text-rose-800'
           }`}
         >
           <span>{renderedNotice.message}</span>
           <button
             type="button"
             onClick={clearNotice}
             aria-label="关闭通知"
             className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] opacity-80 hover:opacity-100"
           >
             <X className="h-3.5 w-3.5" />
             <span>关闭</span>
           </button>
         </div>
       </div>
     )}
     ```

## Boundaries

- **禁止**修改 `src/components/console-provider.tsx` 中的 `4500ms` 自动关闭计时器或 `notify` / `clearNotice` 接口签名。
- **禁止**使用 `@keyframes` 或写死的像素位移（必须保持 `translateY(calc(-100% - 1rem))` 百分比自适应高度）。
- **禁止**使用 `transition: all`。
- **禁止**让外层透明容器拦截鼠标事件（外层必须保留 `pointer-events-none`，仅 `.console-notice[data-open="true"]` 启用 `pointer-events: auto`）。
- 若实施时 `src/components/layout/console-shell.tsx` 已偏离 commit `c4ec81d`，立即停止并报告。

## Verification

- **Mechanical**:
  - 运行 `pnpm typecheck && pnpm lint && pnpm test && pnpm build`，全部退出码为 `0`。
- **Feel check**:
  - 启动 `pnpm dev` 打开 `http://127.0.0.1:3000/presets`，新建或编辑保存一个模板以触发成功通知：
    - 确认通知条浮现与 `4.5s` 自动退场时，页面下方的工具栏与卡片网格**完全不发生 1px 上下跳动**。
    - 确认通知条从顶部边缘进入（`220ms`），关闭或超时后沿**同一顶部边缘**退回（`160ms`）。
    - 在通知正在淡出的途中快速触发第二次操作，确认通知条从当前中间位置顺滑回正，不闪烁、不从头重启。
    - 验证点击通知条左右两侧空白区域能正常穿透点到下方 Topbar 按钮。
    - 在 DevTools → **Animations** 10% 慢放及 **Rendering** → `prefers-reduced-motion: reduce` 下验证：减少动态效果模式下通知条无垂直位移，仅保留 `120ms` 淡入淡出。
- **Done when**: 浮层通知进退场丝滑对称、无页面重排跳动、连续触发可打断且通过全部机械校验。
