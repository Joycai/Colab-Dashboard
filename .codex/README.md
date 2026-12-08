# `.codex` 目录说明

本目录用于存放 `colab-dashboard` 的 Codex 项目级配置与工作区约定。

## 工作区标准目录结构

- [AGENTS.md](../AGENTS.md)：Codex 与其他编码 Agent 的主入口规范，定义项目目标、核心不变量、常用命令与子系统指引。
- `.codex/`：项目级 Codex 配置目录（如 [config.toml](config.toml)；后续按需扩展 `hooks.json`、`agents/` 等）。个人本地临时配置应放在 `.codex/local/`（已被 `.gitignore` 忽略）。
- `.agents/skills/`：仓库本地可复用的 Agent Skills 目录。
- [docs/](../docs/requirements.md)：产品需求文档与子系统架构设计说明。
- [plans/](../plans/README.md)：按编号维护的实施计划（`001-...`、`002-...`）。

## 使用约定

1. 开始任何功能改动前，先阅读 [AGENTS.md](../AGENTS.md) 与对应的架构文档。
2. 所有与项目无关的个人偏好、本地绝对路径或凭据严禁提交至 `.codex/config.toml`。
3. 计划拆解与里程碑推进记录在 `plans/` 下，并在架构行为变更时同步更新 `docs/architecture/`。
