use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{
    path::BaseDirectory,
    webview::{PageLoadEvent, WebviewWindow, WebviewWindowBuilder},
    window::Color,
    AppHandle, Emitter, Manager, RunEvent, Url, WebviewUrl, WindowEvent,
};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

const MAIN_WINDOW_LABEL: &str = "main";
const PRODUCT_NAME: &str = "YERLA AI";
const DEFAULT_START_URL: &str = "http://127.0.0.1:3000";
const DEFAULT_WIDTH: f64 = 1480.0;
const DEFAULT_HEIGHT: f64 = 960.0;
const MIN_WIDTH: f64 = 1180.0;
const MIN_HEIGHT: f64 = 760.0;
const BACKEND_READY_TIMEOUT_SECS: u64 = 90;

#[derive(Default)]
struct DesktopAppState {
    sidecar: Mutex<Option<CommandChild>>,
    fullscreen_restore_maximized: Mutex<bool>,
    window_op_lock: Mutex<()>,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
struct ShellState {
    is_fullscreen: bool,
    is_maximized: bool,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct LegacyWindowState {
    x: Option<i32>,
    y: Option<i32>,
    width: u32,
    height: u32,
    is_maximized: bool,
}

impl Default for LegacyWindowState {
    fn default() -> Self {
        Self {
            x: None,
            y: None,
            width: DEFAULT_WIDTH as u32,
            height: DEFAULT_HEIGHT as u32,
            is_maximized: true,
        }
    }
}

#[tauri::command]
fn desktop_get_shell_state(window: WebviewWindow) -> Result<ShellState, String> {
    current_shell_state(&window)
}

#[tauri::command]
fn desktop_toggle_taskbar(window: WebviewWindow) -> Result<ShellState, String> {
    let app_state = window.app_handle().state::<DesktopAppState>();
    let _window_op_guard = app_state.window_op_lock.lock().unwrap();
    let next_fullscreen = !window.is_fullscreen().map_err(to_error_string)?;

    if next_fullscreen {
        let was_maximized = window.is_maximized().map_err(to_error_string)?;
        {
            let mut restore_maximized = app_state.fullscreen_restore_maximized.lock().unwrap();
            *restore_maximized = was_maximized;
        }

        if was_maximized {
            window.unmaximize().map_err(to_error_string)?;
            std::thread::sleep(Duration::from_millis(90));
        }

        #[cfg(windows)]
        window.set_always_on_top(true).map_err(to_error_string)?;

        window.set_fullscreen(true).map_err(to_error_string)?;
        std::thread::sleep(Duration::from_millis(60));
        let _ = window.set_focus();
    } else {
        window.set_fullscreen(false).map_err(to_error_string)?;

        #[cfg(windows)]
        let _ = window.set_always_on_top(false);

        std::thread::sleep(Duration::from_millis(60));

        let restore_maximized = {
            let mut restore_maximized = app_state.fullscreen_restore_maximized.lock().unwrap();
            let value = *restore_maximized;
            *restore_maximized = false;
            value
        };

        if restore_maximized {
            let _ = window.maximize();
            std::thread::sleep(Duration::from_millis(60));
        }

        let _ = window.set_focus();
    }

    let state = current_shell_state(&window)?;
    emit_shell_state(&window)?;
    save_legacy_window_state(&window)?;
    Ok(state)
}

#[tauri::command]
fn desktop_set_titlebar_color(_color: String) {}

#[tauri::command]
fn desktop_minimize_window(window: WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(to_error_string)
}

#[tauri::command]
fn desktop_toggle_maximize_window(window: WebviewWindow) -> Result<(), String> {
    let app_state = window.app_handle().state::<DesktopAppState>();
    let _window_op_guard = app_state.window_op_lock.lock().unwrap();

    if window.is_fullscreen().map_err(to_error_string)? {
        window.set_fullscreen(false).map_err(to_error_string)?;
        #[cfg(windows)]
        let _ = window.set_always_on_top(false);
        let mut restore_maximized = app_state.fullscreen_restore_maximized.lock().unwrap();
        *restore_maximized = false;
        std::thread::sleep(Duration::from_millis(60));
    }

    if window.is_maximized().map_err(to_error_string)? {
        window.unmaximize().map_err(to_error_string)?;
    } else {
        window.maximize().map_err(to_error_string)?;
    }

    emit_shell_state(&window)?;
    save_legacy_window_state(&window)?;
    Ok(())
}

#[tauri::command]
fn desktop_close_window(window: WebviewWindow) -> Result<(), String> {
    save_legacy_window_state(&window)?;
    window.close().map_err(to_error_string)
}

#[tauri::command]
fn desktop_open_external(app: AppHandle, url: String) -> Result<(), String> {
    app.opener()
        .open_url(url, None::<String>)
        .map_err(to_error_string)
}

fn to_error_string(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn current_shell_state(window: &WebviewWindow) -> Result<ShellState, String> {
    Ok(ShellState {
        is_fullscreen: window.is_fullscreen().map_err(to_error_string)?,
        is_maximized: window.is_maximized().map_err(to_error_string)?,
    })
}

fn emit_shell_state(window: &WebviewWindow) -> Result<(), String> {
    let state = current_shell_state(window)?;
    window
        .emit("desktop:shell-state", state)
        .map_err(to_error_string)
}

fn desktop_data_root(app: &AppHandle) -> PathBuf {
    if tauri::is_dev() {
        return std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    }

    if let Some(app_data) = std::env::var_os("APPDATA") {
        return PathBuf::from(app_data).join(PRODUCT_NAME);
    }

    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("yerla-ai"))
}

fn legacy_window_state_path(app: &AppHandle) -> PathBuf {
    desktop_data_root(app).join("window-state.json")
}

fn load_legacy_window_state(app: &AppHandle) -> LegacyWindowState {
    let state_path = legacy_window_state_path(app);
    let state_text = match fs::read_to_string(state_path) {
        Ok(value) => value,
        Err(_) => return LegacyWindowState::default(),
    };

    serde_json::from_str(&state_text).unwrap_or_default()
}

fn save_legacy_window_state(window: &WebviewWindow) -> Result<(), String> {
    let target_path = legacy_window_state_path(&window.app_handle());
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent).map_err(to_error_string)?;
    }

    let position = window.outer_position().ok();
    let size = window.outer_size().ok();
    let state = LegacyWindowState {
        x: position.map(|value| value.x),
        y: position.map(|value| value.y),
        width: size.map(|value| value.width).unwrap_or(DEFAULT_WIDTH as u32),
        height: size.map(|value| value.height).unwrap_or(DEFAULT_HEIGHT as u32),
        is_maximized: window.is_maximized().unwrap_or(false),
    };

    let payload = serde_json::to_string_pretty(&state).map_err(to_error_string)?;
    fs::write(target_path, payload).map_err(to_error_string)
}

fn record_startup_failure(app: &AppHandle, message: &str) {
    let mut candidates = vec![desktop_data_root(app).join("desktop-startup-error.log")];
    if let Ok(temp_dir) = app.path().temp_dir() {
        candidates.push(temp_dir.join("yerla-desktop-startup-error.log"));
    } else {
        candidates.push(std::env::temp_dir().join("yerla-desktop-startup-error.log"));
    }

    for target_path in candidates {
        if let Some(parent) = target_path.parent() {
            if fs::create_dir_all(parent).is_err() {
                continue;
            }
        }

        if fs::write(&target_path, message).is_ok() {
            return;
        }
    }
}

fn parse_ready_port(line: &str) -> Option<u16> {
    let value = line.strip_prefix("READY:")?.trim();
    value.parse::<u16>().ok()
}

fn shutdown_backend_sidecar(app: &AppHandle) {
    let state = app.state::<DesktopAppState>();
    let mut guard = state.sidecar.lock().unwrap();
    if let Some(child) = guard.take() {
        let _ = child.kill();
    }
}

fn start_backend_sidecar(app: &AppHandle) -> Result<String, String> {
    let runtime_root = app
        .path()
        .resolve("runtime", BaseDirectory::Resource)
        .map_err(to_error_string)?;
    let backend_entry_relative = Path::new("server-dist").join("desktop-server.mjs");
    let backend_entry = runtime_root.join(&backend_entry_relative);

    if !backend_entry.exists() {
        return Err(format!(
            "Bundled backend entry not found at {}. Run `npm run tauri:prepare-runtime` first.",
            backend_entry.display()
        ));
    }

    let data_root = desktop_data_root(app);
    fs::create_dir_all(&data_root).map_err(to_error_string)?;

    let command = app
        .shell()
        .sidecar("node-runtime")
        .map_err(to_error_string)?
        .arg(backend_entry_relative.as_os_str())
        .current_dir(&runtime_root)
        .env("NODE_ENV", "production")
        .env("YERLA_APP_ROOT", runtime_root.as_os_str())
        .env("YERLA_DATA_DIR", data_root.as_os_str())
        .env("YERLA_TAURI", "1");

    let (mut rx, child) = command.spawn().map_err(to_error_string)?;
    {
        let state = app.state::<DesktopAppState>();
        let mut guard = state.sidecar.lock().unwrap();
        *guard = Some(child);
    }

    let app_handle = app.clone();
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<u16, String>>();

    tauri::async_runtime::spawn(async move {
        let mut ready_sent = false;
        let mut stderr_lines: Vec<String> = Vec::new();

        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    let text = String::from_utf8_lossy(&line).trim().to_string();
                    if text.is_empty() {
                        continue;
                    }

                    println!("[TAURI_SIDEcar] {text}");

                    if let Some(port) = parse_ready_port(&text) {
                        ready_sent = true;
                        let _ = ready_tx.send(Ok(port));
                    }
                }
                CommandEvent::Stderr(line) => {
                    let text = String::from_utf8_lossy(&line).trim().to_string();
                    if text.is_empty() {
                        continue;
                    }

                    eprintln!("[TAURI_SIDEcar] {text}");
                    stderr_lines.push(text);
                    if stderr_lines.len() > 20 {
                        stderr_lines.remove(0);
                    }
                }
                CommandEvent::Error(error) => {
                    let message = format!("Node sidecar error: {error}");
                    if !ready_sent {
                        ready_sent = true;
                        let _ = ready_tx.send(Err(message));
                    } else {
                        eprintln!("{message}");
                    }
                }
                CommandEvent::Terminated(payload) => {
                    shutdown_backend_sidecar(&app_handle);
                    if !ready_sent {
                        let tail = if stderr_lines.is_empty() {
                            String::new()
                        } else {
                            format!("\n{}", stderr_lines.join("\n"))
                        };
                        let message = format!(
                            "Node sidecar terminated before READY (code {:?}, signal {:?}).{}",
                            payload.code, payload.signal, tail
                        );
                        ready_sent = true;
                        let _ = ready_tx.send(Err(message));
                    }
                    break;
                }
                _ => {}
            }
        }

        if !ready_sent {
            let _ = ready_tx.send(Err("Node sidecar stopped before sending READY.".into()));
        }
    });

    let port = ready_rx.recv_timeout(Duration::from_secs(BACKEND_READY_TIMEOUT_SECS)).map_err(|_| {
        format!(
            "Timed out after {BACKEND_READY_TIMEOUT_SECS}s waiting for the backend READY signal. Runtime: {}. Data: {}.",
            runtime_root.display(),
            data_root.display()
        )
    })??;

    Ok(format!("http://127.0.0.1:{port}"))
}

fn attach_window_state_handlers(window: &WebviewWindow) {
    let window_ref = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Resized(_)
        | WindowEvent::Moved(_)
        | WindowEvent::CloseRequested { .. }
        | WindowEvent::Destroyed => {
            let _ = save_legacy_window_state(&window_ref);
            let _ = emit_shell_state(&window_ref);
        }
        _ => {}
    });
}

fn create_main_window(app: &AppHandle, start_url: &str) -> Result<(), String> {
    let start_url = Url::parse(start_url).map_err(to_error_string)?;
    let window_state = load_legacy_window_state(app);

    let mut builder = WebviewWindowBuilder::new(app, MAIN_WINDOW_LABEL, WebviewUrl::External(start_url))
        .title(PRODUCT_NAME)
        .visible(false)
        .decorations(false)
        .resizable(true)
        .fullscreen(false)
        .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
        .inner_size(window_state.width as f64, window_state.height as f64)
        .background_color(Color(11, 11, 13, 255))
        .prevent_overflow();

    if let (Some(x), Some(y)) = (window_state.x, window_state.y) {
        builder = builder.position(x as f64, y as f64);
    } else {
        builder = builder.center();
    }

    if window_state.is_maximized {
        builder = builder.maximized(true);
    }

    let window = builder
        .on_page_load(|window, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                #[cfg(windows)]
                let _ = window.set_shadow(true);
                let _ = window.show();
                let _ = window.set_focus();
                let _ = emit_shell_state(&window);
            }
        })
        .build()
        .map_err(to_error_string)?;

    attach_window_state_handlers(&window);
    emit_shell_state(&window)?;
    Ok(())
}

fn bootstrap_application(app: &AppHandle) -> Result<(), String> {
    if tauri::is_dev() {
        return create_main_window(app, DEFAULT_START_URL);
    }

    let start_url = start_backend_sidecar(app)?;
    if let Err(error) = create_main_window(app, &start_url) {
        shutdown_backend_sidecar(app);
        return Err(error);
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .manage(DesktopAppState::default())
        .invoke_handler(tauri::generate_handler![
            desktop_get_shell_state,
            desktop_toggle_taskbar,
            desktop_set_titlebar_color,
            desktop_minimize_window,
            desktop_toggle_maximize_window,
            desktop_close_window,
            desktop_open_external,
        ])
        .setup(|app| {
            let app_handle = app.handle().clone();
            if let Err(error) = bootstrap_application(&app_handle) {
                let details = format!("{}\n", error);
                record_startup_failure(&app_handle, &details);
                return Err(std::io::Error::new(std::io::ErrorKind::Other, error).into());
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Tauri application");

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => {
            if let Some(window) = app_handle.get_webview_window(MAIN_WINDOW_LABEL) {
                let _ = save_legacy_window_state(&window);
            }
            shutdown_backend_sidecar(app_handle);
        }
        _ => {}
    });
}
