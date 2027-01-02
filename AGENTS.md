# AGENTS.md

本文件为 Codex 及其他编码 Agent 提供 `colab-dashboard` 仓库的统一开发规范、工程约束与协作约定。

修改任何子系统前，请先阅读对应的需求与架构文档；若变更影响了系统行为或接口契约，须在同一次提交中同步更新本文件及相关架构说明。

## 项目概览

- **定位**：用于本地管理 Google Colab 运行时与算力配额的 WebUI 控制台。
- **技术栈**：Next.js（App Router 全栈 TypeScript）+ `pnpm`，通过服务端 CLI 适配层对接官方 Google Colab CLI（[`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli)，二进制命令 `colab`）。
- **核心功能模块（5 大模块）**：
  1. **Colab 认证管理**：探测当前认证状态、触发或引导浏览器 OAuth 登录/重认证、退出登录（`colab logout`），以及可选的会话级 GCP 认证（`colab auth [-s NAME]`）。
  2. **本地 Colab CLI 状态检查**：按配置覆盖路径与系统环境变量探测 `colab` 二进制文件、检查版本与子命令能力、支持配置自定义 CLI 路径，并在缺失或异常时提供安装/修复指引。
  3. **算力积分显示**：展示当前账户剩余算力积分（Compute Units）、消耗速率（若 CLI 提供）、最后刷新时间、降级原始摘要以及 Colab 订阅/充值入口（`colab pay`）。
  4. **当前运行实例**：实时列出活跃 Colab 会话（`colab sessions`）与实例硬件/状态详情（`colab status [-s NAME]`，含加速器类型、高内存标记、运行时长或元数据等）。
  5. **预配置实例模板与生命周期管理**：在本地管理可复用的实例预设模板（CRUD 与内置默认预设），基于模板创建新实例（`colab new`），以及销毁指定当前运行实例（`colab stop`）并附带显式二次确认。

## 工作区结构

### 当前骨架结构（已初始化）

- [`.codex/`](.codex/README.md)：项目级 Codex 配置（[`config.toml`](.codex/config.toml) 与目录说明）。
- `.agents/skills/`：仓库本地 Skill 存放目录。
- `docs/`：产品需求与架构设计文档。
- `plans/`：按编号管理的执行计划（[`plans/README.md`](plans/README.md)）。
- [`.env.example`](.env.example)：本地运行配置示例。

### Next.js 应用结构（Plan 001 / Plan 002 / Plan 003 / Plan 004 已落地）

- `src/app/`：Next.js App Router 页面与 Route Handlers（`src/app/api/**`、`/studio` 创作工坊、`/director` 视频导演工作台、`/llm` LLM OpenAI API 网关）。
- `src/components/`：按功能域划分的 React UI 组件（`console/` 3-Context 拆分与 `console-provider.tsx` 聚合入口、CLI 状态、认证面板、算力卡片、运行实例列表、`presets/` 含 `guide/` 共享部署指引与 `editor/` 模板编辑器子模块、`studio/forms/` 含公共原语及 `minimax-h3/` / `minimax-h3-image/` / `character-studio/` 分模型子表单、`director/` 含 `previs/` Three.js 预演台、`generation/` H3/MCP 生成台、`flow-relay/` 续拍面板、`mcp/` 服务配置与 `workspace/` 状态/布局子模块、`llm/` 网关运行时 Hook 与配置/端点/冒烟测试卡片）。
- `src/server/colab/`：Google Colab CLI 二进制探测、子进程执行、输出脱敏与解析适配器（`real` / `mock`）。
- `src/server/presets/`：本地预配置实例模板的原子化 JSON 持久化存储（含内置 `MiniMax-H3`、`MiniMax-H3-Image`、`Qwen-Image-Edit-2511`、`HF GGUF LLM`、`Gemma 4 31B Abliterated`、`Gemma 4 26B-A4B MoE` 与 `Gemma 4 26B-A4B Heretic` 创意写作部署模板增量播种）。
- `src/server/runtime/`：跨领域共享运行时底座（统一回环端口/探活 `loopback.ts`、受管 SSH 隧道 `ssh-tunnel.ts`、交互式 `colab drivemount` `drive-mount-manager.ts` 与跨领域部署切换协调器 `session-deployment-coordinator.ts`）。
- `src/server/http/`：HTTP 安全与响应底座（SSRF / 回环 URL 守卫 `url-guard.ts`、支持 HTTP Range 206 的文件流式输出 `file-stream.ts` 与统一响应/同源校验 `response.ts`）。
- `src/server/fs/`：跨 HMR / 多分块的 `globalThis` 串行化原子 JSON/文件写入底座（`atomic-json-store.ts`）。
- `src/server/studio/`：多模态创作工坊服务端底座（`.local-data/studio/` 资产与任务存储、魔数探测 `media-sniff.ts`、受管 `127.0.0.1` SSH 隧道、一键部署编排、ComfyUI 客户端、任务调度与 Mock 引擎）。
- `src/server/director/`：视频导演工作台服务端底座（本地 video_project 工作区注册与受限路径扫描、Blender `.blend` → GLB 隔离缓存转换、Stdio/Streamable-HTTP/SSE MCP 客户端与 0600 脱敏配置存储）。
- `src/server/llm/`：HF GGUF LLM 服务端托管网关（`llama-server` CUDA 一键部署编排、受管 `127.0.0.1:<port>/v1` SSH 隧道、`/health` 与 `/v1/models` 探测、对话冒烟测试）。
- `src/server/config/`：服务端环境变量解析、自定义 CLI 路径配置与 Origin 安全校验。
- `src/lib/schemas/`：前后端共享的 Zod 校验契约与 TypeScript 类型定义（含多部署模板 `deployment.ts`、创作工坊 `studio.ts`、导演工作台 `director.ts`、LLM 网关 `llm.ts` 与实例启动显卡覆盖契约）。
- `src/lib/deployments/`：内置部署模板矩阵与脚本/Notebook 生成器（`minimax-h3.ts`、`minimax-h3-image.ts`、`qwen-image-edit-2511.ts` 与 `hf-gguf-llm.ts`）。
- `src/lib/studio/`：多模态工作台插件注册表（`registry.ts`）与模型工作流构建器（`models/minimax-h3.ts`、`models/minimax-h3-image.ts`、`models/qwen-image-edit-2511.ts`）。
- `tests/`：单元测试、API 路由测试与 CLI 输出 fixture（`tests/fixtures/colab-cli/`）。

## 核心工程不变量（Hard Invariants）

详细规则与实现约束见 [agent-invariants.md](docs/architecture/agent-invariants.md)，以下为不可违反的底线：

1. **子进程安全**：调用 `colab` 必须使用 `execFile` / `spawn` 并传入显式参数数组（强制 `shell: false`）。严禁将用户输入拼接到 shell 命令字符串中；会话名、加速器枚举与自定义 CLI 路径必须经过严格白名单校验。
2. **凭据与日志卫生**：严禁在本地应用存储（`COLAB_DASHBOARD_DATA_DIR`）或日志中保存 Google/Colab OAuth Token 或 Cookie；所有返回给浏览器的 CLI stdout/stderr 或错误信息必须先经过敏感信息脱敏。
3. **本机回环安全**：默认仅监听 `127.0.0.1`（`COLAB_DASHBOARD_HOST=127.0.0.1`）；所有变更类 API（`POST` / `PATCH` / `DELETE`）必须校验同源 `Origin` / `Host`，防止跨站请求伪造操作本地 CLI。
4. **Next.js 运行时边界**：一切 `child_process` 调用与本地文件系统读写只能存在于 `src/server/**` 及显式声明 `export const runtime = 'nodejs'` 的 Route Handlers / Server Components 中，禁止泄露到 Edge Runtime 或客户端 bundle。
5. **破坏性操作二次确认**：销毁实例（`colab stop`）与退出认证（`colab logout`）必须在前端提供明确的二次确认交互，并在服务端接口执行参数校验与确认标识校验。
6. **CLI 契约先验测试**：在编写或修改任何 `colab` 输出解析器前，必须对照本地已安装的 `colab --help` 与真实输出格式核验命令标志与输出字段，并在 `tests/fixtures/colab-cli/` 保留对应测试夹具（fixture）。

## 常用命令

### 本地 CLI 探测

- `which colab` — 检查当前 `PATH` 中是否已安装官方 `colab` CLI
- `colab version` — 查看本地 `colab` 版本（v0.8.1 不支持 `--version`）
- `colab --help` — 核对子命令与参数契约

### Next.js 应用命令（Plan 001 起已启用）

- `pnpm dev` — 启动本地 Next.js 开发服务器（默认 `127.0.0.1:3000`）
- `pnpm lint` — 执行 ESLint 检查
- `pnpm typecheck` — 执行 `tsc --noEmit` 类型检查
- `pnpm test` — 运行 Vitest 单元测试与契约夹具测试
- `pnpm test:rust` — 运行 Tauri 桌面端 Rust 单元测试（`cargo test --manifest-path src-tauri/Cargo.toml`）
- `pnpm build` — 构建生产版本并校验 App Router 编译

## 子系统文档导航

| 关注领域 | 文档位置 |
|---|---|
| 五大功能产品需求、边界条件与验收标准 | [requirements.md](docs/requirements.md) |
| 编码不变量、安全边界与测试约束 | [agent-invariants.md](docs/architecture/agent-invariants.md) |
| Next.js 目录结构、API 路由与数据模型 | [system-overview.md](docs/architecture/system-overview.md) |
| 官方 `google-colab-cli` 命令映射与适配器接口 | [colab-cli-adapter.md](docs/architecture/colab-cli-adapter.md) |
| 里程碑路线图与分阶段实施计划 | [plans/README.md](plans/README.md) |

## Agent 协作工作流

- 新功能与文档迭代建议使用 `codex/` 前缀分支（例如 `codex/bootstrap-nextjs`）。
- 未落地 Next.js 脚手架前，严禁擅自生成临时的 `package.json` 或偏离 [001-bootstrap-nextjs-and-cli-adapter.md](plans/001-bootstrap-nextjs-and-cli-adapter.md) 的目录结构。
- 若发现本地安装的 `google-colab-cli` 子命令或输出格式与 [colab-cli-adapter.md](docs/architecture/colab-cli-adapter.md) 存在差异，必须先记录真实 CLI 输出并更新文档与测试夹具，再调整解析逻辑。
