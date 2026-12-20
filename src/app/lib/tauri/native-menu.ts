import { listen } from '@tauri-apps/api/event';

/** macOS 原生菜单动作（与 Rust `native-menu` 事件 payload 对应） */
export type NativeMenuAction = 'new' | 'open' | 'save' | 'save-as';

/** 监听 macOS 原生菜单动作 */
export function onNativeMenuAction(handler: (action: NativeMenuAction) => void) {
  return listen<NativeMenuAction>('native-menu', (event) => {
    handler(event.payload);
  });
}
