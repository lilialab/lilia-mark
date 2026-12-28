//! 设置持久化：`settings.json` 读写与缺省合并。

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

const SETTINGS_FILE: &str = "settings.json";

/// 应用设置。加载时：磁盘有的字段保留，缺的用 `Default` 补齐并写回完整 JSON；
/// 无文件或坏 JSON 则整份默认后写回。
#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub font_family: String,
    pub font_size: u32,
    /// 空格缩进宽度（仅 2 或 4）
    pub indent_size: u32,
    pub format_on_save: bool,
    /// 窗口失焦时自动保存已落盘脏标签；超大文档与未命名跳过
    pub save_on_blur: bool,
    /// 未命名文件类型弹框词表（默认见 `default_settings.json`；加载不做逐项校验）
    pub untitled_extensions: Vec<String>,
    /// 界面语言：system / zh / en
    pub locale: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        serde_json::from_str(include_str!("default_settings.json"))
            .expect("default_settings.json must deserialize to AppSettings")
    }
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    Ok(dir.join(SETTINGS_FILE))
}

/// 合法 JSON 对象 → (与默认合并后的设置, 是否需要回写补齐/清理字段)；
/// 语法坏 / 非对象 / 字段类型不对 → None。
fn parse_settings_entry(text: &str) -> Option<(AppSettings, bool)> {
    let parsed: serde_json::Value = serde_json::from_str(text).ok()?;
    let obj = parsed.as_object()?;
    let mut merged = serde_json::to_value(AppSettings::default()).ok()?;
    let merged_obj = merged.as_object_mut()?;
    let has_exact_keys =
        obj.len() == merged_obj.len() && merged_obj.keys().all(|key| obj.contains_key(key));
    for (key, value) in obj {
        merged_obj.insert(key.clone(), value.clone());
    }
    let settings = serde_json::from_value(merged).ok()?;
    Some((settings, !has_exact_keys))
}

#[cfg(test)]
fn parse_settings_json(text: &str) -> Option<AppSettings> {
    parse_settings_entry(text).map(|(settings, _)| settings)
}

fn write_settings_file(path: &Path, settings: &AppSettings) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let text = serde_json::to_string_pretty(settings).map_err(|error| error.to_string())?;
    fs::write(path, text).map_err(|error| error.to_string())
}

fn load_from_path(path: &Path) -> Result<AppSettings, String> {
    let (settings, needs_write) = match fs::read_to_string(path) {
        Ok(text) => parse_settings_entry(&text).unwrap_or_else(|| (AppSettings::default(), true)),
        Err(_) => (AppSettings::default(), true),
    };
    if needs_write {
        write_settings_file(path, &settings)?;
    }
    Ok(settings)
}

/// 读取设置；仅当无文件、坏 JSON 或缺省字段变化时才回写磁盘。
pub(crate) fn load(app: AppHandle) -> Result<AppSettings, String> {
    load_from_path(&settings_path(&app)?)
}

/// 将设置写入应用配置目录。
pub(crate) fn save(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    write_settings_file(&settings_path(&app)?, &settings)
}

/// 内置默认设置（`default_settings.json`），不读写磁盘。
pub(crate) fn defaults() -> AppSettings {
    AppSettings::default()
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    use super::{load_from_path, parse_settings_json, AppSettings};

    #[test]
    fn parse_valid_settings() {
        let json = r#"{"fontFamily":"Consolas, monospace","fontSize":18,"indentSize":4,"formatOnSave":true,"locale":"zh"}"#;
        assert_eq!(
            parse_settings_json(json),
            Some(AppSettings {
                font_family: "Consolas, monospace".into(),
                font_size: 18,
                indent_size: 4,
                format_on_save: true,
                save_on_blur: true,
                untitled_extensions: AppSettings::default().untitled_extensions,
                locale: "zh".into(),
            })
        );
    }

    #[test]
    fn missing_fields_merge_defaults() {
        let json = r#"{"fontFamily":"Consolas, monospace","fontSize":18,"indentSize":2,"locale":"zh"}"#;
        assert_eq!(
            parse_settings_json(json),
            Some(AppSettings {
                font_family: "Consolas, monospace".into(),
                font_size: 18,
                indent_size: 2,
                format_on_save: false,
                save_on_blur: true,
                untitled_extensions: AppSettings::default().untitled_extensions,
                locale: "zh".into(),
            })
        );

        let partial = parse_settings_json(r#"{"fontSize":20}"#).expect("partial should merge");
        assert_eq!(partial.font_size, 20);
        assert_eq!(partial.indent_size, AppSettings::default().indent_size);
        assert_eq!(partial.font_family, AppSettings::default().font_family);
        assert_eq!(
            partial.untitled_extensions,
            AppSettings::default().untitled_extensions
        );
        assert!(!partial.format_on_save);
        assert!(partial.save_on_blur);
    }

    #[test]
    fn keeps_custom_untitled_extensions() {
        let json = r#"{"untitledExtensions":["rs","toml"]}"#;
        let parsed = parse_settings_json(json).expect("merge");
        assert_eq!(parsed.untitled_extensions, vec!["rs".to_string(), "toml".to_string()]);
    }

    #[test]
    fn parse_invalid_is_none() {
        assert_eq!(parse_settings_json(""), None);
        assert_eq!(parse_settings_json("{"), None);
        assert_eq!(parse_settings_json("null"), None);
        assert_eq!(parse_settings_json(r#"{"fontSize":"x"}"#), None);
    }

    #[test]
    fn default_settings_are_usable() {
        let defaults = AppSettings::default();
        assert_eq!(defaults.font_size, 16);
        assert_eq!(defaults.indent_size, 2);
        assert_eq!(defaults.locale, "system");
        assert!(!defaults.format_on_save);
        assert!(defaults.save_on_blur);
        assert!(!defaults.font_family.is_empty());
        assert!(defaults.untitled_extensions.iter().any(|ext| ext == "md"));
    }

    #[test]
    fn load_from_path_skips_rewrite_when_complete() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("lilia-mark-settings-test-{nanos}"));
        let path = dir.join("settings.json");

        // Missing file -> writes default once
        let first = load_from_path(&path).expect("initial load");
        assert_eq!(first, AppSettings::default());
        let compact = serde_json::to_string(&first).expect("compact json");
        fs::write(&path, &compact).expect("write compact complete settings");

        // Complete valid JSON -> loads without rewriting pretty JSON
        let loaded = load_from_path(&path).expect("second load");
        assert_eq!(loaded, first);
        assert_eq!(fs::read_to_string(&path).expect("read after load"), compact);

        // Partial JSON -> merges defaults and writes back complete JSON
        fs::write(&path, r#"{"fontSize":20}"#).expect("write partial settings");
        let merged = load_from_path(&path).expect("merged load");
        assert_eq!(merged.font_size, 20);
        assert!(fs::read_to_string(&path)
            .expect("rewritten file")
            .contains("indentSize"));

        let _ = fs::remove_dir_all(&dir);
    }
}
