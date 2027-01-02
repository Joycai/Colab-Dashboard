# 工程与安全不变量（Agent Invariants）

本文件是 `colab-dashboard` 的权威工程约束基线，与 [AGENTS.md](../../AGENTS.md) 互为补充。任何代码或配置改动都必须满足以下不变量。

---

## 1. 子进程执行安全

1. **禁止 Shell 插值**：所有对本地 `colab` CLI 的调用必须使用 Node.js `child_process.execFile` 或 `spawn`，传入显式参数数组（`argv: string[]`），且强制设置 `shell: false`。严禁使用 `exec(...)` 或拼接反引号/管道命令。
2. **输入白名单校验**：
   - `sessionName` 必须匹配严格正则：`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$`。
   - 加速器类型与型号（`--gpu`、`--tpu`）必须来自 `src/lib/schemas/` 中定义的受控枚举，不得透传任意字符串参数。
   - 自定义 `COLAB_CLI_PATH` 或界面配置的 CLI 路径必须是规范化绝对路径，指向常规可执行文件，不得包含换行或额外参数。
3. **超时与缓冲区上限**：所有非长驻 CLI 子进程必须设置执行超时（默认读取 `COLAB_CLI_TIMEOUT_MS=30000`）与有限的输出缓冲区上限，超时后中止子进程并返回结构化 `TIMEOUT` 错误。

## 2. 认证与敏感信息保护

1. **禁止本地重存 Google/Colab 凭据**：Google / Colab 的 OAuth Token、Refresh Token、Cookie 由官方 `colab` CLI 自行托管。`colab-dashboard` 的本地存储目录（`COLAB_DASHBOARD_DATA_DIR`）不得写入任何 Google/Colab OAuth Token 或 Cookie。
   - **受控例外（Director 用户配置）**：视频导演工作台允许用户在本地 `.local-data/director/` 中显式保存自备的 MCP 服务 `env`/`headers` 以及外部 LLM API Key，必须通过 `atomic-json-store` 以文件权限 `0o600` 原子写入，并在返回浏览器前经脱敏遮蔽（`maskSecretValue`）。
2. **输出脱敏**：在将 CLI stdout、stderr 或错误堆栈记录到服务端日志或返回给浏览器客户端之前，必须经过统一的脱敏过滤器（redactor），遮蔽 `Bearer ...`、OAuth token、Cookie、Authorization header 及本地敏感凭据路径片段。
3. **禁止在 `.codex/` 或仓库中提交机密**：`.env`、`.env.local` 与 `.local-data/` 必须保持在 `.gitignore` 中，仓库内仅提交 `.env.example`。

## 3. 本机回环与 API 请求安全

1. **默认回环监听**：本地 WebUI 默认仅绑定 `127.0.0.1`（`COLAB_DASHBOARD_HOST=127.0.0.1`）。
2. **变更请求同源校验**：所有会产生副作用的 Route Handlers（`POST`、`PATCH`、`DELETE`）必须在服务端校验请求头 `Origin` / `Referer` / `Host` 是否属于本机允许的来源，阻断恶意网页通过 CSRF 操控本机 `colab` CLI（例如恶意创建 A100 实例或销毁运行中实例）。

## 4. Next.js App Router 架构边界

1. **Node.js 运行时隔离**：所有使用 `node:child_process`、`node:fs`、`node:path` 的模块必须放在 `src/server/**` 下，并且使用它们的 Route Handlers 必须显式声明 `export const runtime = 'nodejs'`。
2. **前后端共享契约**：请求参数、响应数据结构与 `InstancePreset` 模型统一在 `src/lib/schemas/` 中使用 Zod 定义，避免前端表单校验与后端入参校验分裂。
3. **不暴露内部异常堆栈**：API 失败响应返回统一的结构化错误码与脱敏后可读提示，不向前端泄露完整内部堆栈或非脱敏环境变量。

## 5. 本地持久化不变量

1. **原子写入**：更新 `presets.json` 或 `settings.json` 时，必须先写入同目录下的临时文件，再通过 `fs.rename` 原子替换目标文件，避免进程中断导致 JSON 损坏。
2. **Schema 版本字段**：持久化 JSON 顶层必须包含 `schemaVersion`（如 `1`），为后续字段演进留出迁移路径。
3. **预设文件权限**：数据目录在初始化时自动创建，只存放非敏感配置数据。

## 6. 测试与 CLI 契约不变量

1. **真机契约先验核对**：由于官方 `google-colab-cli` 输出可能随版本迭代变化，在实现或修改某个 CLI 解析器之前，必须先对照本地 `colab --help` 与真实命令输出，并将去敏后的样本保存到 `tests/fixtures/colab-cli/`。
2. **禁止静默吞掉解析错误**：如果 CLI 返回码为 `0` 但输出格式无法按预期解析，解析器不得默默返回空数组或 `0` 积分掩盖问题，而应返回带有 `parseStatus: 'degraded'` 与脱敏 `rawSummary` 的明确结构，供界面与用户排查。
3. **双模式可测试性**：所有依赖 CLI 的服务端逻辑通过 `ColabCliAdapter` 接口抽象，同时支持 `real` 与 `mock` 模式，确保无网络/无配额环境下仍可完整跑通单元测试与 UI 联调。

## 7. 出站 URL / SSRF 防护与临时 SSH 隧道策略

1. **回环与出站请求校验**：访问本地 ComfyUI 或 `llama-server` 隧道端点必须经 `assertLoopbackHttpUrl`（`src/server/http/url-guard.ts`）校验为 `http://127.0.0.1:<port>` 且无内嵌凭据；访问外部媒体或 LLM/MCP 地址必须经 `assertSafeOutboundUrl` / `fetchWithSafeRedirects` 阻止私网、元数据、链路本地及过渡 IPv6 地址，并在跨源重定向时剥离 `Authorization`/`Cookie`。
2. **Colab 临时 VM SSH 主机密钥策略**：`src/server/runtime/ssh-tunnel.ts` 中 `StrictHostKeyChecking=no` 与 `UserKnownHostsFile=/dev/null` 仅作用于通过已认证 `colab ssh --proxy-mode` 管道连接的临时 `root@colab` 会话（Colab 每次分配新 VM 都会重建主机密钥）。
