export const COMFY_DIR = '/content/ComfyUI';
export const DEFAULT_COMFY_PORT = 8188;
export const COMFY_LOG_FILE = '/content/comfyui.log';
export const CLOUDFLARED_LOG_FILE = '/content/cloudflared.log';
export const CLOUDFLARED_DOWNLOAD_CMD =
  'command -v cloudflared >/dev/null || (curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared)';

/**
 * Shared Python helper prelude for ComfyUI Colab deployment scripts.
 * Uses subprocess argument arrays and shlex.join for safe bash launcher generation.
 */
export function buildComfyPythonPrelude(): string {
  return `def run(cmd, check=True, env=None):
    print(f"$ {' '.join(cmd)}", flush=True)
    return subprocess.run(cmd, check=check, env=env)


def stop_existing_process(pgrep_args, label):
    check = subprocess.run(["pgrep"] + pgrep_args, capture_output=True, text=True)
    if check.returncode != 0:
        return
    print(f"[STOP] 检测到旧的 {label} 进程，正在发送 SIGTERM...", flush=True)
    subprocess.run(["pkill", "-TERM"] + pgrep_args, check=False)
    for _ in range(10):
        time.sleep(0.5)
        if subprocess.run(["pgrep"] + pgrep_args, capture_output=True).returncode != 0:
            return
    print(f"[STOP] 强制结束旧的 {label} 进程 (SIGKILL)...", flush=True)
    subprocess.run(["pkill", "-KILL"] + pgrep_args, check=False)
    time.sleep(1)


def check_gpu():
    print("==> 1/5 检查 GPU 与磁盘环境", flush=True)
    run(["nvidia-smi"], check=False)
    try:
        import torch  # type: ignore

        if not torch.cuda.is_available():
            raise RuntimeError(
                "未检测到可用的 NVIDIA GPU！请确认 Colab 运行时已分配 GPU（例如 A100/L4/G4）。"
            )
        name = torch.cuda.get_device_name(0)
        vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
        print(f"[OK] GPU: {name} | VRAM: {vram_gb:.1f} GB", flush=True)
    except ImportError:
        print("[WARN] 尚未安装 PyTorch，将在 ComfyUI 依赖安装阶段补齐。", flush=True)
    total, used, free = shutil.disk_usage("/content")
    print(f"[OK] /content 可用磁盘: {free / (1024 ** 3):.1f} GB (总计 {total / (1024 ** 3):.1f} GB)", flush=True)


def ensure_drive_mounted():
    print("==> 2/5 检查 Google Drive 持久化缓存", flush=True)
    if not Path("/content/drive/MyDrive").exists():
        raise RuntimeError(
            "未检测到 /content/drive/MyDrive！请先在控制台挂载 Google Drive，或执行: colab drivemount -s <会话名> /content/drive"
        )
    Path(DRIVE_MODEL_DIR).mkdir(parents=True, exist_ok=True)
    print(f"[DRIVE_MOUNTED_OK] 缓存目录: {DRIVE_MODEL_DIR}", flush=True)`;
}

/**
 * Shared Python helper for launching ComfyUI safely:
 * - Stops both existing ComfyUI and llama-server (prevents VRAM OOM when switching from LLM)
 * - Uses shlex.join for safe bash exec quoting
 * - Optionally sets TORCHINDUCTOR_CACHE_DIR and launches cloudflared
 */
export function buildComfyLaunchPythonBlock(options: {
  starterFilename: string;
  includeTorchCompile?: boolean;
  accessHint?: string;
}): string {
  const compileLine = options.includeTorchCompile
    ? '    compile_env = "export TORCHINDUCTOR_CACHE_DIR=/content/cache/torch_compile\\n" if ENABLE_TORCH_COMPILE else ""\n'
    : '    compile_env = ""\n';
  const accessHint =
    options.accessHint ??
    `[ACCESS] 请在本地终端通过 SSH 隧道转发 http://127.0.0.1:${DEFAULT_COMFY_PORT} 访问 ComfyUI`;

  return `def launch_comfyui():
    print("==> 5/5 启动 ComfyUI 服务", flush=True)
    # 重要：此处绝不附加全局 SageAttention CLI 标志；所有加速均在工作流节点层按需启用
    stop_existing_process(["-f", "ComfyUI/main.py"], "ComfyUI")
    stop_existing_process(["-x", "llama-server"], "llama-server")

    cmd_str = shlex.join([sys.executable, f"{COMFY_DIR}/main.py"] + LAUNCH_FLAGS)
${compileLine}    script_text = f"""#!/usr/bin/env bash
set -euo pipefail
{compile_env}cd {shlex.quote(COMFY_DIR)}
exec {cmd_str}
"""
    starter_path = Path("/content/${options.starterFilename}")
    starter_path.write_text(script_text, encoding="utf-8")
    starter_path.chmod(0o755)

    with open("${COMFY_LOG_FILE}", "w", encoding="utf-8") as log_file:
        subprocess.Popen(
            [str(starter_path)],
            stdout=log_file,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    time.sleep(3)
    print("[READY] ComfyUI 已在后台启动，日志路径: ${COMFY_LOG_FILE}", flush=True)

    if EXPOSURE_MODE == "cloudflared":
        run(
            [
                "bash",
                "-c",
                ${JSON.stringify(CLOUDFLARED_DOWNLOAD_CMD)},
            ],
            check=False,
        )
        with open("${CLOUDFLARED_LOG_FILE}", "w", encoding="utf-8") as cf_log:
            subprocess.Popen(
                ["cloudflared", "tunnel", "--url", "http://127.0.0.1:${DEFAULT_COMFY_PORT}"],
                stdout=cf_log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        time.sleep(4)
        print("[TUNNEL] Cloudflared 隧道已启动，请查看 ${CLOUDFLARED_LOG_FILE} 获取公网地址", flush=True)
    else:
        print(${JSON.stringify(accessHint)}, flush=True)`;
}

function toNotebookSourceLines(text: string): string[] {
  const lines = text.split('\n');
  return lines.map((line, index) =>
    index < lines.length - 1 ? `${line}\n` : line,
  );
}

/**
 * Generates a 4-cell nbformat 4.5 Colab Notebook whose Cell 3 embeds the exact
 * generated Python script so script and notebook never drift apart.
 */
export function buildComfyNotebookFromScript(options: {
  gpuModel: string;
  vramLabel: string;
  title: string;
  scriptFilename: string;
  scriptSource: string;
  exposureMode: 'ssh-tunnel' | 'cloudflared';
}): string {
  const cell1 = `#@title 1. 挂载 Google Drive 与 GPU / 磁盘自检 (${options.gpuModel} · ${options.vramLabel})
import os, shutil
from google.colab import drive

!nvidia-smi
total, used, free = shutil.disk_usage("/content")
print(f"/content disk free: {free // (1024**3)} GB")
if not os.path.exists("/content/drive/MyDrive"):
    drive.mount("/content/drive")`;

  const cell2 = `#@title 2. 检查 ${options.title} 部署脚本写入目标
from pathlib import Path
print("准备写入部署脚本:", "/content/${options.scriptFilename}")`;

  const cell3 = `#@title 3. 写入并执行 ${options.title} 部署脚本（单一真源，与 Python 脚本一致）
from pathlib import Path
script = ${JSON.stringify(options.scriptSource)}
script_path = Path("/content/${options.scriptFilename}")
script_path.write_text(script, encoding="utf-8")
print("已生成", script_path)
!python3 /content/${options.scriptFilename}`;

  const accessLines =
    options.exposureMode === 'cloudflared'
      ? '!grep -oE "https://[a-zA-Z0-9.-]+\\.trycloudflare\\.com" /content/cloudflared.log | tail -n 1'
      : `print("本地执行 SSH 转发: ssh -N -L ${DEFAULT_COMFY_PORT}:127.0.0.1:${DEFAULT_COMFY_PORT} -o \\"ProxyCommand=colab ssh --proxy-mode -s <会话名>\\" root@colab")`;

  const cell4 = `#@title 4. 查看 ComfyUI 启动日志与访问方式
!tail -n 20 ${COMFY_LOG_FILE}
${accessLines}`;

  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      colab: {
        provenance: [],
        gpuType: options.gpuModel,
      },
      kernelspec: {
        display_name: 'Python 3',
        name: 'python3',
      },
      language_info: {
        name: 'python',
      },
    },
    cells: [cell1, cell2, cell3, cell4].map((source) => ({
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: toNotebookSourceLines(source),
    })),
  };

  return `${JSON.stringify(notebook, null, 2)}\n`;
}
