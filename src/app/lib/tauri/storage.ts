import { invoke } from '@tauri-apps/api/core';

import type { AppSettings } from '@/app/types/app-settings';
import type { EditorSession } from '@/app/types/editor-session';

interface BootPayload {
  settings?: AppSettings;
  session?: EditorSession;
}

interface BootWindow extends Window {
  __LILIA_BOOT__?: BootPayload;
}

/** 取出并消费原生建窗时预注入的初始设置（无则返回 null） */
export function takeBootAppSettings(): AppSettings | null {
  const boot = (window as BootWindow).__LILIA_BOOT__;
  const settings = boot?.settings ?? null;
  if (boot && settings !== null) {
    boot.settings = undefined;
  }
  return settings;
}

/** 取出并消费原生建窗时预注入的初始会话（无则返回 null） */
export function takeBootEditorSession(): EditorSession | null {
  const boot = (window as BootWindow).__LILIA_BOOT__;
  const session = boot?.session ?? null;
  if (boot && session !== null) {
    boot.session = undefined;
  }
  return session;
}

/** 读取编辑器会话；无文件或坏数据时为空会话 */
export async function loadEditorSession(): Promise<EditorSession> {
  return takeBootEditorSession() ?? invoke<EditorSession>('load_editor_session');
}

/** 将编辑器会话写入应用数据目录 */
export async function saveEditorSession(session: EditorSession): Promise<void> {
  await invoke('save_editor_session', { session });
}

/** 读取应用设置；Rust 侧缺字段与默认合并并按需回写 */
export async function loadAppSettings(): Promise<AppSettings> {
  return takeBootAppSettings() ?? invoke<AppSettings>('load_app_settings');
}

/** 将应用设置写入应用配置目录（app_config_dir） */
export async function saveAppSettings(settings: AppSettings): Promise<void> {
  await invoke('save_app_settings', { settings });
}

/** 内置默认设置（不读写磁盘） */
export async function defaultAppSettings(): Promise<AppSettings> {
  return invoke<AppSettings>('default_app_settings');
}
