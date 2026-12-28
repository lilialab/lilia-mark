//! 冷启动：预注入设置/会话并建主窗；记下待打开路径；运行期 Ready / 系统 Opened。

use serde::Serialize;
use tauri::{App, AppHandle, Manager, RunEvent, WebviewWindowBuilder};

use super::startup_timing::mark_window_visible;

#[derive(Serialize)]
struct BootPayload<S, E> {
    settings: Option<S>,
    session: Option<E>,
}

fn build_boot_script(app: &AppHandle) -> String {
    let payload = BootPayload {
        settings: crate::settings::load_app_settings(app.clone()).ok(),
        session: crate::session::load_editor_session(app.clone()).ok(),
    };
    match serde_json::to_string(&payload) {
        Ok(json) => format!("window.__LILIA_BOOT__={json};"),
        Err(_) => String::new(),
    }
}

/// setup：预注入首屏数据并建窗；Win/Linux 冷启动参数写入待打开路径。
pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    if app.get_webview_window("main").is_none()
        && let Some(window_config) = app.config().app.windows.first()
    {
        let boot_script = build_boot_script(app.handle());
        let mut builder = WebviewWindowBuilder::from_config(app.handle(), window_config)?;
        if !boot_script.is_empty() {
            builder = builder.initialization_script(&boot_script);
        }
        builder.build()?;
    }

    #[cfg(any(windows, target_os = "linux"))]
    {
        use super::open_file::{paths_from_args, PendingOpenPath};

        if let Some(path) = paths_from_args(std::env::args()).into_iter().next() {
            app.state::<PendingOpenPath>()
                .set(path.to_string_lossy().into_owned());
        }
    }

    Ok(())
}

/// 应用事件循环：窗口可见计时；Apple 平台处理 Opened URL。
pub fn on_run_event(app: &AppHandle, event: RunEvent) {
    if let RunEvent::Ready = &event {
        mark_window_visible(app);
    }

    #[cfg(any(target_os = "macos", target_os = "ios"))]
    if let RunEvent::Opened { urls } = event {
        use super::open_file::open_path_in_running_app;

        if let Some(path) = urls
            .into_iter()
            .filter_map(|url| url.to_file_path().ok())
            .next()
        {
            open_path_in_running_app(app, path);
        }
    }
}
