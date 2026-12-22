# Plan 005: Tauri v2 + Sidecar 桌面应用封装方案

- **状态**：`done`
- **分支**：`codex/tauri-p1-foundation`
- **目标**：将 `colab-dashboard` 封装为轻量级跨平台桌面 App（首选 macOS `.app` / `.dmg`），同时完整保留现有 Web 控制台、本地回环安全边界与 `assertSameOrigin` CSRF 保护。

## 架构设计

```text
Tauri v2 桌面壳 (Rust)
  ├─ 1. 动态分配空闲回环端口 (127.0.0.1:<port>)
  ├─ 2. 补全用户 Login Shell PATH，确定可写 AppData 数据目录
  ├─ 3. 拉起 Sidecar: bundled node + .next/standalone/server.js
  │     ├─ HOSTNAME=127.0.0.1
  │     ├─ PORT=<port>
  │     ├─ COLAB_DASHBOARD_APP_MODE=desktop
  │     └─ COLAB_DASHBOARD_DATA_DIR=<app_data_dir>
  ├─ 4. 轮询 GET http://127.0.0.1:<port>/api/health 直至 ok
  ├─ 5. 主 WebView 直接加载 http://127.0.0.1:<port>
  │     └─ 天然满足 origin-guard 同源 loopback 校验（绝不使用 file:// 或 tauri:// 直调 API）
  ├─ 6. 拦截 Google OAuth / Colab Billing 等外链，交由系统默认浏览器打开
  └─ 7. before_quit / ExitRequested 向 Sidecar 发送 SIGTERM，优雅回收全部 ssh / colab 子进程
```

## 分阶段实施

### Phase 1（P1）：服务端底座与进程生命周期加固（当前分支）

- [x] `next.config.ts` 启用 `output: 'standalone'`。
- [x] 新增无副作用健康检查端点 `GET /api/health`（`runtime = 'nodejs'`，`dynamic = 'force-dynamic'`，不触发 CLI）。
- [x] `src/server/config/env.ts` 支持 `COLAB_DASHBOARD_APP_MODE=desktop` 与跨平台默认数据目录解析（`resolveDefaultDataDir`）：
  - macOS：`~/Library/Application Support/colab-dashboard`
  - Windows：`%APPDATA%\colab-dashboard`
  - Linux：`${XDG_DATA_HOME:-~/.local/share}/colab-dashboard`
  - Web 开发默认：`<cwd>/.local-data`
- [x] `src/server/process/cleanup.ts` 统一抽取 `terminateChildProcess` 与 `runRegisteredCleanupHandlers`，补齐 `SIGINT` / `SIGTERM` / `SIGHUP` 信号监听，确保退出时同步终止全部托管子进程。
- [x] 补齐全部 5 类子进程管理器的清理钩子接入：
  - `src/server/studio/tunnel-manager.ts`
  - `src/server/llm/tunnel-manager.ts`
  - `src/server/studio/runtime-orchestrator.ts`
  - `src/server/llm/runtime-orchestrator.ts`
  - `src/server/colab/login-manager.ts`（本次新增）
  - `src/server/studio/drive-mount-manager.ts`（本次新增）
  - `src/server/colab/creation-manager.ts`（本次新增）
- [x] `src/server/colab/locator.ts` 新增 `locateSshBinary()`，在 GUI 启动极简 `PATH` 环境下可靠定位 `/usr/bin/ssh` 等路径，并接入 Studio / LLM 双隧道管理器。
- [x] 修正 `topbar.tsx` 中 `/studio` 过期副标题。
- [x] 补齐单元测试与 API 测试（`cleanup.test.ts`、`env.test.ts`、`health-route.test.ts`、`locator.test.ts`）。

### Phase 2（当前分支已完成）：Tauri v2 桌面壳与 Sidecar 打包

- [x] 初始化 `src-tauri/`（Tauri v2 + `tauri-plugin-opener` + 启动加载页 `loader/index.html` + 应用图标）。
- [x] 编写 [prepare-tauri-sidecar.mjs](../scripts/prepare-tauri-sidecar.mjs)：
  - 执行 `pnpm build` 生成 `.next/standalone`（支持 `--skip-build`）；
  - 使用 `dereference: true` 复制 `.next/standalone`、`.next/static` 与 `public`（若有）至 `src-tauri/resources/standalone/`；
  - 复制目标架构对应的 `node` sidecar 至 `src-tauri/binaries/node-<triple>`。
- [x] 在 Rust 侧（`src-tauri/src/lib.rs`）实现：
  - 绑定 `127.0.0.1:0` 动态探测空闲端口；
  - 读取用户登录 Shell `PATH` 并注入 Sidecar 环境变量；
  - 轮询 `http://127.0.0.1:<port>/api/health`（直连 `TcpStream`，不受系统代理影响），带早退/超时错误提示；
  - 外链拦截并用系统默认浏览器打开；
  - 应用退出（`RunEvent::Exit`）时发送 `SIGTERM`（1.5s 优雅等待后 `SIGKILL` 兜底）。
- [x] 配置 `tauri.conf.json`、`capabilities/default.json` 与 `package.json`（`desktop:prepare` / `desktop:dev` / `desktop:build`）。
- [x] 在 macOS 上完成 `pnpm tauri build --bundles app`（产物 `Colab Dashboard.app`，181.74 MiB），并对包内 `MacOS/node` + `Resources/standalone/server.js` 完成 `/api/health`、首页、`/api/presets` 与 `SIGTERM` 退出冒烟测试。

## 验收门禁（Phase 1 & Phase 2）

- `pnpm lint` 通过
- `pnpm typecheck` 通过
- `pnpm test` 全部通过（23 个测试文件 / 101 个测试）
- `pnpm build` 通过且产物 `.next/standalone/server.js` 存在
- `pnpm tauri build --bundles app` 通过且包内 Sidecar 冒烟测试返回 `200` 与 `SIGTERM_EXIT: 0`
