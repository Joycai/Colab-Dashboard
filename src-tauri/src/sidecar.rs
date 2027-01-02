#[cfg(not(debug_assertions))]
use std::collections::hash_map::RandomState;
#[cfg(not(debug_assertions))]
use std::hash::{BuildHasher, Hasher};
#[cfg(not(debug_assertions))]
use std::path::PathBuf;
use std::process::Child;
#[cfg(not(debug_assertions))]
use std::sync::Arc;
use std::sync::Mutex;
#[cfg(unix)]
use std::time::{Duration, Instant};
#[cfg(not(debug_assertions))]
use std::time::SystemTime;

use tauri::Manager;
#[cfg(not(debug_assertions))]
use tauri::WebviewWindow;

pub struct SidecarState(pub Mutex<Option<Child>>);

pub struct StartupErrorState(pub Mutex<Option<String>>);

#[tauri::command]
pub fn get_startup_error(state: tauri::State<'_, StartupErrorState>) -> Option<String> {
    state.0.lock().ok().and_then(|g| g.clone())
}

#[cfg(unix)]
extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
}

#[cfg(unix)]
const SIGTERM: i32 = 15;
#[cfg(unix)]
const SIGKILL: i32 = 9;

#[cfg(not(debug_assertions))]
pub fn generate_instance_token() -> String {
    let mut h1 = RandomState::new().build_hasher();
    let mut h2 = RandomState::new().build_hasher();
    let nanos = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    h1.write_u128(nanos);
    h1.write_u32(std::process::id());
    h2.write_u64(h1.finish());
    h2.write_u32(std::process::id().wrapping_mul(31));
    format!("{:016x}{:016x}", h1.finish(), h2.finish())
}

#[cfg(not(debug_assertions))]
pub fn resolve_sidecar_node_path() -> Result<PathBuf, String> {
    let exe_path = std::env::current_exe()
        .map_err(|err| format!("无法获取当前可执行文件路径：{err}"))?;
    let exe_dir = exe_path
        .parent()
        .ok_or_else(|| "无法解析可执行文件所在目录".to_string())?;
    let bin_name = if cfg!(windows) { "node.exe" } else { "node" };
    let candidate = exe_dir.join(bin_name);
    if !candidate.exists() {
        return Err(format!(
            "未找到内置 Node Sidecar：{}",
            candidate.display()
        ));
    }
    Ok(candidate)
}

#[cfg(not(debug_assertions))]
pub fn read_stderr_tail(stderr_tail: &Arc<Mutex<String>>) -> String {
    stderr_tail
        .lock()
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

#[cfg(not(debug_assertions))]
pub fn show_loader_error(
    app: &tauri::AppHandle,
    window: &WebviewWindow,
    message: &str,
) {
    if let Ok(mut slot) = app.state::<StartupErrorState>().0.lock() {
        *slot = Some(message.to_string());
    }
    let encoded = serde_json::to_string(message).unwrap_or_else(|_| "\"启动失败\"".to_string());
    let script = format!(
        r#"
        (function() {{
          var status = document.getElementById('status-text');
          var spinner = document.getElementById('spinner');
          var box = document.getElementById('error-box');
          if (status) status.textContent = '本地服务启动失败';
          if (spinner) spinner.style.display = 'none';
          if (box) {{
            box.textContent = {encoded};
            box.classList.add('visible');
          }}
        }})();
        "#
    );
    let _ = window.eval(&script);
}

/// Terminates the sidecar and (on Unix) its entire process group so
/// child processes (`ssh` tunnels, `colab`, `blender`, stdio MCP) never leak.
pub fn stop_sidecar(app: &tauri::AppHandle) {
    let state = app.state::<SidecarState>();
    let mut guard = match state.0.lock() {
        Ok(g) => g,
        Err(_) => return,
    };

    if let Some(mut child) = guard.take() {
        #[cfg(unix)]
        {
            let pgid = i32::try_from(child.id()).ok().filter(|&id| id > 0);
            if let Some(gid) = pgid {
                unsafe {
                    kill(-gid, SIGTERM);
                }
            }

            let deadline = Instant::now() + Duration::from_millis(1500);
            let mut leader_exited = false;
            while Instant::now() < deadline {
                if !leader_exited {
                    if let Ok(Some(_)) = child.try_wait() {
                        leader_exited = true;
                    }
                }
                if let Some(gid) = pgid {
                    // Signal 0 checks whether any process remains in the group.
                    let alive = unsafe { kill(-gid, 0) } == 0;
                    if leader_exited && !alive {
                        return;
                    }
                } else if leader_exited {
                    return;
                }
                std::thread::sleep(Duration::from_millis(50));
            }

            if let Some(gid) = pgid {
                unsafe {
                    kill(-gid, SIGKILL);
                }
            }
            if leader_exited {
                return;
            }
        }

        let _ = child.kill();
        let _ = child.wait();
    }
}
