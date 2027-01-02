mod env_path;
mod health;
mod navigation;
mod sidecar;

#[cfg(not(debug_assertions))]
use std::fs;
#[cfg(not(debug_assertions))]
use std::io::{BufRead, BufReader};
#[cfg(all(unix, not(debug_assertions)))]
use std::os::unix::process::CommandExt;
#[cfg(not(debug_assertions))]
use std::process::{Command, Stdio};
#[cfg(not(debug_assertions))]
use std::sync::Arc;
use std::sync::Mutex;
#[cfg(not(debug_assertions))]
use std::thread;
#[cfg(not(debug_assertions))]
use std::time::{Duration, Instant};

use tauri::webview::NewWindowResponse;
use tauri::{RunEvent, Url, WebviewUrl, WebviewWindowBuilder};

use navigation::{is_allowed_internal_url, is_safe_external_url, open_url_in_system_browser, should_open_externally};
use sidecar::{get_startup_error, stop_sidecar, SidecarState, StartupErrorState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .manage(SidecarState(Mutex::new(None)))
        .manage(StartupErrorState(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![get_startup_error])
        .setup(|app| {
            let app_handle = app.handle().clone();

            #[cfg(debug_assertions)]
            let server_port: u16 = 3000;
            #[cfg(not(debug_assertions))]
            let server_port: u16 = health::allocate_loopback_port()?;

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
                        open_url_in_system_browser(&nav_handle, url);
                    }
                    false
                })
                .on_new_window(move |url, _features| {
                    if is_safe_external_url(&url) {
                        open_url_in_system_browser(&new_win_handle, &url);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;

            #[cfg(not(debug_assertions))]
            {
                use tauri::Manager;

                let node_bin = sidecar::resolve_sidecar_node_path()?;
                let resource_dir = app.path().resource_dir()?;
                let standalone_dir = resource_dir.join("standalone");
                let server_js = standalone_dir.join("server.js");
                if !server_js.exists() {
                    sidecar::show_loader_error(
                        &app_handle,
                        &window,
                        &format!("未找到 standalone 服务入口：{}", server_js.display()),
                    );
                    return Ok(());
                }

                let data_dir = app.path().app_data_dir()?;
                if let Err(err) = fs::create_dir_all(&data_dir) {
                    sidecar::show_loader_error(
                        &app_handle,
                        &window,
                        &format!("创建应用数据目录失败：{err}"),
                    );
                    return Ok(());
                }

                let instance_token = sidecar::generate_instance_token();
                let enriched_path = env_path::build_enriched_path();
                let mut cmd = Command::new(&node_bin);

                // On macOS, Next.js sets `process.title = 'next-server'`, which combined with
                // inherited CFBundleIdentifier can confuse LaunchServices / spawn a duplicate
                // Dock icon. Load the staged `--require` preload script when present so
                // `require.main === module` remains intact in server.js.
                #[cfg(target_os = "macos")]
                {
                    let preload_cjs = standalone_dir.join("sidecar-preload.cjs");
                    if preload_cjs.exists() {
                        cmd.arg("--require").arg(&preload_cjs);
                    }
                    cmd.env_remove("__CFBundleIdentifier")
                        .env_remove("CFBundleIdentifier");
                }

                #[cfg(unix)]
                {
                    // Place sidecar in its own process group so shutdown can signal `-pgid`
                    // and reap grandchildren (ssh tunnels, colab CLI, blender, stdio MCP).
                    cmd.process_group(0);
                }

                let child = cmd
                    .arg(&server_js)
                    .current_dir(&standalone_dir)
                    .env("HOSTNAME", "127.0.0.1")
                    .env("PORT", server_port.to_string())
                    .env("NODE_ENV", "production")
                    .env("COLAB_DASHBOARD_HOST", "127.0.0.1")
                    .env("COLAB_DASHBOARD_APP_MODE", "desktop")
                    .env("COLAB_DASHBOARD_DATA_DIR", &data_dir)
                    .env("COLAB_DESKTOP_INSTANCE_TOKEN", &instance_token)
                    .env("PATH", enriched_path)
                    .stdin(Stdio::null())
                    .stdout(Stdio::inherit())
                    .stderr(Stdio::piped())
                    .spawn();

                let stderr_tail = Arc::new(Mutex::new(String::new()));
                match child {
                    Ok(mut proc_child) => {
                        if let Some(stderr) = proc_child.stderr.take() {
                            let tail_ref = Arc::clone(&stderr_tail);
                            thread::spawn(move || {
                                let reader = BufReader::new(stderr);
                                for line in reader.lines().map_while(Result::ok) {
                                    eprintln!("[sidecar] {line}");
                                    if let Ok(mut buf) = tail_ref.lock() {
                                        if !buf.is_empty() {
                                            buf.push('\n');
                                        }
                                        buf.push_str(&line);
                                        let char_count = buf.chars().count();
                                        if char_count > 2000 {
                                            let drop_count = char_count - 2000;
                                            let cutoff = buf
                                                .char_indices()
                                                .nth(drop_count)
                                                .map(|(idx, _)| idx)
                                                .unwrap_or(0);
                                            buf.drain(..cutoff);
                                        }
                                    }
                                }
                            });
                        }
                        if let Ok(mut guard) = app.state::<SidecarState>().0.lock() {
                            *guard = Some(proc_child);
                        }
                    }
                    Err(err) => {
                        sidecar::show_loader_error(
                            &app_handle,
                            &window,
                            &format!("启动 Node Sidecar 失败：{err}\n路径：{}", node_bin.display()),
                        );
                        return Ok(());
                    }
                }

                let monitor_handle = app_handle.clone();
                let monitor_window = window.clone();
                let monitor_stderr = Arc::clone(&stderr_tail);
                thread::spawn(move || {
                    let deadline = Instant::now() + Duration::from_secs(30);
                    let target_url = Url::parse(&format!("http://127.0.0.1:{server_port}"))
                        .expect("valid loopback url");

                    while Instant::now() < deadline {
                        if health::probe_health(server_port, Some(&instance_token)) {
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
                            thread::sleep(Duration::from_millis(120));
                            let tail = sidecar::read_stderr_tail(&monitor_stderr);
                            let msg = if tail.is_empty() {
                                format!("本地 Next.js 服务提前退出（状态：{status}）。请重新启动应用或从终端启动查看完整日志。")
                            } else {
                                format!("本地 Next.js 服务提前退出（状态：{status}）：\n\n{tail}")
                            };
                            sidecar::show_loader_error(&monitor_handle, &monitor_window, &msg);
                            return;
                        }

                        thread::sleep(Duration::from_millis(150));
                    }

                    let tail = sidecar::read_stderr_tail(&monitor_stderr);
                    let msg = if tail.is_empty() {
                        "等待本地服务 /api/health 就绪超时（30 秒）。请尝试重启应用。".to_string()
                    } else {
                        format!("等待本地服务 /api/health 就绪超时（30 秒）：\n\n{tail}")
                    };
                    sidecar::show_loader_error(&monitor_handle, &monitor_window, &msg);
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
