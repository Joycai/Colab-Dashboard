# 实施计划路线图（Plans）

本目录按编号维护 `colab-dashboard` 的分阶段实施计划。

## 状态约定

- `planned`：已明确范围与验收门禁，尚未开始实施；
- `in_progress`：正在执行中；
- `done`：代码与验收门禁全部通过并已同步更新文档。

## 计划清单

| 编号 | 计划名称 | 状态 | 核心交付物 |
|---|---|---|---|
| 001 | [搭建 Next.js 脚手架与 CLI 适配底座](001-bootstrap-nextjs-and-cli-adapter.md) | `done` | Next.js App Router + pnpm 基础工程、真实 CLI 契约核验、`ColabCliAdapter`（real/mock）、CLI 状态/认证/算力积分 API 与基础界面 |
| 002 | [运行实例监控与预配置模板生命周期 MVP](002-instances-and-presets-mvp.md) | `done` | 本地原子化预设模板存储与 CRUD、活跃实例列表与详情、基于预设创建实例（`colab new`）、二次确认销毁实例（`colab stop`） |
| 003 | [多模态创作工作台（Studio）与 MiniMax-H3 视频工作台](003-multimodal-studio-and-minimax-h3.md) | `done` | 多模态插件化工作台底座（预留图片工作台扩展口）、受管 SSH ComfyUI 隧道、交互式 Drive 挂载、MiniMax-H3 Ref2VA/FL2VA/T2VA 工作流与本地 Range 作品画廊 |
| 004 | [Hugging Face GGUF LLM 部署模板与托管 OpenAI API 网关](004-hf-gguf-llm-openai-api.md) | `done` | 多部署模板判别联合体、`hf-gguf-llm`（默认 Qwen4-35B-A3B-Uncensored-GGUF）多显卡量化与 Drive 缓存、`llama-server` 一键部署、`127.0.0.1` SSH OpenAI API 隧道与 `/llm` 网关控制台 |
| 005 | [Tauri v2 + Sidecar 桌面应用封装方案](005-tauri-v2-sidecar-desktop-app.md) | `done` | P1 服务端底座（`standalone`、`/api/health`、AppData 路径、全子进程信号清理、`locateSshBinary`）与 Phase 2 Tauri v2 + Node Sidecar 桌面应用打包（`.app` 已构建并冒烟通过） |
