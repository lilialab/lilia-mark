//! 首次显示前恢复原生缩放，不经过可见窗口的动画。调用者必须在 AppKit 主线程。
use std::ffi::c_void;
use std::fs;

use tauri::{Manager, WebviewWindow};
use tauri_plugin_window_state::{AppHandleExt, StateFlags, WindowExt};

fn saved_zoom(state: &[u8], label: &str) -> Option<bool> {
    let json: serde_json::Value = serde_json::from_slice(state).ok()?;
    json.get(label)?.get("maximized")?.as_bool()
}

pub(super) fn restore(window: &WebviewWindow) -> tauri::Result<()> {
    let app = window.app_handle();
    let zoomed = app
        .path()
        .app_config_dir()
        .ok()
        .and_then(|dir| fs::read(dir.join(app.filename())).ok())
        .and_then(|data| saved_zoom(&data, window.label()));
    let flags = super::plugins::window_state_flags();
    if zoomed != Some(true) || window.is_visible()? {
        return window.restore_state(flags);
    }

    // 先恢复普通窗口的尺寸/坐标。Tao 的 maximize() 异步入队，可能在 show()
    // 之后才开始缩放；这里在隐藏窗口上同步 zoom，保留 AppKit 自带的双击还原。
    window.restore_state(StateFlags::SIZE | StateFlags::POSITION)?;
    if !window.is_maximized()? {
        let raw = window.ns_window()?;
        // SAFETY: 仅在主线程的 setup 中调用；窗口由 Tauri 持有，未跨事件保存指针。
        // NSWindow 的公开方法 - (void)zoom:(id)sender 接受 nil。
        unsafe {
            let zoom = sel_registerName(c"zoom:".as_ptr());
            zoom_window(raw, zoom, std::ptr::null_mut());
        }
    }
    window.restore_state(StateFlags::VISIBLE)
}

#[link(name = "objc")]
unsafe extern "C" {
    fn sel_registerName(name: *const std::ffi::c_char) -> *const c_void;
    #[link_name = "objc_msgSend"]
    fn zoom_window(window: *mut c_void, selector: *const c_void, sender: *mut c_void);
}

#[cfg(test)]
mod tests {
    use super::saved_zoom;

    #[test]
    fn only_restore_zoom_for_requested_window() {
        let data = br#"{"main":{"maximized":true},"other":{"maximized":false}}"#;
        assert_eq!(saved_zoom(data, "main"), Some(true));
        assert_eq!(saved_zoom(data, "other"), Some(false));
        assert_eq!(saved_zoom(data, "missing"), None);
    }

    #[test]
    fn use_plugin_on_missing_or_malformed_zoom() {
        for data in ["{}", "{", r#"{"main":{"maximized":"true"}}"#] {
            assert_eq!(saved_zoom(data.as_bytes(), "main"), None);
        }
    }
}
