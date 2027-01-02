#[cfg(all(unix, any(not(debug_assertions), test)))]
use std::io::Read;
#[cfg(all(unix, not(debug_assertions)))]
use std::path::Path;
#[cfg(all(unix, any(not(debug_assertions), test)))]
use std::process::{Command, Stdio};
#[cfg(all(unix, any(not(debug_assertions), test)))]
use std::sync::mpsc;
#[cfg(all(unix, any(not(debug_assertions), test)))]
use std::thread;
#[cfg(all(unix, any(not(debug_assertions), test)))]
use std::time::{Duration, Instant};

#[cfg(all(unix, any(not(debug_assertions), test)))]
const PATH_START_MARKER: &str = "__COLAB_PATH_START__";
#[cfg(all(unix, any(not(debug_assertions), test)))]
const PATH_END_MARKER: &str = "__COLAB_PATH_END__";
#[cfg(all(unix, any(not(debug_assertions), test)))]
const SHELL_PROBE_TIMEOUT: Duration = Duration::from_secs(3);

#[cfg(any(not(debug_assertions), test))]
pub fn extract_delimited_path(raw: &str) -> Option<String> {
    let start_marker = "__COLAB_PATH_START__";
    let end_marker = "__COLAB_PATH_END__";
    let start = raw.find(start_marker)? + start_marker.len();
    let tail = &raw[start..];
    let end = tail.find(end_marker)?;
    let extracted = tail[..end].trim();
    if extracted.is_empty() {
        None
    } else {
        Some(extracted.to_string())
    }
}

#[cfg(any(not(debug_assertions), test))]
pub fn merge_unique_path_segments(segments: &[&str], sep: char) -> String {
    let mut parts: Vec<String> = Vec::new();
    for raw in segments {
        for seg in raw.split(sep) {
            if !seg.is_empty() && !parts.iter().any(|p| p == seg) {
                parts.push(seg.to_string());
            }
        }
    }
    parts.join(&sep.to_string())
}

#[cfg(all(unix, not(debug_assertions)))]
fn colab_exists_in_path(path_value: &str) -> bool {
    for dir in path_value.split(':') {
        if dir.is_empty() {
            continue;
        }
        let candidate = Path::new(dir).join("colab");
        if candidate.is_file() {
            return true;
        }
    }
    false
}

#[cfg(all(unix, any(not(debug_assertions), test)))]
fn probe_command_path_with_timeout(
    program: &str,
    args: &[&str],
    timeout: Duration,
) -> Option<String> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;

    let mut stdout = child.stdout.take()?;
    let (tx, rx) = mpsc::channel::<Vec<u8>>();
    thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match stdout.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if tx.send(buf[..n].to_vec()).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
    });

    let deadline = Instant::now() + timeout;
    let mut collected = Vec::new();
    let mut child_exited_ok = false;

    loop {
        if let Some(remaining) = deadline.checked_duration_since(Instant::now()) {
            match rx.recv_timeout(remaining.min(Duration::from_millis(50))) {
                Ok(chunk) => {
                    collected.extend_from_slice(&chunk);
                    let text = String::from_utf8_lossy(&collected);
                    if let Some(extracted) = extract_delimited_path(&text) {
                        if matches!(child.try_wait(), Ok(None)) {
                            let _ = child.kill();
                            let _ = child.wait();
                        }
                        return Some(extracted);
                    }
                    continue;
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    if let Ok(Some(status)) = child.try_wait() {
                        child_exited_ok = status.success();
                    }
                    break;
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
        } else {
            break;
        }

        match child.try_wait() {
            Ok(Some(status)) => {
                child_exited_ok = status.success();
                // Drain any already-buffered bytes without blocking indefinitely if a background
                // child inherited stdout and keeps the write end open.
                let drain_deadline = Instant::now() + Duration::from_millis(150);
                while let Some(rem) = drain_deadline.checked_duration_since(Instant::now()) {
                    match rx.recv_timeout(rem) {
                        Ok(chunk) => {
                            collected.extend_from_slice(&chunk);
                            let text = String::from_utf8_lossy(&collected);
                            if text.contains(PATH_END_MARKER) {
                                break;
                            }
                        }
                        Err(_) => break,
                    }
                }
                break;
            }
            Ok(None) => {}
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }

    if !child_exited_ok {
        let _ = child.kill();
        let _ = child.wait();
    }
    let text = String::from_utf8_lossy(&collected);
    extract_delimited_path(&text)
}

#[cfg(all(unix, not(debug_assertions)))]
fn probe_login_shell_path() -> Option<String> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
    let script = format!("printf '%s%s%s' '{PATH_START_MARKER}' \"$PATH\" '{PATH_END_MARKER}'");
    probe_command_path_with_timeout(&shell, &["-lc", &script], SHELL_PROBE_TIMEOUT)
}

#[cfg(not(debug_assertions))]
pub fn build_enriched_path() -> String {
    let sep = if cfg!(windows) { ';' } else { ':' };
    let current = std::env::var("PATH").unwrap_or_default();
    let mut sources: Vec<String> = Vec::new();

    #[cfg(unix)]
    {
        if !colab_exists_in_path(&current) {
            if let Some(shell_path) = probe_login_shell_path() {
                sources.push(shell_path);
            }
        }
    }

    if !current.is_empty() {
        sources.push(current);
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
        sources.push(extras.join(":"));
    }

    let refs: Vec<&str> = sources.iter().map(String::as_str).collect();
    merge_unique_path_segments(&refs, sep)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_delimited_shell_path_ignoring_motd() {
        let noisy = "Welcome to zsh!\n__COLAB_PATH_START__/opt/homebrew/bin:/usr/bin__COLAB_PATH_END__\nbye";
        assert_eq!(
            extract_delimited_path(noisy),
            Some("/opt/homebrew/bin:/usr/bin".to_string())
        );
        assert_eq!(extract_delimited_path("no markers here"), None);
    }

    #[test]
    fn merges_and_deduplicates_path_segments() {
        let merged = merge_unique_path_segments(
            &["/opt/homebrew/bin:/usr/bin", "/usr/bin:/usr/local/bin::/bin"],
            ':',
        );
        assert_eq!(merged, "/opt/homebrew/bin:/usr/bin:/usr/local/bin:/bin");
    }

    #[cfg(unix)]
    #[test]
    fn probe_returns_without_blocking_when_background_child_holds_stdout() {
        let script = format!(
            "printf '%s/tmp/mock-bin%s' '{PATH_START_MARKER}' '{PATH_END_MARKER}'; (sleep 5) &"
        );
        let start = Instant::now();
        let result = probe_command_path_with_timeout(
            "/bin/sh",
            &["-c", &script],
            SHELL_PROBE_TIMEOUT,
        );
        assert_eq!(result, Some("/tmp/mock-bin".to_string()));
        assert!(start.elapsed() < Duration::from_secs(2));
    }
}
