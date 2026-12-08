# colab-dashboard

用于管理 Google Colab 的本地 WebUI 控制台，基于 **Next.js（App Router 全栈 TypeScript）** 构建，通过服务端适配器对接 Google 官方 [`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli)（`colab` 命令）。

> **当前仓库状态**：已完成 **Plan 001** 与 **Plan 002 MVP**（Next.js App Router 三模块控制台、`google-colab-cli` v0.8.1 双模式适配层、F1~F5 全栈闭环与自动化测试）。可通过 `pnpm dev` 启动本地服务使用。

## 核心功能

1. **Colab 认证管理**：检测登录/认证状态、发起或引导 OAuth 登录认证、退出登录，并支持可选的会话级 GCP 认证（`colab auth`）。
2. **本地 Colab CLI 状态检查**：自动探测本地 `colab` 可执行文件与自定义路径覆盖，展示版本、子命令可用性及安装/修复指引。
3. **算力积分显示**：读取并展示算力积分余额、消耗速率（如可用）、更新时间与 Colab 充值/订阅入口。
4. **当前运行实例**：查看当前活跃 Colab 运行时列表与详细硬件规格（CPU / T4 / L4 / A100 / H100 / TPU、高内存标记等）。
5. **预配置实例创建与销毁**：在本地保存常用的实例硬件预设模板，一键基于预设创建新实例，并支持安全销毁当前运行实例。

## 计划技术栈

- **框架**：Next.js（App Router，TypeScript，`runtime = 'nodejs'` Route Handlers）
- **包管理**：`pnpm`
- **数据校验**：Zod（前后端共享 schema）
- **测试**：Vitest（CLI 输出解析夹具测试与本地持久化测试）
- **CLI 集成**：官方 `google-colab-cli`（支持 `real` 真实调用与 `mock` 离线开发模式切换）

## 前置依赖

- **Node.js**：推荐 `>= 20 LTS`
- **pnpm**：包管理器
- **Google Colab CLI**：官方 [`google-colab-cli`](https://github.com/googlecolab/google-colab-cli)
  ```bash
  # 推荐使用 uv 安装
  uv tool install google-colab-cli

  # 或使用 pip 安装
  pip install google-colab-cli
  ```

## 工作区结构

```text
colab-dashboard/
├── AGENTS.md                       # Codex / Agent 开发规范主入口
├── README.md                       # 项目说明
├── .env.example                    # 环境变量配置示例
├── .gitignore
├── .gitattributes
├── .codex/                         # 项目级 Codex 配置与说明
│   ├── config.toml
│   └── README.md
├── .agents/
│   └── skills/                     # 仓库本地 Agent Skills 目录
├── docs/
│   ├── requirements.md             # 五大核心功能需求规格
│   └── architecture/
│       ├── agent-invariants.md     # 工程与安全不变量
│       ├── colab-cli-adapter.md    # Colab CLI 命令映射与适配器设计
│       └── system-overview.md      # Next.js 系统结构与 API 契约
└── plans/
    ├── README.md                   # 实施计划路线图
    ├── 001-bootstrap-nextjs-and-cli-adapter.md
    └── 002-instances-and-presets-mvp.md
```

## 快速导航

- 开发约束与不变量：[AGENTS.md](AGENTS.md) · [agent-invariants.md](docs/architecture/agent-invariants.md)
- 产品需求说明：[requirements.md](docs/requirements.md)
- 系统架构与 API 设计：[system-overview.md](docs/architecture/system-overview.md)
- CLI 适配层设计：[colab-cli-adapter.md](docs/architecture/colab-cli-adapter.md)
- 实施计划：[plans/README.md](plans/README.md)
