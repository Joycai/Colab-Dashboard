# Animation Improvement Plans

本目录存放基于 Emil Kowalski 动效设计原则生成的独立可执行实施计划。由于仓库既有的 `plans/` 目录已用于功能里程碑计划（`001`–`004`），动效专项计划统一归档于 `animation-plans/`。

- **基线 Commit**：`c4ec81d`
- **设计基调**：高信息密度本地算力控制台，克制、低延迟（全部 UI 动效 ≤ 220ms，仅动画化 `transform` 与 `opacity`，完整支持 `prefers-reduced-motion: reduce`）。

## 计划清单

| # | 计划标题 | 严重度 | 类别 | 依赖 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 001 | [Add native dialog enter/exit transitions and motion tokens](001-native-dialog-transitions.md) | HIGH | Missed opportunities / Cohesion & tokens | 无 | DONE |
| 002 | [Float global notice banner and add symmetric top-edge motion](002-global-notice-overlay-motion.md) | HIGH | Missed opportunities / Interruptibility | 建议先执行 001（已内置 token 回退，可独立执行） | DONE |
| 003 | [Add subtle press feedback to action buttons](003-button-press-feedback.md) | MEDIUM | Physicality & origin / Accessibility | 建议先执行 001（已内置 token 回退，可独立执行） | DONE |
| 004 | [Animate collapsible logs and advanced panels cleanly](004-collapsible-panels-motion.md) | MEDIUM | Missed opportunities / Interruptibility | 建议先执行 001（已内置 token 回退，可独立执行） | DONE |
| 005 | [Add subtle state pop to copy-to-clipboard icon swaps](005-copy-icon-feedback-motion.md) | LOW | Physicality & origin / State indication | 建议先执行 001（已内置 token 回退，可独立执行） | DONE |

## 推荐执行顺序

1. **001 → 002 → 003 → 004 → 005**
2. **说明**：`001` 在 `src/app/globals.css` 建立共享 `:root` 动效 token，并以最小改动一次覆盖全站 10 个原生 `<dialog>` 弹窗，性价比最高；`002` 紧随其后解决全局通知条造成的整页内容跳动问题；`003`、`004`、`005` 彼此正交无冲突，可在 `001` 完成后按需并行或顺序推进。每个计划文件均已内联完整的 CSS 变量回退与代码上下文，可单独交给任意执行 Agent 落地。

## 执行方式

使用以下命令或将单个计划文件直接交由编码 Agent 执行：

```text
/improve-animations execute animation-plans/001-native-dialog-transitions.md
```
