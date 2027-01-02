use std::process::{Command, Stdio};
use std::thread;

use tauri::Url;
use tauri_plugin_opener::OpenerExt;

pub const MAX_EXTERNAL_URL_LEN: usize = 2048;

pub fn is_allowed_internal_url(url: &Url, allowed_port: u16) -> bool {
    match url.scheme() {
        "tauri" | "about" => true,
        "http" => {
            let host = url.host_str().unwrap_or_default();
            let port = url.port_or_known_default();
            (host == "tauri.localhost")
                || ((host == "127.0.0.1" || host == "localhost") && port == Some(allowed_port))
        }
        _ => false,
    }
}

pub fn is_safe_external_url(url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let raw = url.as_str();
    if raw.is_empty() || raw.len() > MAX_EXTERNAL_URL_LEN {
        return false;
    }
    if raw.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return false;
    }
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    url.host_str().is_some_and(|h| !h.is_empty())
}

pub fn should_open_externally(url: &Url, allowed_port: u16) -> bool {
    is_safe_external_url(url) && !is_allowed_internal_url(url, allowed_port)
}

pub fn open_url_in_system_browser(app: &tauri::AppHandle, url: &Url) {
    if !is_safe_external_url(url) {
        return;
    }

    let app = app.clone();
    let url_str = url.as_str().to_string();
    let mut sanitized_url = url.clone();
    sanitized_url.set_query(None);
    sanitized_url.set_fragment(None);
    let log_url = sanitized_url.as_str().to_string();
    thread::spawn(move || {
        if let Err(err) = app.opener().open_url(&url_str, None::<&str>) {
            eprintln!("[desktop] opener::open_url failed for {log_url}: {err}");
            #[cfg(target_os = "macos")]
            {
                match Command::new("/usr/bin/open")
                    .arg(&url_str)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
                {
                    Ok(status) if status.success() => {}
                    Ok(status) => {
                        eprintln!(
                            "[desktop] /usr/bin/open fallback exited with {status} for {log_url}"
                        );
                    }
                    Err(fallback_err) => {
                        eprintln!(
                            "[desktop] /usr/bin/open fallback failed for {log_url}: {fallback_err}"
                        );
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_expected_internal_urls() {
        let port = 4321;
        assert!(is_allowed_internal_url(
            &Url::parse("http://127.0.0.1:4321/studio").unwrap(),
            port
        ));
        assert!(is_allowed_internal_url(
            &Url::parse("http://localhost:4321/").unwrap(),
            port
        ));
        assert!(is_allowed_internal_url(
            &Url::parse("http://tauri.localhost/index.html").unwrap(),
            port
        ));
        assert!(is_allowed_internal_url(
            &Url::parse("tauri://localhost").unwrap(),
            port
        ));
        assert!(is_allowed_internal_url(
            &Url::parse("about:blank").unwrap(),
            port
        ));
    }

    #[test]
    fn rejects_other_ports_and_external_hosts_as_internal() {
        let port = 4321;
        assert!(!is_allowed_internal_url(
            &Url::parse("http://127.0.0.1:3000/").unwrap(),
            port
        ));
        assert!(!is_allowed_internal_url(
            &Url::parse("https://colab.research.google.com/").unwrap(),
            port
        ));
        assert!(!is_allowed_internal_url(
            &Url::parse("javascript:alert(1)").unwrap(),
            port
        ));
    }

    #[test]
    fn validates_safe_external_urls() {
        assert!(should_open_externally(
            &Url::parse("https://colab.research.google.com/signup").unwrap(),
            4321
        ));
        assert!(!should_open_externally(
            &Url::parse("http://127.0.0.1:4321/").unwrap(),
            4321
        ));
        assert!(!is_safe_external_url(
            &Url::parse("https://user:pass@example.com/").unwrap()
        ));
        assert!(!is_safe_external_url(
            &Url::parse("file:///etc/passwd").unwrap()
        ));
    }
}
