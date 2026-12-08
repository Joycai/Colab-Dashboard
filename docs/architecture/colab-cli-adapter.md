# Google Colab CLI 适配层设计（Colab CLI Adapter）

本文档描述 `colab-dashboard` 服务端如何探测、调用与解析官方 Google Colab CLI（[`googlecolab/google-colab-cli`](https://github.com/googlecolab/google-colab-cli)，命令名 `colab`）。

> [!NOTE]
> **契约核验记录（Verified against `google-colab-cli` v0.8.1）**：已对照本地 `/Users/caizhengxu/miniconda3/bin/colab`（`Version: 0.8.1`）实测并核对命令帮助、非交互探测与输出格式，脱敏测试夹具保存在 `tests/fixtures/colab-cli/`。

---

## 1. 本地二进制探测流程

服务端 `src/server/colab/locator.ts` 按以下优先级探测 `colab` 可执行文件：

1. **运行时配置覆盖**：`settings.json` 中用户保存的自定义路径（`customCliPath`），若无效直接返回明确错误而不静默回退。
2. **环境变量覆盖**：`COLAB_CLI_PATH`（若已设置，校验存在性与可执行权限）。
3. **系统 `PATH` 查找**：在标准 `PATH` 目录中查找可执行文件 `colab`。
4. **常见用户安装目录回退**：针对 macOS / Linux 下常见 `uv`、`pipx`、`pip`、Homebrew 与 Conda 安装位置补充探测（仅检查存在且可执行的文件）：
   - `~/.local/bin/colab`
   - `/opt/homebrew/bin/colab`
   - `/usr/local/bin/colab`
   - `~/miniconda3/bin/colab`、`~/anaconda3/bin/colab`、`~/miniforge3/bin/colab`、`/opt/miniconda3/bin/colab`
   - `~/.cargo/bin/colab`
   - `~/Library/Python/*/bin/colab`

当找到候选二进制后，执行健康探测：
- 运行 `colab version`（**注意**：v0.8.1 不支持 `colab --version`）与 `colab --help`（关闭 stdin，带超时控制与 `NO_COLOR=1`）；
- 解析版本号与 Rich 表格中的可用子命令集合，输出 `CliStatusResult`。

---

## 2. 命令映射与实测契约（v0.8.1）

| 功能模块 | WebUI 操作 | 目标 CLI 命令 | 实测行为与注意事项 |
|---|---|---|---|
| **F2 CLI 状态** | 检查本地 CLI 状态 | `colab version`<br>`colab --help` | `colab version` 输出 `Version: 0.8.1`；`colab --help` 输出 Rich 边框命令表（26 个公开子命令） |
| **F1 认证管理** | 探测当前是否已认证 | `colab whoami`（关闭 stdin） | 隐藏调试命令。已登录退出码 0（含 `Auth provider`、`Email`、`Expires in`）；未登录时因 stdin 关闭立即因 `EOF` 退出（exit 1）并输出 OAuth URL，不会阻塞挂起 |
| **F1 认证管理** | 登录 / 重新认证 | `colab whoami`（受管交互子进程） | v0.8.1 采用 Google 远程复制粘贴授权码流程（`sdk.cloud.google.com/applicationdefaultauthcode.html`）。`login-manager.ts` 持有单一活跃子进程（5 分钟 TTL），向前端返回 `authUrl`，接收用户提交的授权码后写入 stdin 完成令牌保存至 OS 钥匙环 |
| **F1 认证管理** | 退出登录 | `colab logout` | 清除系统钥匙环与本地代理缓存，不停止远端运行实例；需前端 + 服务端 `confirm: true` 二次确认 |
| **F1 认证管理** | 会话级 GCP 认证 | `colab auth [-s <name>]` | 隐藏命令，在远端内核执行交互式 `auth.authenticate_user()`；接口校验状态与会话后返回安全的本地终端命令指引 |
| **F3 算力积分** | 获取算力余额与消耗 | `colab usage`（关闭 stdin） | 输出固定三行：`Current balance: <N> compute units`、`Usage rate: <R>/hr`、`Active assignments: <C>`；格式不符时返回 `parseStatus: 'degraded'` 与脱敏 `rawSummary` |
| **F3 算力积分** | 打开订阅/充值入口 | `colab pay` | 尝试使用系统浏览器打开 `https://colab.research.google.com/signup` 并同步向前端返回该 URL |
| **F4 运行实例** | 列出活跃实例 | `colab sessions`（关闭 stdin） | 空态 `[colab] No active sessions found on server.`；活跃态格式 `[name] endpoint \| Hardware: X \| Shape: Standard\|High-RAM \| Variant: DEFAULT\|GPU\|TPU` |
| **F4 运行实例** | 查看实例规格详情 | `colab status [-s <name>]` | 在 `sessions` 字段基础上附加 `\| Status: IDLE \| BUSY (...)` 及可选 `Last Execution: ...` 行 |
| **F5 实例管理** | 基于预设创建实例 | `colab new [-s <name>] [--gpu T4\|L4\|G4\|A100\|H100 \| --tpu V5E1\|V6E1] [--high-mem]` | `L4`、`V5E1`、`V6E1` 为单形状加速器，CLI 会忽略 `--high-mem`；会话名与加速器枚举经严格白名单校验 |
| **F5 实例管理** | 销毁当前实例 | `colab stop [-s <name>]` | 需显式二次确认，执行后刷新实例列表与算力 |

---

## 3. 适配器接口与实现文件

- 接口与真实适配器：[real-adapter.ts](../../src/server/colab/real-adapter.ts)
- 离线模拟适配器：[mock-adapter.ts](../../src/server/colab/mock-adapter.ts)
- 适配器工厂：[adapter.ts](../../src/server/colab/adapter.ts)
- 子进程执行器：[exec.ts](../../src/server/colab/exec.ts)（`spawn(..., { shell: false, stdio: ['ignore', 'pipe', 'pipe'] })`）
- 受管 OAuth 登录管理器：[login-manager.ts](../../src/server/colab/login-manager.ts)
- 输出解析与敏感信息脱敏：[parsers.ts](../../src/server/colab/parsers.ts)、[redactor.ts](../../src/server/colab/redactor.ts)
