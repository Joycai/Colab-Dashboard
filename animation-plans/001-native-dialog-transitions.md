# 001 — Add native dialog enter/exit transitions and motion tokens

- **Status**: DONE
- **Commit**: `c4ec81d`
- **Severity**: HIGH
- **Category**: Missed opportunities / Cohesion & tokens
- **Estimated scope**: 1 file (`src/app/globals.css`), ~60 lines added

## Problem

全站共 10 处交互弹窗均基于原生 `<dialog>` + `showModal()` / `close()` 实现：
- `src/components/cli/cli-diagnostics-drawer.tsx:139`
- `src/components/auth/auth-modals.tsx:171`（登录弹窗）与 `:321`（退出确认弹窗）
- `src/components/instances/launch-instance-modal.tsx:243`
- `src/components/instances/stop-instance-modal.tsx:68`
- `src/components/instances/instance-detail-modal.tsx:65`
- `src/components/presets/deployment-guide-modal.tsx:231`
- `src/components/presets/preset-editor-modal.tsx:229`
- `src/components/presets/presets-view.tsx:360`
- `src/components/studio/drive-mount-modal.tsx:131`
- `src/components/studio/image-cropper-modal.tsx:145`

当前所有弹窗本体与 `::backdrop` 均无任何过渡样式，打开和关闭时瞬间闪现/消失；同时 `src/app/globals.css` 尚未定义共享动效曲线与时长 token，后续各处动效无法保持一致的克制节奏。

当前代码原文：

```css
/* src/app/globals.css:3-8 — current */
:root {
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", "Courier New", monospace;
}
```

```css
/* src/app/globals.css:27-37 — current */
/* Native top-layer modal scroll containment (Modern Web Guidance) */
dialog:modal {
  overscroll-behavior: contain;
}

dialog::backdrop {
  background-color: rgb(15 23 42 / 0.45);
  backdrop-filter: blur(2px);
  overflow: hidden;
  overscroll-behavior: contain;
}
```

## Target

在 `src/app/globals.css` 建立共享动效 token，并通过 `@starting-style` 与 `allow-discrete` 为原生 `<dialog>` 及 `::backdrop` 增加居中微缩进场（`opacity: 0; transform: scale(0.97) translateY(4px)` → settled，`200ms cubic-bezier(0.23, 1, 0.32, 1)`）与退场（`150ms cubic-bezier(0.23, 1, 0.32, 1)`）。仅动画化 `opacity` 与 `transform`（严禁 `scale(0)` 或 `transition: all`；居中弹窗保持默认 `transform-origin: center`）。在 `prefers-reduced-motion: reduce` 下取消缩放与位移，保留 `120ms` 柔和透明度过渡。

```css
/* target — :root tokens */
:root {
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
    "Liberation Mono", "Courier New", monospace;
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  --duration-press: 140ms;
  --duration-ui: 200ms;
  --duration-ui-exit: 150ms;
}
```

```css
/* target — native dialog & backdrop transitions */
/* Native top-layer modal scroll containment & transitions */
dialog {
  opacity: 0;
  transform: scale(0.97) translateY(4px);
  transition:
    opacity var(--duration-ui-exit) var(--ease-out),
    transform var(--duration-ui-exit) var(--ease-out),
    overlay var(--duration-ui-exit) allow-discrete,
    display var(--duration-ui-exit) allow-discrete;
}

dialog:modal {
  overscroll-behavior: contain;
  opacity: 1;
  transform: scale(1) translateY(0);
  transition:
    opacity var(--duration-ui) var(--ease-out),
    transform var(--duration-ui) var(--ease-out),
    overlay var(--duration-ui) allow-discrete,
    display var(--duration-ui) allow-discrete;
}

@starting-style {
  dialog:modal {
    opacity: 0;
    transform: scale(0.97) translateY(4px);
  }
}

dialog::backdrop {
  background-color: rgb(15 23 42 / 0.45);
  backdrop-filter: blur(2px);
  overflow: hidden;
  overscroll-behavior: contain;
  opacity: 0;
  transition:
    opacity var(--duration-ui-exit) var(--ease-out),
    overlay var(--duration-ui-exit) allow-discrete,
    display var(--duration-ui-exit) allow-discrete;
}

dialog:modal::backdrop {
  opacity: 1;
  transition:
    opacity var(--duration-ui) var(--ease-out),
    overlay var(--duration-ui) allow-discrete,
    display var(--duration-ui) allow-discrete;
}

@starting-style {
  dialog:modal::backdrop {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  dialog,
  dialog:modal {
    transform: none;
    transition:
      opacity 120ms ease-out,
      overlay 120ms allow-discrete,
      display 120ms allow-discrete;
  }

  @starting-style {
    dialog:modal {
      opacity: 0;
      transform: none;
    }
  }

  dialog::backdrop,
  dialog:modal::backdrop {
    transition:
      opacity 120ms ease-out,
      overlay 120ms allow-discrete,
      display 120ms allow-discrete;
  }
}
```

## Repo conventions to follow

- 全局样式与设计 token 统一放在 `src/app/globals.css`（例如字体变量 `--font-sans`、`--font-mono` 位于 `src/app/globals.css:3-8`，全局基础规则如 `.tabular-nums` 与 `dialog:modal` 位于 `src/app/globals.css:23-37`）。
- 原生 `<dialog>` 统一通过 `dialogRef.current.showModal()` / `dialog.close()` 管理开关状态（参考示例：`src/components/instances/stop-instance-modal.tsx:21-31`），无需 JS 定时器即可与 `@starting-style` 协同工作。
- 注意 `src/components/studio/drive-mount-modal.tsx:137` 与 `src/components/studio/image-cropper-modal.tsx:151` 上带有 Tailwind 类 `backdrop:bg-slate-900/50`，本方案仅在 `dialog::backdrop` / `dialog:modal::backdrop` 中控制 `opacity`，不新增高优先级背景色覆盖，避免破坏组件自身的遮罩色调。

## Steps

1. 编辑 `src/app/globals.css` 第 3–8 行：在 `:root` 中追加 `--ease-out`、`--ease-in-out`、`--ease-drawer`、`--duration-press`、`--duration-ui`、`--duration-ui-exit` 共 6 个变量，精确值与上方 `Target` 代码块一致。
2. 编辑 `src/app/globals.css` 第 27–37 行：将原有的 `dialog:modal` 与 `dialog::backdrop` 规则替换为上方 `Target` 中完整的 `dialog`、`dialog:modal`、`@starting-style`、`dialog::backdrop`、`dialog:modal::backdrop` 与 `@media (prefers-reduced-motion: reduce)` 规则块。

## Boundaries

- **禁止**修改任何 `src/components/**/*.tsx` 文件。
- **禁止**改动任何 `<dialog>` 的 `showModal()`、`close()` 或 `onClose` 逻辑。
- **禁止**引入任何新的 npm 依赖包。
- **禁止**使用 `scale(0)` 或 `transition: all`。
- 若实施时发现 `src/app/globals.css` 已偏离 commit `c4ec81d` 的上述原文，立即停止并报告，不要自行猜测改写。

## Verification

- **Mechanical**:
  - 运行 `pnpm typecheck && pnpm lint && pnpm build`，全部退出码为 `0` 且无 CSS 语法或编译警告。
- **Feel check**:
  - 运行 `pnpm dev` 打开 `http://127.0.0.1:3000`，依次打开并关闭「CLI 诊断」（侧边栏底部卡片）、「新建实例」（总览页右上角按钮）与「销毁实例」（确认弹窗）：
    - 确认弹窗从中心略微缩小（`0.97`）并带 `4px` 轻移顺滑显现，不出现从 `0` 弹出的卡通感。
    - 确认按 `Esc` 或点击「取消」时，弹窗本体与半透明背景遮罩同步在 `150ms` 内淡出，不出现白屏闪烁或遮罩突兀消失。
    - 打开 Chrome DevTools → **Animations** 面板，将播放速度调至 `10%`，重放一次开关确认 `opacity` 与 `transform` 在同一帧开始并同步结束，起始缩放为 `0.97`。
    - 打开 Chrome DevTools → **Rendering** 面板，勾选 `Emulate CSS media feature prefers-reduced-motion: reduce`，确认缩放与位移完全取消，仅保留干脆的 `120ms` 淡入淡出。
    - 前往 `/studio` 打开「Google Drive 挂载」与「本地参考图裁切工具」弹窗，确认 `backdrop:bg-slate-900/50` 遮罩浓度正常且无边框异常。
- **Done when**: `src/app/globals.css` 包含全部 token 与 `@starting-style` 规则，全部命令校验通过，且在真实浏览器中 10% 慢放及 `prefers-reduced-motion` 检查均符合预期。
