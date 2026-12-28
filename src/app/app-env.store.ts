import { patchState, signalStore, withHooks, withMethods, withState } from '@ngrx/signals';

import { getAppVersion } from '@/app/lib/tauri/app';
import { AppPlatform } from '@/app/types/app-env';

function detectPlatform(): AppPlatform {
  if (/Mac/i.test(navigator.userAgent)) {
    return AppPlatform.Mac;
  }
  if (/Win/i.test(navigator.userAgent)) {
    return AppPlatform.Win;
  }
  return AppPlatform.Linux;
}

/** 壳层运行环境：当前平台与应用版本。 */
export const AppEnvStore = signalStore(
  { providedIn: 'root' },
  withState<{ platform: AppPlatform; version: string | null }>({
    platform: detectPlatform(),
    version: null,
  }),
  withMethods((store) => ({
    /** 读取应用版本号；已读或失败时不重复请求 */
    async loadVersion(): Promise<string | null> {
      const loaded = store.version();
      if (loaded !== null) {
        return loaded;
      }
      try {
        const version = await getAppVersion();
        patchState(store, { version });
        return version;
      } catch {
        return null;
      }
    },
  })),
  withHooks({
    onInit(store) {
      void store.loadVersion();
    },
  }),
);
