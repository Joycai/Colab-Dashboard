# 系统架构概览（System Overview）

本文档定义 `colab-dashboard` 的 Next.js App Router 全栈目录蓝图、前后端 API 契约、本地预设存储模型及 UI 信息架构。

---

## 1. 计划中的项目目录结构

在 **Plan 001** 完成 Next.js 脚手架搭建后，仓库源码结构按如下约定组织：

```text
colab-dashboard/
├── src/
│   ├── app/
│   │   ├── layout.tsx                  # 根布局、全局 ConsoleShell 与导航框架
│   │   ├── page.tsx                    # 首页总览（Dashboard）
│   │   ├── instances/page.tsx          # 实例管理页面（/instances）
│   │   ├── studio/page.tsx             # 多模态创作工坊页面（/studio）
│   │   ├── director/page.tsx           # 视频导演工作台页面（/director）
│   │   ├── llm/page.tsx                # LLM API 网关控制台（/llm）
│   │   ├── presets/page.tsx            # 模板配置页面（/presets）
│   │   ├── error.tsx / global-error.tsx# 路由级与全局错误边界
│   │   └── api/
│   │       ├── health/route.ts         # GET：健康检查（桌面端回传 X-Colab-Instance-Token）
│   │       ├── system/open-url/route.ts# POST：受控打开外部 http/https 链接
│   │       ├── director/               # 视频项目扫描、资产暂存、Blender GLB、MCP 与 Flow 续拍
│   │       ├── cli/
│   │       │   ├── status/route.ts     # GET：探测本地 Colab CLI 状态
│   │       │   └── config/route.ts     # PATCH：保存/清除自定义 CLI 路径
│   │       ├── auth/
│   │       │   ├── status/route.ts     # GET：获取认证状态
│   │       │   ├── login/route.ts      # POST：触发登录引导/流程
│   │       │   ├── logout/route.ts     # POST：退出登录（需确认参数）
│   │       │   └── gcp/route.ts        # POST：触发会话级 GCP 认证
│   │       ├── usage/route.ts          # GET：查询算力积分余额与消耗速率
│   │       ├── billing/route.ts        # POST：打开或返回订阅充值入口
│   │       ├── instances/
│   │       │   ├── route.ts            # GET：活跃实例列表；POST：按预设创建实例
│   │       │   └── [name]/route.ts     # GET：单实例详情；DELETE：销毁实例（联动释放 Studio 资源）
│   │       ├── studio/
│   │       │   ├── catalog/route.ts    # GET：多模态工作台与模型插件目录
│   │       │   ├── runtime/            # GET/POST：运行时准备、Drive 挂载、SSH 隧道管理
│   │       │   ├── uploads/route.ts    # POST：上传输入参考图素材
│   │       │   ├── jobs/               # GET/POST/DELETE：任务列表、提交与取消清理
│   │       │   └── assets/[id]/route.ts# GET：本地资产流式读取（支持 HTTP Range 206）
│   │       ├── llm/
│   │       │   ├── runtime/route.ts    # GET：查询 LLM 部署进度、Drive 状态、隧道与服务就绪态
│   │       │   ├── runtime/prepare/route.ts # POST：一键部署 llama-server 与拉取 GGUF 权重
│   │       │   ├── tunnel/route.ts     # POST：连接或断开本机 127.0.0.1 OpenAI API 隧道
│   │       │   └── chat/route.ts       # POST：转发 OpenAI /v1/chat/completions 冒烟测试
│   │       └── presets/
│   │           ├── route.ts            # GET：预设列表；POST：新建预设
│   │           └── [id]/route.ts       # PATCH：更新预设；DELETE：删除预设
│   ├── components/
│   │   ├── console-provider.tsx        # 跨路由共享状态聚合入口（re-export 细粒度 Hook 与类型）
│   │   ├── console/                    # 3-Context 拆分（Data / Ui / Actions）与类型定义
│   │   ├── layout/                     # 左侧导航栏（Sidebar）、顶部状态栏（Topbar）、ConsoleShell
│   │   ├── cli/                        # CLI 诊断与路径配置弹窗
│   │   ├── auth/                       # 全局 OAuth 登录与登出确认弹窗
│   │   ├── dashboard/                  # 首页 4 列 KPI 与双栏速览工作区
│   │   ├── instances/                  # 运行实例列表、筛选与会话 GCP 授权工具
│   │   ├── studio/                     # 创作工坊 UI（模态切换、运行时条、裁切器、本地画廊与 forms/{minimax-h3,minimax-h3-image,character-studio}/ 表单）
│   │   ├── director/                   # 视频导演工作台（workspace/、previs/ 3D 预演台、generation/、mcp/ 与 flow-relay/ 续拍面板）
│   │   ├── llm/                        # HF GGUF LLM 网关（use-llm-gateway-runtime、smoke-test-params 与运行时/配置/端点/冒烟测试卡片）
│   │   └── presets/                    # 预配置硬件与部署模板（guide/ 共享部署指引组件与 editor/ 编辑器子模块）
│   ├── server/
│   │   ├── runtime/                    # 跨领域共享底座（loopback、ssh-tunnel、drive-mount-manager、deployment coordinator）
│   │   ├── http/                       # SSRF / 回环守卫 url-guard、Range 206 流式输出 file-stream、统一 response
│   │   ├── fs/                         # 跨 HMR 串行化原子 JSON/文件写入 atomic-json-store
│   │   ├── process/                    # 子进程退出清理注册表
│   │   ├── system/                     # 宿主系统工具（如本地目录选择器）
│   │   ├── director/                   # 项目注册/扫描、资产暂存、Blender GLB 转换、MCP 与 Flow 续拍
│   │   ├── colab/
│   │   │   ├── adapter.ts              # ColabCliAdapter 工厂（real / mock）
│   │   │   ├── constants.ts            # CLI 安装命令与计费 URL 常量
│   │   │   ├── instance-service.ts     # 预设硬件覆盖与实例创建编排
│   │   │   ├── real-adapter.ts         # 调用真实 colab 二进制
│   │   │   ├── mock-adapter.ts         # 离线开发与测试用模拟适配器
│   │   │   ├── locator.ts              # CLI 二进制发现与健康检查
│   │   │   ├── parsers.ts              # sessions / status / usage / version 输出解析
│   │   │   └── redactor.ts             # stdout/stderr 敏感信息脱敏
│   │   ├── presets/
│   │   │   ├── store.ts                # 原子化读写本地 presets.json（含内置模板增量播种）
│   │   │   └── defaults.ts             # 默认内置硬件与部署预设定义
│   │   ├── studio/
│   │   │   ├── asset-store.ts          # .local-data/studio/ 原子化任务/资产存储与防穿越校验
│   │   │   ├── media-sniff.ts          # 媒体文件魔数格式探测
│   │   │   ├── tunnel-manager.ts       # 127.0.0.1 回环 SSH ComfyUI 隧道管理
│   │   │   ├── runtime-orchestrator.ts # 实例初始化部署、ComfyUI 健康与权重探测
│   │   │   ├── comfy-client.ts         # 仅限回环的 ComfyUI HTTP 客户端
│   │   │   ├── job-runner.ts           # 统一多模态任务执行器（含 SDPA 自动回退）
│   │   │   └── mock-engine.ts          # 离线 Mock 生成仿真引擎
│   │   ├── llm/
│   │   │   ├── tunnel-manager.ts       # 127.0.0.1 回环 SSH OpenAI API 隧道与 /health /v1/models 探测
│   │   │   └── runtime-orchestrator.ts # llama.cpp 一键部署编排与 /v1/chat/completions 冒烟测试
│   │   └── config/
│   │       ├── env.ts                  # 环境变量校验与默认值
│   │       ├── settings-store.ts       # 读写本地非敏感 settings.json（如 customCliPath）
│   │       └── origin-guard.ts         # 变更路由同源安全校验
│   └── lib/
│       ├── deployments/
│       │   ├── shared/                 # ComfyUI Python prelude/launcher/notebook 与 CLI 步骤共享模块
│       │   ├── minimax-h3.ts           # MiniMax-H3 多显卡档位、Drive 缓存与脚本/Notebook 生成
│       │   ├── minimax-h3-image.ts     # MiniMax-H3-Image 多显卡生图部署模板
│       │   ├── qwen-image-edit-2511.ts # Qwen-Image-Edit-2511 换人换装部署模板
│       │   └── hf-gguf-llm.ts          # Hugging Face GGUF LLM 多显卡量化、llama-server 脚本与 OpenAI 示例
│       ├── studio/
│       │   ├── registry.ts             # 多模态工作台与模型插件注册表（video / image / character）
│       │   └── models/                 # workflow-builder 与各模型 ComfyUI 工作流构建器
│       └── schemas/
│           ├── common.ts               # 通用加速器/会话校验 schema
│           ├── cli.ts                  # CLI 状态与配置 schema
│           ├── auth.ts                 # 认证状态与操作 schema
│           ├── usage.ts                # 算力积分 schema
│           ├── deployment.ts           # 多部署模板扩展配置 schema
│           ├── director.ts             # 视频导演工作台、MCP 与 Flow 契约 schema
│           ├── llm.ts                  # LLM API 部署、隧道与对话测试 schema
│           ├── studio.ts               # 创作工坊资产、任务、运行时与多模态目录 schema
│           ├── instance.ts             # 实例与创建/销毁/显卡覆盖请求 schema
│           └── preset.ts               # 预配置模板 schema
├── src-tauri/                          # Tauri v2 桌面端壳（navigation/env_path/health/sidecar）
├── scripts/                            # 桌面端 sidecar 打包与构建脚本
└── tests/
    ├── fixtures/colab-cli/             # 真实 CLI 输出样本（脱敏）
    ├── unit/colab/                     # 解析器、路径探测、脱敏器单元测试
    ├── unit/presets/                   # 预设存储与原子写入测试
    └── api/                            # Route Handler 校验与安全测试
```

---

## 2. API 路由契约概览

所有 `/api/**` Route Handlers 必须声明 `export const runtime = 'nodejs'`，返回统一 JSON 响应包络：

- 成功：`{ ok: true, data: ... }`
- 失败：`{ ok: false, error: { code: string, message: string, details?: string } }`（`details` 必须先脱敏）

| 路由 | 方法 | 功能模块 | 说明 |
|---|---|---|---|
| `/api/cli/status` | `GET` | F2 | 探测本地 `colab` 路径、版本、子命令支持与运行模式 |
| `/api/cli/config` | `PATCH` | F2 | 设置或清空自定义 `colab` 路径并立即重测 |
| `/api/auth/status` | `GET` | F1 | 返回当前 Colab 认证状态与提示 |
| `/api/auth/login` | `POST` | F1 | 发起认证流程或返回可执行的本地授权指引 |
| `/api/auth/logout` | `POST` | F1 | 校验确认标识后执行 `colab logout` |
| `/api/auth/gcp` | `POST` | F1 | 针对指定 `sessionName` 执行 `colab auth` |
| `/api/usage` | `GET` | F3 | 返回剩余算力积分、消耗速率及降级原文摘要 |
| `/api/billing` | `POST` | F3 | 触发 `colab pay` 或返回 Colab 账单页面 URL |
| `/api/instances` | `GET` | F4 | 获取当前运行中实例列表（合并 `sessions`、`status` 与后台创建任务状态） |
| `/api/instances` | `POST` | F5 | 根据传入 `presetId`（支持覆盖 GPU 型号与 High-RAM）或受控配置参数创建实例；传 `async: true` 时返回 `202` 与 `provisioning` 占位实例并转后台执行 |
| `/api/instances/adopt` | `POST` | F4 / F5 | 将 Colab 网页端已创建但尚未在本地命名的活跃实例（`endpoint`）登记为本地命名会话（不保存 OAuth Token），并调用 `colab status -s <name>` 同步运行时状态 |
| `/api/instances/[name]` | `GET` | F4 | 获取单个运行中实例的最新硬件详情（含创建中/失败任务状态） |
| `/api/instances/[name]/cancel` | `POST` | F5 | 取消创建中的后台任务并终止未完成的 `colab new` 子进程，或移除已失败记录 |
| `/api/instances/[name]` | `DELETE` | F5 | 校验确认标识后销毁指定运行中实例 |
| `/api/presets` | `GET` | F5 | 获取全部预配置实例模板（首次访问自动播种默认预设） |
| `/api/presets` | `POST` | F5 | 新增预配置实例模板 |
| `/api/presets/[id]` | `PATCH` | F5 | 编辑预配置实例模板 |
| `/api/presets/[id]` | `DELETE` | F5 | 删除预配置实例模板 |
| `/api/studio/catalog` | `GET` | Studio | 返回多模态工作台（`video` / `image`）与已注册模型插件目录 |
| `/api/studio/runtime` | `GET` | Studio | 查询目标实例的部署进度、Drive 状态、SSH 隧道与 ComfyUI 模型就绪状态 |
| `/api/health` | `GET` | System | 服务端健康检查（桌面端回传 `X-Colab-Instance-Token`） |
| `/api/system/open-url` | `POST` | System | 受控打开外部 `http`/`https` 链接 |
| `/api/director/**` | `GET` / `POST` / `PUT` / `PATCH` / `DELETE` | Director | 视频项目扫描/状态同步、文件读取、资产暂存、Blender `.blend` → GLB 转换、MCP 配置/测试/调用与 Flow 续拍接力 |
| `/api/studio/runtime/prepare` | `POST` / `DELETE` | Studio | 触发或中止目标实例一键部署 ComfyUI + MiniMax-H3 |
| `/api/studio/runtime/drive-mount` | `POST` | Studio | 发起/确认/取消受管交互式 `colab drivemount` |
| `/api/studio/runtime/tunnel` | `POST` / `DELETE` | Studio | 建立或关闭到实例 8188 端口的 `127.0.0.1` SSH 隧道（Real 模式先预检 `~/.ssh/id_ed25519.pub` 或 `id_ecdsa.pub`） |
| `/api/studio/uploads` | `POST` | Studio | 上传参考图素材至 `.local-data/studio/inputs/` |
| `/api/studio/jobs` | `GET` / `POST` | Studio | 查询生成任务历史与本地画廊；提交新视频生成任务 |
| `/api/studio/jobs/[id]` | `GET` / `DELETE` | Studio | 查询单任务状态；取消任务或清理本地记录与产物 |
| `/api/studio/assets/[id]` | `GET` | Studio | 流式读取本地输入/输出媒体文件（支持 HTTP `Range` 206） |
| `/api/llm/runtime` | `GET` | LLM API | 查询目标实例的 LLM 部署进度、Drive 状态、隧道与 `/v1/models` 状态 |
| `/api/llm/runtime/prepare` | `POST` / `DELETE` | LLM API | 异步触发（返回 `202`）或中止目标实例一键安装 `llama-server`、缓存 GGUF 并启动 OpenAI API |
| `/api/llm/tunnel` | `POST` | LLM API | 连接或断开本机 `127.0.0.1` OpenAI API SSH 隧道 |
| `/api/llm/chat` | `POST` | LLM API | 转发 OpenAI `/v1/chat/completions` 冒烟对话测试 |

---

## 3. 本地数据持久化模型

本地数据存储在 `COLAB_DASHBOARD_DATA_DIR`（默认 `.local-data`，已被 `.gitignore` 忽略），仅保存以下两类非敏感 JSON 文件：

### `presets.json`

```json
{
  "schemaVersion": 1,
  "dismissedBuiltins": [],
  "presets": [
    {
      "id": "preset-minimax-h3-deploy",
      "name": "MiniMax-H3 音视频生成部署",
      "description": "ComfyUI + Comfy-Org/MiniMax-H3 官方权重，支持多显卡自适应量化与 Google Drive 缓存",
      "sessionNamePrefix": "minimax-h3",
      "acceleratorType": "gpu",
      "acceleratorModel": "G4",
      "highMem": true,
      "isDefault": true,
      "deployment": {
        "templateId": "minimax-h3",
        "workflow": "fl2va",
        "driveModelDir": "/content/drive/MyDrive/colab-models/minimax-h3",
        "driveCacheMode": "drive-symlink",
        "turboMode": "turbo-8step",
        "attentionMode": "scoped-sage",
        "enableAdaptiveCache": true,
        "enableClipCache": true,
        "enableTorchCompile": false,
        "enableHfTransfer": true,
        "exposureMode": "ssh-tunnel"
      },
      "createdAt": "2026-12-07T00:00:00.000Z",
      "updatedAt": "2026-12-07T00:00:00.000Z"
    }
  ]
}
```

### `settings.json`

```json
{
  "schemaVersion": 1,
  "customCliPath": null
}
```

---

## 4. UI 信息架构

控制台采用 **左侧精简导航栏（Sidebar）+ 顶部状态条（Topbar）+ 六模块独立路由** 的多页应用架构，各路由共享拆分后的 3-Context `ConsoleProvider`（`ConsoleDataContext` / `ConsoleUiContext` / `ConsoleActionsContext`，并保留 `useConsole()` 聚合 Hook 与热点组件精细订阅）及原生 `<dialog>` 模态框：

1. **全局导航与环境区（Sidebar + Topbar）**：
   - 左侧导航切换 **总览（`/`）**、**实例管理（`/instances`）**、**模板配置（`/presets`）**、**创作工坊（`/studio`）**、**导演工作台（`/director`）** 与 **LLM API（`/llm`）**，并在窄屏下自动折叠为顶部水平导航标签；
   - 侧栏底部常驻本地 `colab` CLI 状态（点击打开 CLI 诊断与路径配置弹窗）与当前 Google Colab 账号状态（支持随时触发 OAuth 登录或二次确认登出）；
   - 顶部栏展示当前页面标题、Mock 模式醒目标识及全局「全部刷新」控制。
2. **总览首页（`/`）**：
   - **四列核心 KPI**：剩余算力积分（含订阅/充值入口）、当前消耗速率（含预计可用时长估算）、运行中实例数量与硬件摘要、认证与环境健康状态；
   - **双栏速览区**：左侧展示实时活跃实例（含快捷新建与二次确认销毁），右侧展示置顶配置模板并支持一键启动。
3. **实例管理（`/instances`）**：
   - 硬件类型筛选、实时运行中实例表格视图（展示会话名、状态、加速器、高内存标记、最近执行），提供实例详情弹窗（含浏览器直连 URL）、基于模板或自定义规格创建实例弹窗及销毁二次确认弹窗；
   - **会话级 GCP 服务授权** 工具卡片（校验登录与会话后生成安全的本地 `colab auth` 命令指引）。
4. **模板配置（`/presets`）**：
   - 按硬件类型与部署模板筛选的预配置模板卡片网格（对接本地 `presets.json` 原子持久化存储），支持新建、编辑、复制、二次确认删除及基于模板一键创建实例；
   - 针对绑定部署配置的模板提供按需懒加载（`next/dynamic(..., { ssr: false })`）的「部署与加速工作台」模态框 `DeploymentGuideModal`，复用 `presets/guide/` 共享骨架与区块，支持多显卡档位匹配、Google Drive 持久化缓存策略、专属加速参数配置及导出本地 `.py` / `.ipynb` 与执行命令。
5. **创作工坊（`/studio`）**：
   - 提供 `video`（MiniMax-H3）、`image`（MiniMax-H3-Image）与 `character`（Qwen-Image-Edit-2511 / MiniMax-H3-Image 双引擎换人换装）三大模态表单（共用 `forms/media-slot-card.tsx`、`forms/advanced-params-disclosure.tsx` 与 `forms/use-studio-media.ts`）、受管隧道运行时条与支持 HTTP Range 206 流式预览的本地画廊。
6. **导演工作台（`/director`）与 LLM API 网关（`/llm`）**：
   - `/director` 由 `workspace/` 状态/布局子模块、`previs/` 隔离 Three.js 生命周期的 3D 预演台、`generation/` H3/MCP 生成台、`flow-relay/` 续拍接力面板与 `mcp/` 服务配置弹窗组成；
   - `/llm` 由 `use-llm-gateway-runtime.ts`、`smoke-test-params.ts` 与运行时条、模型配置、OpenAI 端点及对话冒烟测试卡片组成。
