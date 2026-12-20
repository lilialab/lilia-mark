//! macOS 原生 File 菜单：最小集合与菜单动作事件转发。

use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, Wry};

const EVENT: &str = "native-menu";
const NEW_ID: &str = "file-new";
const OPEN_ID: &str = "file-open";
const SAVE_ID: &str = "file-save";
const SAVE_AS_ID: &str = "file-save-as";

pub(crate) fn build(handle: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(handle)?;
    let file = menu
        .items()?
        .into_iter()
        .find_map(|item| match item {
            MenuItemKind::Submenu(sub) if sub.text().is_ok_and(|text| text == "File") => {
                Some(sub)
            }
            _ => None,
        })
        .expect("default macOS menu has no File submenu");

    let new_item = MenuItem::with_id(handle, NEW_ID, "New", true, Some("CmdOrCtrl+N"))?;
    let open_item = MenuItem::with_id(handle, OPEN_ID, "Open", true, Some("CmdOrCtrl+O"))?;
    let save_item = MenuItem::with_id(handle, SAVE_ID, "Save", true, Some("CmdOrCtrl+S"))?;
    let save_as_item = MenuItem::with_id(
        handle,
        SAVE_AS_ID,
        "Save As…",
        true,
        Some("CmdOrCtrl+Shift+S"),
    )?;
    let separator_before_save = PredefinedMenuItem::separator(handle)?;
    let separator_before_close = PredefinedMenuItem::separator(handle)?;

    file.prepend_items(&[
        &new_item,
        &open_item,
        &separator_before_save,
        &save_item,
        &save_as_item,
        &separator_before_close,
    ])?;
    Ok(menu)
}

pub(crate) fn handle_event(app: &AppHandle, event: MenuEvent) {
    let action = match event.id().as_ref() {
        NEW_ID => "new",
        OPEN_ID => "open",
        SAVE_ID => "save",
        SAVE_AS_ID => "save-as",
        _ => return,
    };
    let _ = app.emit(EVENT, action);
}
