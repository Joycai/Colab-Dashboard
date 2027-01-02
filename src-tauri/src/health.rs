#[cfg(not(debug_assertions))]
use std::io::{Read, Write};
#[cfg(not(debug_assertions))]
use std::net::{SocketAddr, TcpListener, TcpStream};
#[cfg(not(debug_assertions))]
use std::time::Duration;

#[cfg(not(debug_assertions))]
pub fn allocate_loopback_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|err| format!("无法绑定本机回环端口：{err}"))?;
    let port = listener
        .local_addr()
        .map_err(|err| format!("无法读取回环端口地址：{err}"))?
        .port();
    drop(listener);
    Ok(port)
}

#[cfg(any(not(debug_assertions), test))]
pub fn parse_health_response(head: &str, expected_token: Option<&str>) -> bool {
    let mut lines = head.split("\r\n");
    let Some(status_line) = lines.next() else {
        return false;
    };
    let status_ok = status_line.starts_with("HTTP/1.1 200 ")
        || status_line == "HTTP/1.1 200"
        || status_line.starts_with("HTTP/1.0 200 ")
        || status_line == "HTTP/1.0 200";
    if !status_ok {
        return false;
    }
    let Some(expected) = expected_token.filter(|t| !t.is_empty()) else {
        return true;
    };
    for line in lines {
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("x-colab-instance-token") {
                return value.trim() == expected;
            }
        }
    }
    false
}

#[cfg(not(debug_assertions))]
pub fn probe_health(port: u16, expected_token: Option<&str>) -> bool {
    let addr: SocketAddr = match format!("127.0.0.1:{port}").parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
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

    let mut response = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    const MAX_HEADER_BYTES: usize = 16 * 1024;
    while response.len() < MAX_HEADER_BYTES {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                response.extend_from_slice(&chunk[..n]);
                if response.windows(4).any(|w| w == b"\r\n\r\n") {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    if response.is_empty() {
        return false;
    }
    let head = String::from_utf8_lossy(&response);
    parse_health_response(&head, expected_token)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifies_http_200_and_instance_token_header() {
        let valid = "HTTP/1.1 200 OK\r\nX-Colab-Instance-Token: abc123\r\nContent-Type: application/json\r\n\r\n{}";
        assert!(parse_health_response(valid, Some("abc123")));
        assert!(!parse_health_response(valid, Some("wrong")));
        assert!(!parse_health_response(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{}",
            Some("abc123")
        ));
        assert!(parse_health_response(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{}",
            None
        ));
        assert!(!parse_health_response(
            "HTTP/1.1 503 Service Unavailable\r\nX-Colab-Instance-Token: abc123\r\n\r\n",
            Some("abc123")
        ));
    }
}
