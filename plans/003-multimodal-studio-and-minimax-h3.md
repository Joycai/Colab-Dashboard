# Plan 003：多模态创作工作台（Studio）与 MiniMax-H3 视频工作台

## 状态

`done`

## 目标

1. 构建可扩展的多模态创作工作台底座（`/studio`），在路由、任务存储、模型注册表与画廊层面统一兼容 `video` 与 `image` 模态，一期完整上线视频生成工作台，并为后续图片模型（如 FLUX / Qwen-Image / SDXL）保留清晰插件接入位。
2. 将经过 A100 实测验证的 **ComfyUI + MiniMax-H3（Ref2VA / FL2VA / T2VA）** 全链路封装进本机 Console：支持一键准备远端环境、交互式 Google Drive 挂载或免挂载 NVMe 快速模式、本地回环 SSH 端口转发隧道、本地参考图裁切工具、SDPA 默认稳定模式与 Scoped SageAttention 自动回退，以及本地持久化视频画廊（支持 HTTP Range 拖动播放）。

## 核心交付物

- **共享契约与插件注册表**：
  - `src/lib/schemas/studio.ts`：通用资产/任务/运行时 Zod 契约与 MiniMax-H3 生成参数校验（对齐 32 倍数分辨率与 `17k + 5` 帧网格）。
  - `src/lib/studio/registry.ts`：多模态工作台注册表（`video` 就绪、`image` 预留扩展位）。
  - `src/lib/studio/models/minimax-h3.ts`：经过 A100 实测验证的 ComfyUI V3 节点工作流构建器（`MiniMaxH3ReferenceToVideo`、`MiniMaxH3ImageToVideo`、`MiniMaxH3SigmaShift`、`LTXVSeparateAVLatent`、`SaveVideo`）。
- **服务端 Studio 底座（`src/server/studio/`）**：
  - `asset-store.ts`：`.local-data/studio/` 原子化读写、PNG/JPEG/WebP 魔数校验与目录穿越防护。
  - `tunnel-manager.ts`：基于 `colab ssh --proxy-mode` 的 `127.0.0.1` 回环 SSH 隧道管理与代理命令单引号防注入。
  - `drive-mount-manager.ts`：受管交互式 `colab drivemount` 授权进程管理器。
  - `runtime-orchestrator.ts`：远端一键初始化 ComfyUI + 量化权重同步，并与 `DELETE /api/instances/[name]` 销毁联动清理资源。
  - `comfy-client.ts` / `job-runner.ts` / `mock-engine.ts`：通用任务调度、SageAttention 失败自动切换 PyTorch SDPA 重试、以及 Mock 全链路仿真。
- **API 路由与前端 UI**：
  - `/api/studio/**` 全套 Node.js Route Handlers（含支持 `Range: bytes=...` 206 流式播放的 `/api/studio/assets/[id]`）。
  - `/studio` 页面与「创作工坊」侧边栏/顶栏导航入口。
- **验证测试**：
  - `tests/unit/studio/minimax-h3-workflow.test.ts`、`tests/unit/studio/asset-store.test.ts`、`tests/api/studio-routes.test.ts`。
