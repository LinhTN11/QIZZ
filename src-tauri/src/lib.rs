use std::io::{ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;

#[derive(serde::Deserialize, serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FirebaseDesktopConfig {
    api_key: String,
    auth_domain: String,
    project_id: String,
    app_id: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleAuthTokens {
    id_token: Option<String>,
    access_token: Option<String>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct GoogleCallbackPayload {
    id_token: Option<String>,
    access_token: Option<String>,
    error: Option<String>,
}

static ACTIVE_GOOGLE_AUTH_CANCEL: OnceLock<Mutex<Option<Arc<AtomicBool>>>> = OnceLock::new();

fn build_google_auth_page(config_json: &str) -> String {
    let safe_json = config_json.replace("</", "<\\/");
    format!(
        r##"<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Đăng nhập QIZZ bằng Google</title>
  <style>
    :root {{ color-scheme: dark; }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: radial-gradient(circle at 50% 0%, #1a1d27, #0f1117 65%);
      color: #f0f2f5;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }}
    .card {{
      width: min(100%, 420px);
      padding: 32px;
      border-radius: 16px;
      background: #1e2130;
      border: 1px solid rgba(182, 189, 203, 0.14);
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }}
    h1 {{
      margin: 0;
      font-size: 22px;
      line-height: 1.3;
    }}
    p {{
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: #b6bdcb;
    }}
    .actions {{
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 8px;
    }}
    button {{
      width: 100%;
      padding: 12px 16px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 150ms ease;
    }}
    button:disabled {{
      opacity: 0.6;
      cursor: not-allowed;
    }}
    .primary {{
      border: none;
      background: #818cf8;
      color: #ffffff;
    }}
    .primary:hover:not(:disabled) {{ opacity: 0.92; }}
    .secondary {{
      border: 1px solid rgba(182, 189, 203, 0.2);
      background: transparent;
      color: #b6bdcb;
    }}
    .secondary:hover:not(:disabled) {{ background: rgba(255, 255, 255, 0.04); }}
    .status {{
      font-size: 13px;
      padding: 10px 12px;
      border-radius: 8px;
      display: none;
    }}
    .status.ok {{
      display: block;
      background: rgba(16, 185, 129, 0.14);
      color: #6ee7b7;
    }}
    .status.err {{
      display: block;
      background: rgba(239, 68, 68, 0.14);
      color: #fca5a5;
    }}
  </style>
</head>
<body>
  <main class="card">
    <h1>Đăng nhập QIZZ bằng Google</h1>
    <p>Nhấn nút bên dưới để chọn tài khoản Google và quay lại ứng dụng QIZZ trên máy tính.</p>
    <div class="actions">
      <button id="googleBtn" class="primary" type="button">Tiếp tục với Google</button>
      <button id="cancelBtn" class="secondary" type="button">Hủy</button>
    </div>
    <div id="status" class="status" role="status"></div>
  </main>
  <script type="module">
    import {{ initializeApp }} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
    import {{ getAuth, GoogleAuthProvider, signInWithPopup }} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

    const config = {safe_json};
    const app = initializeApp(config);
    const auth = getAuth(app);

    const googleBtn = document.getElementById('googleBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    const statusEl = document.getElementById('status');

    function showStatus(text, kind) {{
      statusEl.textContent = text;
      statusEl.className = 'status ' + kind;
    }}

    function mapAuthError(err) {{
      const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      if (code === 'auth/popup-closed-by-user') return 'Bạn đã đóng cửa sổ chọn tài khoản Google.';
      if (code === 'auth/popup-blocked') return 'Trình duyệt đã chặn cửa sổ bật lên. Vui lòng cho phép popup cho localhost rồi thử lại.';
      if (code === 'auth/network-request-failed') return 'Lỗi kết nối mạng. Vui lòng kiểm tra Internet.';
      if (code === 'auth/unauthorized-domain') return 'Tên miền localhost chưa được cấp phép trên Firebase Auth.';
      return (err && err.message) ? err.message : 'Đăng nhập Google thất bại. Vui lòng thử lại.';
    }}

    googleBtn.addEventListener('click', async () => {{
      googleBtn.disabled = true;
      cancelBtn.disabled = true;
      statusEl.className = 'status';
      try {{
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({{ prompt: 'select_account' }});
        const result = await signInWithPopup(auth, provider);
        const cred = GoogleAuthProvider.credentialFromResult(result);
        const res = await fetch('/callback', {{
          method: 'POST',
          headers: {{ 'Content-Type': 'application/json' }},
          body: JSON.stringify({{
            idToken: cred && cred.idToken ? cred.idToken : null,
            accessToken: cred && cred.accessToken ? cred.accessToken : null
          }})
        }});
        if (!res.ok) throw new Error('Không gửi được thông tin xác thực về QIZZ.');
        showStatus('Đăng nhập thành công! Bạn có thể đóng tab này và quay lại ứng dụng QIZZ.', 'ok');
        setTimeout(() => window.close(), 1200);
      }} catch (err) {{
        showStatus(mapAuthError(err), 'err');
        googleBtn.disabled = false;
        cancelBtn.disabled = false;
      }}
    }});

    cancelBtn.addEventListener('click', async () => {{
      googleBtn.disabled = true;
      cancelBtn.disabled = true;
      try {{
        await fetch('/callback', {{
          method: 'POST',
          headers: {{ 'Content-Type': 'application/json' }},
          body: JSON.stringify({{ error: 'Đã hủy đăng nhập Google.' }})
        }});
      }} catch (_) {{}}
      showStatus('Đã hủy đăng nhập Google. Bạn có thể đóng tab này.', 'err');
    }});
  </script>
</body>
</html>"##
    )
}

fn write_http_response(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    if !body.is_empty() {
        let _ = stream.write_all(body);
    }
    let _ = stream.flush();
}

fn read_http_request(stream: &mut TcpStream) -> Result<(String, String, Vec<u8>), String> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));

    let mut buffer = Vec::with_capacity(4096);
    let mut chunk = [0u8; 2048];
    let header_end;

    loop {
        match stream.read(&mut chunk) {
            Ok(0) => return Err("Kết nối HTTP đóng sớm.".to_string()),
            Ok(n) => {
                buffer.extend_from_slice(&chunk[..n]);
                if let Some(pos) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
                    header_end = pos + 4;
                    break;
                }
                if buffer.len() > 64 * 1024 {
                    return Err("HTTP header quá lớn.".to_string());
                }
            }
            Err(e) => return Err(format!("Lỗi đọc HTTP header: {e}")),
        }
    }

    let header_text = String::from_utf8_lossy(&buffer[..header_end]);
    let mut lines = header_text.split("\r\n");
    let request_line = lines.next().unwrap_or_default();
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or_default().to_uppercase();
    let raw_target = parts.next().unwrap_or("/");
    let path = raw_target.split('?').next().unwrap_or("/").to_string();

    let mut content_length: usize = 0;
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                content_length = value.trim().parse::<usize>().unwrap_or(0);
            }
        }
    }

    if content_length > 1024 * 1024 {
        return Err("HTTP body quá lớn.".to_string());
    }

    let mut body = buffer[header_end..].to_vec();
    while body.len() < content_length {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => body.extend_from_slice(&chunk[..n]),
            Err(e) => return Err(format!("Lỗi đọc HTTP body: {e}")),
        }
    }
    body.truncate(content_length);

    Ok((method, path, body))
}

fn try_accept(listener: &TcpListener) -> Option<TcpStream> {
    match listener.accept() {
        Ok((stream, _)) => Some(stream),
        Err(e) if e.kind() == ErrorKind::WouldBlock => None,
        Err(_) => None,
    }
}

#[tauri::command]
async fn google_sign_in_desktop(
    app: tauri::AppHandle,
    config: FirebaseDesktopConfig,
) -> Result<GoogleAuthTokens, String> {
    let cancel_slot = ACTIVE_GOOGLE_AUTH_CANCEL.get_or_init(|| Mutex::new(None));
    let cancel_flag = Arc::new(AtomicBool::new(false));
    if let Ok(mut guard) = cancel_slot.lock() {
        if let Some(prev) = guard.replace(Arc::clone(&cancel_flag)) {
            prev.store(true, Ordering::SeqCst);
        }
    }

    let v4 = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("Không mở được cổng localhost để đăng nhập Google: {e}"))?;
    let port = v4
        .local_addr()
        .map_err(|e| format!("Không lấy được cổng localhost: {e}"))?
        .port();
    v4.set_nonblocking(true)
        .map_err(|e| format!("Lỗi cấu hình socket localhost: {e}"))?;

    let v6 = TcpListener::bind(("::1", port)).ok();
    if let Some(ref listener_v6) = v6 {
        let _ = listener_v6.set_nonblocking(true);
    }

    let config_json = serde_json::to_string(&config)
        .map_err(|e| format!("Không tuần tự hóa được cấu hình Firebase: {e}"))?;
    let html_page = build_google_auth_page(&config_json);

    let start_url = format!("http://localhost:{port}/start");
    app.opener()
        .open_url(&start_url, None::<&str>)
        .map_err(|e| format!("Không mở được trình duyệt để đăng nhập Google: {e}"))?;

    let app_handle = app.clone();
    let loop_cancel = Arc::clone(&cancel_flag);
    let result = tauri::async_runtime::spawn_blocking(move || {
        let deadline = Instant::now() + Duration::from_secs(180);

        loop {
            if loop_cancel.load(Ordering::SeqCst) {
                return Err("Phiên đăng nhập Google trước đó đã được thay thế.".to_string());
            }
            if Instant::now() >= deadline {
                return Err("Quá thời gian chờ đăng nhập Google. Vui lòng thử lại.".to_string());
            }

            let accepted = try_accept(&v4).or_else(|| v6.as_ref().and_then(try_accept));
            let Some(mut stream) = accepted else {
                std::thread::sleep(Duration::from_millis(25));
                continue;
            };

            let Ok((method, path, body)) = read_http_request(&mut stream) else {
                continue;
            };

            match (method.as_str(), path.as_str()) {
                ("GET", "/") | ("GET", "/start") => {
                    write_http_response(
                        &mut stream,
                        "200 OK",
                        "text/html; charset=utf-8",
                        html_page.as_bytes(),
                    );
                }
                ("POST", "/callback") => {
                    let parsed = serde_json::from_slice::<GoogleCallbackPayload>(&body);
                    match parsed {
                        Ok(payload) => {
                            write_http_response(
                                &mut stream,
                                "200 OK",
                                "application/json; charset=utf-8",
                                br#"{"ok":true}"#,
                            );
                            if let Some(err_msg) = payload.error.filter(|m| !m.trim().is_empty()) {
                                return Err(err_msg);
                            }
                            if payload.id_token.is_some() || payload.access_token.is_some() {
                                if let Some(window) = app_handle.get_webview_window("main") {
                                    let _ = window.unminimize();
                                    let _ = window.show();
                                    let _ = window.set_focus();
                                }
                                return Ok(GoogleAuthTokens {
                                    id_token: payload.id_token,
                                    access_token: payload.access_token,
                                });
                            }
                            return Err("Không nhận được token xác thực từ Google.".to_string());
                        }
                        Err(e) => {
                            write_http_response(
                                &mut stream,
                                "400 Bad Request",
                                "application/json; charset=utf-8",
                                br#"{"ok":false}"#,
                            );
                            return Err(format!("Dữ liệu phản hồi Google không hợp lệ: {e}"));
                        }
                    }
                }
                _ => {
                    write_http_response(&mut stream, "204 No Content", "text/plain; charset=utf-8", &[]);
                }
            }
        }
    })
    .await
    .map_err(|e| format!("Luồng đăng nhập Google bị gián đoạn: {e}"))?;

    if let Ok(mut guard) = cancel_slot.lock() {
        if guard
            .as_ref()
            .is_some_and(|current| Arc::ptr_eq(current, &cancel_flag))
        {
            *guard = None;
        }
    }

    result
}

#[tauri::command]
fn save_file(content: String, default_name: String, filter_name: String, filter_ext: String) -> Result<bool, String> {
    let file_path = rfd::FileDialog::new()
        .add_filter(&filter_name, &[&filter_ext])
        .set_file_name(&default_name)
        .save_file();
        
    if let Some(path) = file_path {
        std::fs::write(path, content)
            .map_err(|e| e.to_string())?;
        Ok(true)
    } else {
        Ok(false)
    }
}

pub fn run() {
    std::panic::set_hook(Box::new(|info| {
        if let Ok(appdata) = std::env::var("APPDATA") {
            let dir = std::path::PathBuf::from(appdata).join("com.qizz.app");
            let _ = std::fs::create_dir_all(&dir);
            let log_path = dir.join("crash.log");
            let timestamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let location = info
                .location()
                .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
                .unwrap_or_else(|| "unknown".to_string());
            let payload = if let Some(s) = info.payload().downcast_ref::<&str>() {
                (*s).to_string()
            } else if let Some(s) = info.payload().downcast_ref::<String>() {
                s.clone()
            } else {
                "non-string panic payload".to_string()
            };
            let entry = format!("[unix:{timestamp}] panic at {location}: {payload}\n");
            if let Ok(mut file) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(log_path)
            {
                use std::io::Write;
                let _ = file.write_all(entry.as_bytes());
            }
        }
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .setup(|app| {
            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                app.deep_link().register_all()?;
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![save_file, google_sign_in_desktop])
        .run(tauri::generate_context!())
        .expect("error while running QIZZ");
}
