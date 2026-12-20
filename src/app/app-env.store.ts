import { signalStore, withState } from '@ngrx/signals';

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

/** 壳层运行环境：当前平台（用于原生菜单分支与快捷键文案）。 */
export const AppEnvStore = signalStore(
  { providedIn: 'root' },
  withState<{ platform: AppPlatform }>({
    platform: detectPlatform(),
  }),
);
