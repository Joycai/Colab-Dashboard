<div align="center">

# Colab Dashboard

**基于 Next.js 全栈架构构建的本地优先 WebUI 控制台，用于管理 Google Colab 运行时、算力配额、多模态 ComfyUI 创作工坊以及兼容 OpenAI API 的 GGUF LLM 网关。**

[English](README.md) | 简体中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![pnpm](https://img.shields.io/badge/pnpm-package_manager-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![GitHub Stars](https://img.shields.io/github/stars/Joycai/Colab-Dashboard?style=flat)](https://github.com/Joycai/Colab-Dashboard/stargazers)
[![GitHub Issues](https://img.shields.io/github/issues/Joycai/Colab-Dashboard)](https://github.com/Joycai/Colab-Dashboard/issues)
[![Last Commit](https://img.shields.io/github/last-commit/Joycai/Colab-Dashboard)](https://github.com/Joycai/Colab-Dashboard/commits/main)

</div>

---

## 项目简介

**Colab Dashboard** 是一个面向本地环境的 **Next.js（App Router 全栈 TypeScript）** WebUI 控制台，通过服务端 Node.js 适配层安全调用 Google 官方 [`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli)（`colab` 命令）。项目提供认证状态管理、算力积分监控、实例生命周期调度与预设模板管理，并进一步集成了基于受管 `127.0.0.1` SSH 隧道的多模态 ComfyUI 创作工坊（`/studio`）以及 Hugging Face GGUF 大模型 OpenAI API 托管网关（`/llm`）。

---

## 核心功能

### 1. Colab 基础控制台（`/`、`/instances`、`/presets`）
- **本地 Colab CLI 状态检查**：按自定义覆盖路径（`COLAB_CLI_PATH`）、`PATH` 与常见用户二进制目录自动探测 `colab` 可执行文件，展示版本、子命令就绪状态及安装修复指引。
- **Colab 认证管理**：检测当前认证状态、触发或引导浏览器 OAuth 登录、支持带显式二次确认的退出登录（`colab logout`），以及可选的会话级 GCP 认证（`colab auth [-s NAME]`）。
- **算力积分与订阅监控**：展示剩余算力积分（Compute Units）、消耗速率（若 CLI 返回）、最后刷新时间、降级原始摘要及 `colab pay` 充值入口。
- **当前运行实例与规格详情**：实时列出活跃 Colab 会话（`colab sessions`）与硬件详情（`colab status [-s NAME]`），支持 CPU / T4 / L4 / A100 / H100 / G4 / TPU 及高内存标记识别。
- **预设模板与生命周期管理**：本地原子化 JSON 存储（`presets.json`），内置基础与部署预设，支持按模板一键创建实例（`colab new`，支持显卡与高内存覆盖）以及带二次确认的安全销毁（`colab stop`）。

### 2. 多模态创作工坊（`/studio`）
基于受管 `127.0.0.1` SSH 隧道连接 Colab 远端 ComfyUI 服务，内置交互式 `colab drivemount` 挂载、一键环境准备，以及支持 HTTP Range（`206`）流式预览的本地持久化资产库（`.local-data/studio/`）：
- **音视频生成（`MiniMax-H3`）**：
  - 支持 `Ref2VA`（1–3 张参考图 `<Picture 1..3>` + 1–3 段参考视频 `<Video 1..3>`，支持可选 `ref_video_audios` 原声透传）、`FL2VA`（首尾帧）与 `T2VA` 模式。
  - 支持 4-step / 8-step Turbo 加速 LoRA、社区 `Simzy/MiniMax-H3-Character-Swap-LoRA`，原生输出 24fps 视频与 32kHz 立体声音轨。
- **高分辨率生图与多图编辑（`MiniMax-H3-Image`）**：
  - 支持原生 2K–4K / 16MP 文生图（`T2I`）与多图参考编辑（`Edit`，最多支持 16 张参考图 `<Picture 1..16>`）。
  - 支持 6-Step CFG-1 极速采样，并可跨模板复用 Google Drive 中缓存的 Qwen3-VL 32B 权重。
- **换人 / 换装 / 一致性工作台（`/studio?modality=character`）**：
  - **双引擎切换**：`Qwen-Image-Edit-2511`（L4 24GB 即可流畅运行）与 `MiniMax-H3-Image`（原生 4K）。
  - **四大结构化任务**：`outfit-swap`（换装）、`character-swap`（换人）、`consistency`（多视角一致性）、`extract-outfit`（服装提取）。
  - 预置社区 LoRA 套件（4-Step Lightning、BFS Head Swap v5 2511、Multiple-Angles、Extract-Outfit），并支持挂载自定义 `.safetensors` LoRA。

### 3. HF GGUF LLM OpenAI API 网关（`/llm`）
- 一键在 Colab GPU 上编译或部署 `llama.cpp`（`llama-server` CUDA 版），支持任意公开或授权 Hugging Face GGUF 仓库（默认示例：`AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF`）。
- 支持按显卡自动推荐量化规格、FlashAttention 与 MoE 专家分层卸载。
- 支持 Google Drive 模型权重缓存、受管 `127.0.0.1:<port>/v1` SSH 隧道、`/health` 与 `/v1/models` 探活，以及内置对话冒烟测试面板。

### 4. 一键部署脚本与 Notebook 生成器
- 为 4 个自动化部署模板分别生成显卡自适应 CLI 步骤、独立 `.py` 执行脚本（`colab exec --timeout 0`）与 4-cell nbformat 4.5 `.ipynb` Notebook。
- 支持 Google Drive 权重缓存复用（`nvme-sync` / `drive-symlink`），避免重启 Colab 后重复下载大模型权重。

---

## 内置预设与部署模板

| ID | 预设名称 | 默认加速器 | 用途说明 |
|---|---|---|---|
| `preset-cpu-standard` | CPU 标准版 | CPU | 轻量脚本测试、数据预处理与不消耗 GPU 配额的日常验证 |
| `preset-t4-standard` | T4 常规调试 | T4 GPU | 高性价比推理与中小规模调试 |
| `preset-l4-inference` | L4 推理环境 | L4 GPU (24GB) | 量化大模型推理与视觉编辑任务 |
| `preset-a100-highmem` | A100 高内存训练 | A100 GPU (高内存) | 微调训练与重度算力负载 |
| `preset-minimax-h3-deploy` | MiniMax-H3 音视频生成部署 | G4 GPU (高内存) | ComfyUI + `Comfy-Org/MiniMax-H3`，支持自适应量化、Drive 缓存与 Turbo 加速 |
| `preset-minimax-h3-image-deploy` | MiniMax-H3-Image 4K 生图与多图编辑 | A100 GPU (高内存) | ComfyUI + `Comfy-Org/MiniMax-H3-Image`，原生 16MP/4K 出图与最多 16 图参考编辑 |
| `preset-qwen-image-edit-2511-deploy` | Qwen-Image-Edit-2511 换人/换装/一致性 | L4 GPU | ComfyUI + 社区 LoRA 套件（换装、换头、多视角一致性与服装提取） |
| `preset-hf-gguf-llm-deploy` | Hugging Face GGUF LLM (OpenAI API) | A100 GPU (高内存) | `llama.cpp` (`llama-server` CUDA) 托管部署 + 本地 OpenAI API 隧道 |

---

## 前置依赖与快速开始

### 前置依赖
- **Node.js**：推荐 `>= 20 LTS`
- **pnpm**：包管理器（可通过 `npm install -g pnpm` 或 Corepack 启用）
- **Google Colab CLI**：官方 [`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli)（已基于 `colab` v0.8.1 验证）

```bash
# 推荐使用 uv 安装
uv tool install google-colab-cli

# 或使用 pip 安装
pip install google-colab-cli

# 检查 CLI 是否就绪
which colab && colab version
```

### 安装与启动

```bash
git clone https://github.com/Joycai/Colab-Dashboard.git
cd Colab-Dashboard
pnpm install
cp .env.example .env.local
pnpm dev
```

启动后在浏览器访问 `http://127.0.0.1:3000`。

> **离线开发 / 演示模式**：在 `.env.local` 中设置 `COLAB_CLI_MODE=mock`，即可在不登录 Colab 或不占用真实 GPU 运行时的情况下体验控制台、`/studio` 与 `/llm` 完整交互流程。

---

## 环境变量配置

可在 `.env.local` 中配置以下环境变量（详见 [`.env.example`](.env.example)）：

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `COLAB_CLI_PATH` | *（留空）* | 可选，显式指定 `colab` 可执行文件绝对路径；留空时按 `PATH` 与常见用户 bin 目录自动探测。 |
| `COLAB_CLI_TIMEOUT_MS` | `30000` | CLI 子进程单次调用超时时间（毫秒）。 |
| `COLAB_DASHBOARD_DATA_DIR` | `.local-data` | 本地数据目录，仅用于存储实例预设、工坊媒体资产与非敏感配置，严禁写入 OAuth 凭据。 |
| `COLAB_DASHBOARD_HOST` | `127.0.0.1` | Next.js 服务绑定地址（默认仅监听本机回环地址）。 |
| `PORT` | `3000` | Next.js 服务监听端口。 |
| `COLAB_CLI_MODE` | `real` | CLI 适配模式：`real`（调用真实 `colab` CLI）或 `mock`（离线模拟数据模式）。 |

---

## 常用开发命令

```bash
pnpm dev         # 启动本地 Next.js 开发服务器（默认 127.0.0.1:3000）
pnpm build       # 构建生产版本并校验 App Router 编译
pnpm start       # 启动生产服务器（默认 127.0.0.1:3000）
pnpm lint        # 执行 ESLint 代码检查
pnpm typecheck   # 执行 TypeScript 类型检查（tsc --noEmit）
pnpm test        # 运行 Vitest 单元测试、API 路由测试与 CLI 夹具测试
pnpm test:watch  # 以监听模式运行 Vitest
pnpm test:rust   # 运行 Tauri 桌面端 Rust 单元测试
```

---

## 推荐安装的 Agent Skills

本地 Agent 技能文件（`.agents/skills/`、`.claude/`、`skills-lock.json`）已加入 `.gitignore`，不纳入版本控制。使用 AI 编码 Agent 参与开发时，推荐按需安装以下技能：

| Skill | 来源仓库 | 用途说明 |
|---|---|---|
| `modern-web-guidance` | [`GoogleChrome/modern-web-guidance`](https://github.com/GoogleChrome/modern-web-guidance) | 现代 HTML/CSS 与客户端 Web API 最佳实践 |
| `nextjs-app-router-patterns` | [`wshobson/agents`](https://github.com/wshobson/agents) | Next.js 14+ App Router 开发模式（Server Components、流式渲染、数据获取） |
| `tailwindcss-advanced-layouts` | [`JosiahSiegel/claude-plugin-marketplace`](https://github.com/JosiahSiegel/claude-plugin-marketplace) | Tailwind CSS v4 Grid、Flexbox 与容器查询等高级布局技巧 |

```bash
npx skills add GoogleChrome/modern-web-guidance --skill modern-web-guidance
npx skills add wshobson/agents --skill nextjs-app-router-patterns
npx skills add JosiahSiegel/claude-plugin-marketplace --skill tailwindcss-advanced-layouts
```

---

## 安全边界与工程不变量

详细规则请阅读 [`AGENTS.md`](AGENTS.md) 与 [`agent-invariants.md`](docs/architecture/agent-invariants.md)：

1. **子进程安全**：所有 `colab` 与 SSH 调用均采用 `execFile` / `spawn` 并传入显式参数数组（强制 `shell: false`）；会话名、加速器枚举与自定义 CLI 路径均经过严格白名单校验。
2. **凭据与日志卫生**：严禁在 `COLAB_DASHBOARD_DATA_DIR` 或日志中持久化 Google/Colab OAuth Token 或 Cookie；所有返回给浏览器的 CLI stdout/stderr 与错误信息均先经过敏感信息脱敏。
3. **本机回环与 CSRF 防护**：默认仅绑定 `127.0.0.1`，所有变更类 API（`POST` / `PATCH` / `DELETE`）均执行同源 `Origin` / `Host` 校验。
4. **Node.js 运行时隔离**：所有 `child_process` 调用与本地文件系统读写严格隔离在 `src/server/**` 及显式声明 `export const runtime = 'nodejs'` 的 Route Handlers 中。
5. **破坏性操作二次确认**：停止实例（`colab stop`）、退出认证（`colab logout`）与删除预设均具备前端显式二次确认与服务端校验。

---

## 项目结构与文档索引

```text
colab-dashboard/
├── AGENTS.md                         # 开发规范与核心工程不变量
├── LICENSE                           # MIT 开源许可证
├── README.md                         # 英文文档
├── README.zh-CN.md                   # 简体中文文档
├── .env.example                      # 环境变量配置示例
├── docs/
│   ├── requirements.md               # 五大核心功能需求规格与验收标准
│   └── architecture/
│       ├── agent-invariants.md       # 安全边界与编码不变量
│       ├── colab-cli-adapter.md      # 官方 CLI 命令映射与解析契约
│       └── system-overview.md        # Next.js 系统结构、API 路由与数据模型
├── plans/
│   └── README.md                     # 分阶段实施计划路线图（001 ~ 004）
├── scripts/                          # 桌面端 sidecar 打包与构建脚本
├── src-tauri/                        # Tauri v2 桌面端壳（navigation/env_path/health/sidecar）
├── src/
│   ├── app/                          # App Router 页面（/, /instances, /presets, /studio, /director, /llm）与 API 路由
│   ├── components/                   # 控制台、模板、创作工坊、导演工作台与 LLM 网关模块化组件
│   ├── lib/
│   │   ├── deployments/              # GPU 自适应部署脚本与 Notebook 生成器（含共享 helpers）
│   │   ├── schemas/                  # 前后端共享 Zod 校验契约
│   │   └── studio/                   # 多模态创作工坊插件注册表与 ComfyUI 工作流构建器
│   └── server/
│       ├── colab/                    # Colab CLI 二进制探测、子进程执行、脱敏与解析器（real / mock）
│       ├── config/                   # 环境变量解析、自定义 CLI 路径存储与 Origin 校验
│       ├── director/                 # 本地视频项目扫描、Blender GLB 转换、MCP 与 Flow 续拍
│       ├── fs/                       # 串行化原子 JSON/文件写入底座
│       ├── http/                     # 回环/SSRF URL 守卫、Range 206 流式输出与统一响应
│       ├── llm/                      # llama-server 部署编排与本地 OpenAI API SSH 隧道管理
│       ├── presets/                  # 原子化 JSON 预设存储与内置部署模板
│       ├── runtime/                  # 共享回环探活、SSH 隧道、Drive 挂载与部署切换协调器
│       └── studio/                   # ComfyUI 客户端、SSH 隧道、Drive 挂载、任务调度与资产存储
└── tests/                            # 单元测试、API 路由测试与 CLI 输出夹具
```

### 快速导航
- 开发规范与不变量：[`AGENTS.md`](AGENTS.md) · [`agent-invariants.md`](docs/architecture/agent-invariants.md)
- 产品需求规格：[`requirements.md`](docs/requirements.md)
- 系统架构与 API 契约：[`system-overview.md`](docs/architecture/system-overview.md)
- CLI 适配层设计：[`colab-cli-adapter.md`](docs/architecture/colab-cli-adapter.md)
- 实施计划路线图：[`plans/README.md`](plans/README.md)

---

## 免责声明与开源协议

- **免责声明**：本项目为独立的开源工具，通过对接 [`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli) 运行，与 Google LLC 无隶属、背书或赞助关系。请在运行任务时遵守 Google Colab 的服务条款与可接受使用政策。
- **开源协议**：本项目基于 [MIT License](LICENSE) 开源。
