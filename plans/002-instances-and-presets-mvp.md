# Plan 002：运行实例监控与预配置模板生命周期 MVP

- **状态**：`done`
- **前置依赖**：[001-bootstrap-nextjs-and-cli-adapter.md](001-bootstrap-nextjs-and-cli-adapter.md)
- **前置参考**：[requirements.md](../docs/requirements.md)、[agent-invariants.md](../docs/architecture/agent-invariants.md)、[system-overview.md](../docs/architecture/system-overview.md)

## 目标

完成 **当前运行实例（F4）** 与 **基于预配置模板的实例创建 / 当前实例销毁（F5）**，形成完整可日常使用的 Colab WebUI MVP。

## 实施步骤

1. **实现本地预设模板存储（`src/server/presets/`）**
   - 定义 `src/lib/schemas/preset.ts` 与 `instance.ts`（含严格的 `sessionName` 正则与受控加速器枚举）；
   - 实现 `defaults.ts`（CPU Standard、GPU T4、GPU L4、GPU A100 High-RAM 等内置初始模板）；
   - 实现 `store.ts`：首次读取自动播种，写入采用同目录临时文件 + `rename` 原子替换。
2. **实现预设模板与实例生命周期 API**
   - `GET/POST /api/presets`、`PATCH/DELETE /api/presets/[id]`；
   - `GET/POST /api/instances`（创建前校验 `presetId` 或受控硬件配置，并校验 `sessionName` 白名单）；
   - `GET/DELETE /api/instances/[name]`（销毁前校验显式确认参数并经过 `origin-guard`）。
3. **实现前端运行实例面板与预设工作区**
   - 当前运行实例列表：展示会话名称、运行状态、加速器型号、高内存标识、详情刷新与「销毁实例」入口；
   - 销毁二次确认弹窗：明确展示会话名与停止计费提示，执行中锁定提交防止重复请求；
   - 预配置实例模板网格：支持新建、编辑、删除预设，以及一键展开「基于此预设创建」确认会话名并启动实例（创建/销毁完成后自动刷新实例列表与算力积分）。
4. **补全测试与文档同步**
   - 新增 `presets/store.ts` 原子写入与默认播种测试；
   - 新增 `/api/instances`、`/api/presets` 入参校验、防注入与 `Origin` 校验测试；
   - 核对并更新 [AGENTS.md](../AGENTS.md) 与 [system-overview.md](../docs/architecture/system-overview.md)。

## 验证门禁（Verification Gates）

- `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部通过；
- 在 `COLAB_CLI_MODE=mock` 下完整演练「创建/编辑/删除预设 → 基于预设创建实例 → 查看运行实例 → 二次确认销毁实例」全流程；
- 在真实 `colab` 环境下验证至少一次 CPU 实例创建与销毁闭环（避免不必要 GPU 配额消耗）。
