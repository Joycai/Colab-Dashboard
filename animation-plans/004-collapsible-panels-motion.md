# 004 — Animate collapsible logs and advanced panels cleanly

- **Status**: DONE
- **Commit**: `c4ec81d`
- **Severity**: MEDIUM
- **Category**: Missed opportunities / Interruptibility
- **Estimated scope**: 4 files (`src/app/globals.css`, `src/components/studio/runtime-bar.tsx`, `src/components/studio/forms/minimax-h3-form.tsx`, `src/components/llm/llm-gateway-workspace.tsx`), ~50 lines changed

## Problem

`/studio` 与 `/llm` 页面中有 4 处折叠展开面板（部署日志与高级参数）目前仅做条件渲染，展开瞬间生硬弹出，同时展开图标在 `<ChevronDown />` 与 `<ChevronUp />` 之间硬切（其中 `/llm` 的部署日志按钮甚至没有方向指示图标）：

1. `src/components/studio/runtime-bar.tsx:326-356`：
```tsx
/* src/components/studio/runtime-bar.tsx:326-356 — current */
        {runtime && runtime.logTail.length > 0 && (
          <button
            type="button"
            onClick={() => setLogsExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{logsExpanded ? '收起部署日志' : '查看部署日志'}</span>
            {logsExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>
...
      {logsExpanded && runtime && runtime.logTail.length > 0 && (
        <pre className="mt-2.5 max-h-48 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
          {runtime.logTail.join('\n')}
        </pre>
      )}
```

2. `src/components/studio/forms/minimax-h3-form.tsx:592-607`：
```tsx
/* src/components/studio/forms/minimax-h3-form.tsx:592-607 — current */
      {/* Advanced section */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70">
        <button
          type="button"
          onClick={() => setAdvancedOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-700"
        >
          <span>高级参数（Seed / Attention / Ref 尺寸）</span>
          {advancedOpen ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {advancedOpen && (
          <div className="grid grid-cols-2 gap-3 border-t border-slate-200 p-3 text-xs">
```

3. `src/components/llm/llm-gateway-workspace.tsx:665-680`：
```tsx
/* src/components/llm/llm-gateway-workspace.tsx:665-680 — current */
              {/* Collapsible Advanced Options */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                >
                  {showAdvanced ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  <span>高级引擎选项（精确文件 / MoE 卸载 / Bearer Key）</span>
                </button>

                {showAdvanced && (
                  <div className="mt-2.5 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
```

4. `src/components/llm/llm-gateway-workspace.tsx:910-928`：
```tsx
/* src/components/llm/llm-gateway-workspace.tsx:910-928 — current */
                  {snapshot.logTail.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowLogs((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        <Terminal className="h-3 w-3" />
                        <span>
                          {showLogs ? '隐藏远端部署日志' : `查看远端部署日志 (${snapshot.logTail.length} 行)`}
                        </span>
                      </button>
                      {showLogs && (
                        <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100">
                          {snapshot.logTail.join('\n')}
                        </pre>
                      )}
                    </div>
                  )}
```

## Target

1. 严禁动画化 `height`、`max-height`、`padding` 或 `margin`（避免布局重排）。仅使用 `transform` 与 `opacity`：
   - 合并 `<ChevronUp>` / `<ChevronDown>` 为单个 `<ChevronDown>`，通过 `data-open="true" | "false"` 驱动 `transform: rotate(180deg)`（`200ms cubic-bezier(0.23, 1, 0.32, 1)`）。使用 CSS transition 保证连续快速点击时图标从当前角度平滑反转，绝不从 0 重启。
   - 展开面板挂载元素添加 `.disclosure-panel`：通过 `@starting-style` 从 `opacity: 0; transform: translateY(-4px)` 过渡到 `opacity: 1; transform: translateY(0)`（`200ms cubic-bezier(0.23, 1, 0.32, 1)`）。
   - 为 4 个触发按钮补全 `aria-expanded={...}` 语义属性。
   - 在 `prefers-reduced-motion: reduce` 下取消图标旋转过渡与面板垂直位移，保留 `120ms` `opacity` 淡入。

```css
/* target — src/app/globals.css */
/* 若 :root 尚未包含 --ease-out 与 --duration-ui，先补充：
   --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
   --duration-ui: 200ms; */
.disclosure-chevron {
  transition: transform var(--duration-ui, 200ms) var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

.disclosure-chevron[data-open="true"] {
  transform: rotate(180deg);
}

.disclosure-panel {
  opacity: 1;
  transform: translateY(0);
  transition:
    transform var(--duration-ui, 200ms) var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
    opacity var(--duration-ui, 200ms) var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

@starting-style {
  .disclosure-panel {
    opacity: 0;
    transform: translateY(-4px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .disclosure-chevron {
    transition-duration: 0ms;
  }

  .disclosure-panel {
    transform: none;
    transition: opacity 120ms ease-out;
  }

  @starting-style {
    .disclosure-panel {
      opacity: 0;
      transform: none;
    }
  }
}
```

## Repo conventions to follow

- 使用 `lucide-react` 的 `ChevronDown` 图标配合 `data-open` 属性驱动纯 CSS 过渡，所有共享动画类统一写入 `src/app/globals.css`。
- 在移除 `ChevronUp` 之后，必须清理对应文件顶部的 `ChevronUp` import（经检查，这 3 个组件文件中 `ChevronUp` 均仅在上述位置使用，无其他引用）。

## Steps

1. 编辑 `src/app/globals.css`：确认 `:root` 中已定义 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1);` 与 `--duration-ui: 200ms;`，并在文件末尾追加上方 `Target` 中的 `.disclosure-chevron` 与 `.disclosure-panel` 规则块。
2. 编辑 `src/components/studio/runtime-bar.tsx`：
   - 第 6 行：移除未使用的 `ChevronUp` 导入。
   - 第 327–339 行：给 `<button>` 增加 `aria-expanded={logsExpanded}`，将 `{logsExpanded ? <ChevronUp ... /> : <ChevronDown ... />}` 替换为：
     ```tsx
     <ChevronDown
       data-open={logsExpanded ? 'true' : 'false'}
       className="disclosure-chevron h-3.5 w-3.5"
     />
     ```
   - 第 353 行：给 `<pre>` 的 `className` 追加 `disclosure-panel`。
3. 编辑 `src/components/studio/forms/minimax-h3-form.tsx`：
   - 第 6 行：移除未使用的 `ChevronUp` 导入。
   - 第 593–604 行：给 `<button>` 增加 `aria-expanded={advancedOpen}`，将三元图标切换替换为：
     ```tsx
     <ChevronDown
       data-open={advancedOpen ? 'true' : 'false'}
       className="disclosure-chevron h-3.5 w-3.5"
     />
     ```
   - 第 607 行：给面板 `<div>` 的 `className` 追加 `disclosure-panel`。
4. 编辑 `src/components/llm/llm-gateway-workspace.tsx`：
   - 第 11 行：移除未使用的 `ChevronUp` 导入。
   - 第 666–677 行：给 `<button>` 增加 `aria-expanded={showAdvanced}`，将三元图标切换替换为：
     ```tsx
     <ChevronDown
       data-open={showAdvanced ? 'true' : 'false'}
       className="disclosure-chevron h-3.5 w-3.5"
     />
     ```
   - 第 680 行：给高级选项容器 `<div>` 的 `className` 追加 `disclosure-panel`。
   - 第 912–921 行：给 `<button>` 增加 `aria-expanded={showLogs}`，并在 `<span>...</span>` 后追加：
     ```tsx
     <ChevronDown
       data-open={showLogs ? 'true' : 'false'}
       className="disclosure-chevron h-3.5 w-3.5"
     />
     ```
   - 第 923 行：给 `<pre>` 的 `className` 追加 `disclosure-panel`。

## Boundaries

- **禁止**动画化 `height`、`max-height`、`margin` 或 `padding`。
- **禁止**修改 `src/components/llm/llm-gateway-workspace.tsx:1272` 处的原生 `<details>` 元素。
- **禁止**改变任何表单字段状态或日志轮询逻辑。
- **禁止**在清理完 `ChevronUp` 后保留任何 ESLint `no-unused-vars` 警告。

## Verification

- **Mechanical**:
  - 运行 `pnpm typecheck && pnpm lint && pnpm build`，确认 0 错误且无 `ChevronUp` 未使用警告。
- **Feel check**:
  - 访问 `http://127.0.0.1:3000/studio` 与 `/llm`：
    - 展开与收起「高级参数」「高级引擎选项」「查看部署日志」「查看远端部署日志」，确认箭头在 `200ms` 内平滑旋转 180°，快速连点时能从当前角度无缝反转。
    - 确认展开内容以 `4px` 微滑 + 淡入显现，不出现高度闪烁或卡顿。
    - 在 DevTools → **Animations** 10% 慢放中确认仅 `transform` 与 `opacity` 参与动画。
    - 在 DevTools → **Rendering** 启用 `prefers-reduced-motion: reduce`，确认箭头立即切换角度无旋转动画，内容仅做 `120ms` 纯透明度淡入。
- **Done when**: 4 处折叠区均使用单图标旋转 + `.disclosure-panel` 入场、无 `ChevronUp` 残留导入、通过全部检查。
