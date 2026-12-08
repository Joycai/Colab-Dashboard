# Plan 004: Hugging Face GGUF LLM 部署模板与托管 OpenAI API 网关（方案 B）

## 状态
- 当前状态：`done`
- 关联方案：方案 B（通用 HF GGUF 部署模板 + Dashboard 一键托管部署 / SSH 隧道 / 在线冒烟测试）

## 核心交付物

1. **多模板 Deployment Schema 扩展（[deployment.ts](file:///Users/caizhengxu/github/colab-dashboard/src/lib/schemas/deployment.ts)）**
   - `deploymentConfigSchema` 升级为基于 `templateId` 的判别联合体：`minimax-h3` 与 `hf-gguf-llm`。
   - 新增 `hfGgufLlmDeploymentConfigSchema` 及严格白名单校验（`hfRepoId`、`customGgufFile`、`mmprojFile`、`modelAlias`、`driveModelDir`、`ctxSize`、`kvCacheType`、`moeOffloadMode`、端口与可选 Bearer Key）。
   - 新增 `src/lib/schemas/llm.ts` 定义 `/api/llm/**` 请求与响应契约。

2. **HF GGUF LLM 部署模板矩阵（[hf-gguf-llm.ts](file:///Users/caizhengxu/github/colab-dashboard/src/lib/deployments/hf-gguf-llm.ts)）**
   - 5 档 Colab GPU 显存与量化匹配（`G4/H100 -> Q8_0`、`A100 -> Q4_K_M`、`L4 -> IQ4_XS`、`T4 -> Q3_K_M + CPU 专家卸载`）。
   - 生成独立可运行的 `llama.cpp` CUDA `llama-server` 自动部署 Python 脚本（预编译 Release 优先 + 驱动 CUDA 版本匹配 + 自动 CMake 回退，Google Drive 持久化防重复下载，排除 `-LoRA.gguf` 与 `mmproj` 误选，支持分卷 GGUF 分片）。
   - 导出 4 步 CLI 指引、4-Cell `.ipynb` 与 Python OpenAI SDK / cURL / GUI 客户端配置代码。
   - 在 `defaults.ts` 自动增量播种内置预设 `preset-hf-gguf-llm-deploy`（默认示例仓库 `AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF`）。

3. **服务端托管 LLM API 网关（`src/server/llm/**` & `src/app/api/llm/**`）**
   - `tunnel-manager.ts`：基于 `colab ssh --proxy-mode` 与 `shell: false` 建立 `127.0.0.1:<localPort> -> 127.0.0.1:<remotePort>` 端口转发（优先绑定目标本地端口，被占用时自动回退空闲回环端口），探测 `/health` 与 `/v1/models`。
   - `runtime-orchestrator.ts`：支持 Mock 仿真与真实 Colab 实例后台一键部署 `llama-server`、内存态随机会话 `Bearer API Key`（不落盘）、OpenAI `/v1/chat/completions` 冒烟测试转发以及实例销毁联动清理（`cleanupSessionLlmResources`）。
   - 新增路由：`GET /api/llm/runtime`、`POST /api/llm/runtime/prepare`、`POST /api/llm/tunnel`、`POST /api/llm/chat`（所有变更类路由强制 `guardSameOrigin`）。

4. **LLM API 网关控制台（`/llm`）与模板 UI 适配**
   - 新增 [llm/page.tsx](file:///Users/caizhengxu/github/colab-dashboard/src/app/llm/page.tsx) 与 [llm-gateway-workspace.tsx](file:///Users/caizhengxu/github/colab-dashboard/src/components/llm/llm-gateway-workspace.tsx)，并在侧栏与顶栏新增 `LLM API` 导航入口。
   - 更新 `PresetsView`、`PresetEditorModal`、`DeploymentGuideModal`（新增 `LlmDeploymentGuideContent`）与 `LaunchInstanceModal` 适配多部署模板。
   - `redactor.ts` 补充 `hf_...` Token 与动态 `sk-colab-...` Key 脱敏规则。
