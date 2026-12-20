import { DestroyRef, inject, Injectable } from '@angular/core';

import { AppEnvStore } from '@/app/app-env.store';
import type { NativeMenuAction } from '@/app/lib/tauri/native-menu';
import { onNativeMenuAction } from '@/app/lib/tauri/native-menu';
import { AppPlatform } from '@/app/types/app-env';

import { WorkbenchStore } from '../workbench.store';
import { WorkbenchIoService } from './workbench-io.service';

/**
 * macOS 原生 File 菜单动作：复用到 Store / IO。
 * 与 `WorkbenchPage` 同生命周期；非 macOS 平台不接线。
 */
@Injectable()
export class WorkbenchNativeMenuService {
  private readonly appEnvStore = inject(AppEnvStore);
  private readonly workbenchStore = inject(WorkbenchStore);
  private readonly workbenchIo = inject(WorkbenchIoService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    if (this.appEnvStore.platform() !== AppPlatform.Mac) {
      return;
    }
    this.listenActions();
  }

  private listenActions(): void {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void (async () => {
      const fn = await onNativeMenuAction((action) => {
        if (!cancelled) {
          this.dispatch(action);
        }
      });
      if (cancelled) {
        fn();
        return;
      }
      unlisten = fn;
    })();

    this.destroyRef.onDestroy(() => {
      cancelled = true;
      unlisten?.();
    });
  }

  private dispatch(action: NativeMenuAction): void {
    switch (action) {
      case 'new':
        this.workbenchStore.newUntitled();
        break;
      case 'open':
        void this.workbenchIo.openFile();
        break;
      case 'save':
        void this.workbenchIo.save();
        break;
      case 'save-as':
        void this.workbenchIo.saveAs();
        break;
    }
  }
}
