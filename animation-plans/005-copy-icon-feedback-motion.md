# 005 — Add subtle state pop to copy-to-clipboard icon swaps

- **Status**: DONE
- **Commit**: `c4ec81d`
- **Severity**: LOW
- **Category**: Physicality & origin / State indication
- **Estimated scope**: 8 files (`src/app/globals.css` + 7 component files), ~32 icon elements updated

## Problem

全站多处「复制」按钮在点击后会将 `<Copy />` 图标瞬间替换为绿色的 `<Check />`（持续 1500ms 后恢复），在命令列表和参数密集界面中，这种无过渡切换很容易被忽略。受影响位置如下：

1. `src/components/cli/cli-diagnostics-drawer.tsx:323-333`：
```tsx
                  {copiedKey === item.key ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>复制</span>
                    </>
                  )}
```

2. `src/components/auth/auth-modals.tsx:240-250`：
```tsx
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>已复制链接</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>复制授权链接</span>
                      </>
                    )}
```

3. `src/components/instances/instances-view.tsx:375-385`：
```tsx
              {copiedCmd ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>复制命令</span>
                </>
              )}
```

4. `src/components/instances/instance-detail-modal.tsx:184-194`：
```tsx
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>已复制链接</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>复制直连 URL</span>
                      </>
                    )}
```

5. `src/components/llm/llm-gateway-workspace.tsx:988-998,1018-1022,1046-1050`：
```tsx
                  {copiedKey === 'base-url' ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      <span>已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>复制</span>
                    </>
                  )}
```
（以及第 1018–1022 行 `model-id`、第 1046–1050 行 `api-key` 的纯图标按钮。）

6. `src/components/presets/deployment-guide-modal.tsx:839-849,876-886,927-937`（`step-${step.step}`、`python`、`notebook` 三处 `<Check>`/`<Copy>`）。

7. `src/components/presets/llm-deployment-guide-content.tsx:640-650,677-687`（`llm-step-${step.step}`、`llm-python` 两处 `<Check>`/`<Copy>`）。

## Target

1. 在 `src/app/globals.css` 新增 `.copy-icon-pop`：使用 `@starting-style` 从 `scale(0.85)` + `opacity: 0`（**严禁 `scale(0)`**）过渡到 `scale(1)` + `opacity: 1`，时长 `150ms`，曲线 `cubic-bezier(0.23, 1, 0.32, 1)`。
2. 给上述 7 个组件中的每一对 `<Check>` 与 `<Copy>` 图标显式加上 `key="check"` 与 `key="copy"`（确保 React 在状态切换时重建 SVG 节点以触发 `@starting-style`），并追加 `copy-icon-pop` 类名。
3. 在 `prefers-reduced-motion: reduce` 下取消缩放，仅保留 `120ms` 透明度切换。

```css
/* target — src/app/globals.css */
/* 若 :root 尚未包含 --ease-out，先补充：--ease-out: cubic-bezier(0.23, 1, 0.32, 1); */
.copy-icon-pop {
  opacity: 1;
  transform: scale(1);
  transition:
    transform 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    opacity 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

@starting-style {
  .copy-icon-pop {
    opacity: 0;
    transform: scale(0.85);
  }
}

@media (prefers-reduced-motion: reduce) {
  .copy-icon-pop {
    transform: none;
    transition: opacity 120ms ease-out;
  }

  @starting-style {
    .copy-icon-pop {
      opacity: 0;
      transform: none;
    }
  }
}
```

```tsx
/* target exemplar — icon swap with explicit keys */
<Check key="check" className="copy-icon-pop h-3.5 w-3.5 text-emerald-600" />
<Copy key="copy" className="copy-icon-pop h-3.5 w-3.5" />
```

## Repo conventions to follow

- 纯 CSS `@starting-style` 工具类统一定义在 `src/app/globals.css`；图标尺寸（`h-3 w-3` 或 `h-3.5 w-3.5`）及颜色类（`text-emerald-600`）完全保持原样。

## Steps

1. 编辑 `src/app/globals.css`：确认 `:root` 中已定义 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1);`，并在文件末尾追加上方 `Target` 中的 `.copy-icon-pop` 规则块。
2. 依次更新以下 7 个文件中的 `<Check>` / `<Copy>` 图标，为每个切换分支中的 `<Check>` 添加 `key="check"` 与 `copy-icon-pop`，为对应的 `<Copy>` 添加 `key="copy"` 与 `copy-icon-pop`：
   - `src/components/cli/cli-diagnostics-drawer.tsx`：第 325 行 `<Check>`、第 330 行 `<Copy>`。
   - `src/components/auth/auth-modals.tsx`：第 242 行 `<Check>`、第 247 行 `<Copy>`。
   - `src/components/instances/instances-view.tsx`：第 377 行 `<Check>`、第 382 行 `<Copy>`。
   - `src/components/instances/instance-detail-modal.tsx`：第 186 行 `<Check>`、第 191 行 `<Copy>`。
   - `src/components/llm/llm-gateway-workspace.tsx`：第 990 & 995 行（`base-url`）、第 1019 & 1021 行（`model-id`）、第 1047 & 1049 行（`api-key`）。
   - `src/components/presets/deployment-guide-modal.tsx`：第 841 & 846 行（`step-${step.step}`）、第 878 & 883 行（`python`）、第 929 & 934 行（`notebook`）。
   - `src/components/presets/llm-deployment-guide-content.tsx`：第 642 & 647 行（`llm-step-${step.step}`）、第 679 & 684 行（`llm-python`）。

## Boundaries

- **禁止**修改剪贴板写入逻辑、`1500ms` 状态重置定时器或按钮文本标签。
- **禁止**改动未做 `<Check>` 图标切换的纯文字复制按钮（例如 `src/components/llm/llm-gateway-workspace.tsx:1108`、`src/components/presets/llm-deployment-guide-content.tsx:728,764,782`）。
- **禁止**使用 `scale(0)` 或过长动画（严格限制在 `150ms`）。

## Verification

- **Mechanical**:
  - 运行 `pnpm typecheck && pnpm lint && pnpm build`，全部退出码为 `0`。
- **Feel check**:
  - 打开「CLI 诊断」弹窗点击任意「复制」，以及前往 `/llm` 点击 `Model ID` / `API Key` 旁复制图标：
    - 确认绿色对勾图标在 `150ms` 内从 `0.85` 干脆浮现到 `1.0`，无过冲弹跳；1.5 秒后恢复 `<Copy>` 时同样平顺。
    - 在 DevTools → **Animations** 10% 慢放中确认起始缩放为 `0.85`（绝非 `0`）。
    - 在 DevTools → **Rendering** 开启 `prefers-reduced-motion: reduce`，确认图标不再缩放，保留 `120ms` 淡入切换。
- **Done when**: 7 个文件内所有 `<Check>`/`<Copy>` 图标切换点均带上 `key` 与 `.copy-icon-pop`，机械检查与慢放手感均通过。
