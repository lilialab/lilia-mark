import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { AppEnvStore } from '@/app/app-env.store';
import { type AppUpdateResult, checkAppUpdate } from '@/app/lib/app-update';
import { openExternalUrl } from '@/app/lib/tauri/opener';
import { AppToast } from '@/app/shared/ui/app-toast';

const AUTO_CHECK_DELAY_MS = 2500;

export interface AvailableAppUpdate {
  latestVersion: string;
  releaseUrl: string;
}

/**
 * 启动后自动检查更新；菜单可手动检查。
 * 有新版本时点亮菜单角标；自动检查失败静默。与 `WorkbenchPage` 同生命周期。
 */
@Injectable()
export class AppUpdateCheckService {
  private readonly appEnvStore = inject(AppEnvStore);
  private readonly appToast = inject(AppToast);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private autoStarted = false;

  /** 已知可用更新；有值时菜单按钮显示角标 */
  readonly available = signal<AvailableAppUpdate | null>(null);

  /** 在编辑页构造时调用一次，启动延迟自动检查 */
  startAutoCheck(): void {
    if (this.autoStarted) {
      return;
    }
    this.autoStarted = true;
    const timer = window.setTimeout(() => {
      void this.checkAuto();
    }, AUTO_CHECK_DELAY_MS);
    this.destroyRef.onDestroy(() => {
      window.clearTimeout(timer);
    });
  }

  /** 手动检查：只查版本并同步角标；已最新 / 失败用 toast */
  checkForUpdates(): void {
    void this.checkManual();
  }

  /** 打开已知新版本的下载页（无可用更新时为空操作） */
  openAvailableUpdate(): void {
    const pending = this.available();
    if (pending === null) {
      return;
    }
    void openExternalUrl(pending.releaseUrl);
  }

  /** 自动检查：只同步角标，失败静默 */
  private async checkAuto(): Promise<void> {
    this.syncAvailable(await this.queryUpdate());
  }

  /** 手动检查：同步角标；已最新 / 失败 toast（有更新只点亮角标） */
  private async checkManual(): Promise<void> {
    const result = await this.queryUpdate();
    this.syncAvailable(result);

    if (result.status === 'update-available') {
      return;
    }

    if (result.status === 'up-to-date') {
      this.appToast.success(
        this.transloco.translate('toast.updateUpToDate', {
          version: result.currentVersion,
        }),
      );
      return;
    }

    this.appToast.error(
      this.transloco.translate('toast.updateCheckFailed'),
      result.reason,
    );
  }

  private async queryUpdate(): Promise<AppUpdateResult> {
    const currentVersion = await this.appEnvStore.loadVersion();
    if (currentVersion === null) {
      return { status: 'unavailable', reason: 'version unavailable' };
    }
    return checkAppUpdate(currentVersion);
  }

  /** 有更新 → 点亮角标；已最新 → 清掉；不可用则不动 */
  private syncAvailable(result: AppUpdateResult): void {
    if (result.status === 'update-available') {
      this.available.set({
        latestVersion: result.latestVersion,
        releaseUrl: result.releaseUrl,
      });
      return;
    }
    if (result.status === 'up-to-date') {
      this.available.set(null);
    }
  }
}
