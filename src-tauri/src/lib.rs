#[cfg(not(debug_assertions))]
use std::fs;
#[cfg(not(debug_assertions))]
use std::io::{Read, Write};
#[cfg(not(debug_assertions))]
use std::net::{SocketAddr, TcpListener, TcpStream};
#[cfg(not(debug_assertions))]
use std::path::PathBuf;
use std::process::Child;
#[cfg(any(unix, not(debug_assertions)))]
use std::process::Command;
#[cfg(any(unix, not(debug_assertions)))]
use std::process::Stdio;
use std::sync::Mutex;
#[cfg(not(debug_assertions))]
use std::thread;
#[cfg(any(unix, not(debug_assertions)))]
use std::time::{Duration, Instant};

use tauri::webview::NewWindowResponse;
#[cfg(not(debug_assertions))]
use tauri::WebviewWindow;
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

struct SidecarState(Mutex<Option<Child>>);

#[cfg(not(debug_assertions))]
fn allocate_loopback_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|err| format!("无法绑定本机回环端口：{err}"))?;
    let port = listener
        .local_addr()
        .map_err(|err| format!("无法读取回环端口地址：{err}"))?
        .port();
    drop(listener);
    Ok(port)
}

#[cfg(not(debug_assertions))]
fn build_enriched_path() -> String {
    let mut parts: Vec<String> = Vec::new();

    #[cfg(unix)]
    {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
        if let Ok(output) = Command::new(shell)
            .args(["-lc", "printf %s \"$PATH\""])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
        {
            if output.status.success() {
                let shell_path = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !shell_path.is_empty() {
                    for seg in shell_path.split(':') {
                        if !seg.is_empty() && !parts.iter().any(|p| p == seg) {
                            parts.push(seg.to_string());
                        }
                    }
                }
            }
        }
    }

    if let Ok(current) = std::env::var("PATH") {
        let sep = if cfg!(windows) { ';' } else { ':' };
        for seg in current.split(sep) {
            if !seg.is_empty() && !parts.iter().any(|p| p == seg) {
                parts.push(seg.to_string());
            }
        }
    }

    #[cfg(unix)]
    {
        let mut extras = vec![
            "/opt/homebrew/bin".to_string(),
            "/usr/local/bin".to_string(),
            "/usr/bin".to_string(),
            "/bin".to_string(),
        ];
        if let Ok(home) = std::env::var("HOME") {
            extras.insert(0, format!("{home}/.local/bin"));
            extras.push(format!("{home}/.cargo/bin"));
        }
        for seg in extras {
            if !parts.iter().any(|p| p == &seg) {
                parts.push(seg);
            }
        }
    }

    let join_sep = if cfg!(windows) { ";" } else { ":" };
    parts.join(join_sep)
}

#[cfg(not(debug_assertions))]
fn resolve_sidecar_node_path() -> Result<PathBuf, String> {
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
fn probe_health(port: u16) -> bool {
    let addr: SocketAddr = format!("127.0.0.1:{port}").parse().expect("valid loopback addr");
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(500)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));

    let req = format!(
        "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }

    let mut buf = [0u8; 256];
    let n = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return false,
    };
    let head = String::from_utf8_lossy(&buf[..n]);
    head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
}

#[cfg(not(debug_assertions))]
fn show_loader_error(window: &WebviewWindow, message: &str) {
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

fn is_allowed_internal_url(url: &Url, allowed_port: u16) -> bool {
    match url.scheme() {
        "tauri" | "about" => true,
        "http" => {
            let host = url.host_str().unwrap_or_default();
            let port = url.port_or_known_default();
            if (host == "tauri.localhost")
                || ((host == "127.0.0.1" || host == "localhost") && port == Some(allowed_port))
            {
                return true;
            }
            false
        }
        _ => false,
    }
}

fn should_open_externally(url: &Url, allowed_port: u16) -> bool {
    matches!(url.scheme(), "http" | "https") && !is_allowed_internal_url(url, allowed_port)
}

fn stop_sidecar(app: &tauri::AppHandle) {
    let state = app.state::<SidecarState>();
    let mut guard = match state.0.lock() {
        Ok(g) => g,
        Err(_) => return,
    };

    if let Some(mut child) = guard.take() {
        #[cfg(unix)]
        {
            let pid = child.id().to_string();
            let _ = Command::new("/bin/kill")
                .args(["-TERM", &pid])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();

            let deadline = Instant::now() + Duration::from_millis(1500);
            while Instant::now() < deadline {
                if let Ok(Some(_)) = child.try_wait() {
                    return;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        }

        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(SidecarState(Mutex::new(None)))
        .setup(|app| {
            let app_handle = app.handle().clone();

            #[cfg(debug_assertions)]
            let server_port: u16 = 3000;
            #[cfg(not(debug_assertions))]
            let server_port: u16 = allocate_loopback_port()?;

            #[cfg(debug_assertions)]
            let initial_url = WebviewUrl::External(
                Url::parse(&format!("http://127.0.0.1:{server_port}"))
                    .expect("valid dev server url"),
            );
            #[cfg(not(debug_assertions))]
            let initial_url = WebviewUrl::App("index.html".into());

            let nav_handle = app_handle.clone();
            let new_win_handle = app_handle.clone();

            let window = WebviewWindowBuilder::new(app, "main", initial_url)
                .title("Colab Dashboard")
                .inner_size(1360.0, 880.0)
                .min_inner_size(960.0, 680.0)
                .on_navigation(move |url| {
                    if is_allowed_internal_url(url, server_port) {
                        return true;
                    }
                    if should_open_externally(url, server_port) {
                        let _ = nav_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .on_new_window(move |url, _features| {
                    if should_open_externally(&url, server_port) {
                        let _ = new_win_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;

            #[cfg(not(debug_assertions))]
            {
                let node_bin = resolve_sidecar_node_path()?;
                let resource_dir = app.path().resource_dir()?;
                let standalone_dir = resource_dir.join("standalone");
                let server_js = standalone_dir.join("server.js");
                if !server_js.exists() {
                    show_loader_error(
                        &window,
                        &format!("未找到 standalone 服务入口：{}", server_js.display()),
                    );
                    return Ok(());
                }

                let data_dir = app.path().app_data_dir()?;
                if let Err(err) = fs::create_dir_all(&data_dir) {
                    show_loader_error(&window, &format!("创建应用数据目录失败：{err}"));
                    return Ok(());
                }

                let enriched_path = build_enriched_path();
                let child = Command::new(&node_bin)
                    .arg(&server_js)
                    .current_dir(&standalone_dir)
                    .env("HOSTNAME", "127.0.0.1")
                    .env("PORT", server_port.to_string())
                    .env("NODE_ENV", "production")
                    .env("COLAB_DASHBOARD_HOST", "127.0.0.1")
                    .env("COLAB_DASHBOARD_APP_MODE", "desktop")
                    .env("COLAB_DASHBOARD_DATA_DIR", &data_dir)
                    .env("PATH", enriched_path)
                    .stdin(Stdio::null())
                    .stdout(Stdio::inherit())
                    .stderr(Stdio::inherit())
                    .spawn();

                match child {
                    Ok(proc_child) => {
                        if let Ok(mut guard) = app.state::<SidecarState>().0.lock() {
                            *guard = Some(proc_child);
                        }
                    }
                    Err(err) => {
                        show_loader_error(
                            &window,
                            &format!("启动 Node Sidecar 失败：{err}\n路径：{}", node_bin.display()),
                        );
                        return Ok(());
                    }
                }

                let monitor_handle = app_handle.clone();
                let monitor_window = window.clone();
                thread::spawn(move || {
                    let deadline = Instant::now() + Duration::from_secs(30);
                    let target_url = Url::parse(&format!("http://127.0.0.1:{server_port}"))
                        .expect("valid loopback url");

                    while Instant::now() < deadline {
                        if probe_health(server_port) {
                            let _ = monitor_window.navigate(target_url);
                            return;
                        }

                        let exited = monitor_handle
                            .state::<SidecarState>()
                            .0
                            .lock()
                            .ok()
                            .and_then(|mut g| g.as_mut().and_then(|c| c.try_wait().ok().flatten()));

                        if let Some(status) = exited {
                            show_loader_error(
                                &monitor_window,
                                &format!("本地 Next.js 服务提前退出（状态：{status}）。请检查终端日志或重新启动应用。"),
                            );
                            return;
                        }

                        thread::sleep(Duration::from_millis(150));
                    }

                    show_loader_error(
                        &monitor_window,
                        "等待本地服务 /api/health 就绪超时（30 秒）。请尝试重启应用。",
                    );
                });
            }

            let _ = window;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            stop_sidecar(app_handle);
        }
    });
}
