import { getVersion } from '@tauri-apps/api/app';

/** 读取应用版本号（来自 tauri.conf.json） */
export function getAppVersion(): Promise<string> {
  return getVersion();
}
