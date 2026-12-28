import {
  type ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideTransloco } from '@jsverse/transloco';

import { AppSettingsStore } from './app-settings.store';
import { resolveLocale } from './i18n/resolve-locale';
import { TranslocoInlineLoader } from './i18n/transloco-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideTransloco({
      config: {
        availableLangs: ['zh', 'en'],
        defaultLang: resolveLocale('system', navigator.language),
        fallbackLang: 'en',
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: TranslocoInlineLoader,
    }),
    provideAppInitializer(() => inject(AppSettingsStore).load()),
  ],
};
