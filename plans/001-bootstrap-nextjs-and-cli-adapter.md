# Plan 001：搭建 Next.js 脚手架与 CLI 适配底座

- **状态**：`done`
- **前置参考**：[AGENTS.md](../AGENTS.md)、[agent-invariants.md](../docs/architecture/agent-invariants.md)、[colab-cli-adapter.md](../docs/architecture/colab-cli-adapter.md)、[system-overview.md](../docs/architecture/system-overview.md)

## 目标

初始化 Next.js（App Router + TypeScript + pnpm）应用脚手架，完成官方 `google-colab-cli` 真机契约核验与双模式适配层（`real` / `mock`），并打通 **CLI 状态检查（F2）**、**Colab 认证管理（F1）** 与 **算力积分显示（F3）** 的前后端闭环。

## 实施步骤

1. **初始化 Next.js 工程**
   - 使用 `pnpm` 创建/配置 Next.js App Router + TypeScript + Tailwind CSS + ESLint + Vitest + Zod；
   - 在 `package.json` 中固定标准脚本：`dev`（默认绑定 `COLAB_DASHBOARD_HOST=127.0.0.1`）、`build`、`start`、`lint`、`typecheck`、`test`。
2. **核验本地 `google-colab-cli` 契约（Verification Gate）**
   - 检查宿主机是否已安装 `colab`（若未安装，引导或经用户确认后执行 `uv tool install google-colab-cli` / `pip install google-colab-cli`）；
   - 运行 `colab --version`、`colab --help` 及各子命令 `--help`，核对 `usage`、`sessions`、`status`、`new`、`stop`、`logout`、`auth`、`pay` 的真实参数与输出格式；
   - 将脱敏后的真实输出样例保存至 `tests/fixtures/colab-cli/`，并按实测修正 [colab-cli-adapter.md](../docs/architecture/colab-cli-adapter.md)。
3. **实现服务端基础与 CLI 适配层**
   - 实现 `src/server/config/env.ts`、`settings-store.ts`、`origin-guard.ts`；
   - 实现 `src/server/colab/locator.ts`、`redactor.ts`、`parsers.ts`、`real-adapter.ts`、`mock-adapter.ts` 与 `adapter.ts`；
   - 确保所有子进程调用使用 `execFile` / `spawn` 且 `shell: false`，并执行敏感信息脱敏。
4. **实现 F1 / F2 / F3 API 路由与共享 Schema**
   - `src/lib/schemas/`：`cli.ts`、`auth.ts`、`usage.ts`；
   - `src/app/api/cli/status/route.ts`、`src/app/api/cli/config/route.ts`；
   - `src/app/api/auth/status/route.ts`、`login/route.ts`、`logout/route.ts`、`gcp/route.ts`；
   - `src/app/api/usage/route.ts`、`src/app/api/billing/route.ts`。
5. **实现基础 WebUI 控制台**
   - 顶部状态栏（CLI 状态徽标、Mock 模式提醒、认证状态、全部刷新）；
   - CLI 诊断与自定义路径设置抽屉（含缺失安装命令复制）；
   - 认证操作流（登录提示与超时保护、登出二次确认）与算力积分卡片（含降级原文摘要展示）。

## 验证门禁（Verification Gates）

- `pnpm lint` 通过（0 error）；
- `pnpm typecheck` 通过；
- `pnpm test` 通过（覆盖二进制路径探测、输出脱敏、CLI fixture 解析与 Origin 校验）；
- `pnpm build` 通过；
- 分别在 `COLAB_CLI_MODE=mock` 与真实本地 `colab` 环境下人工验证 F1/F2/F3 页面交互与错误处理。
