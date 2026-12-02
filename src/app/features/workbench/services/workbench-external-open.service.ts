import { DestroyRef, effect, inject, Injectable } from '@angular/core';

import { onOpenFilePath, takePendingOpenPath } from '@/app/lib/tauri/fs';

import { WorkbenchIoService } from './workbench-io.service';
import { WorkbenchSessionService } from './workbench-session.service';

/**
 * 冷启动 pending + 运行中「打开方式」/二次实例。
 * 须在会话恢复完成后再听，避免与恢复 tabs 抢开。
 */
@Injectable()
export class WorkbenchExternalOpenService {
  private readonly workbenchIo = inject(WorkbenchIoService);
  private readonly workbenchSession = inject(WorkbenchSessionService);
  private readonly destroyRef = inject(DestroyRef);

  private started = false;

  constructor() {
    effect(() => {
      if (!this.workbenchSession.ready() || this.started) {
        return;
      }
      this.started = true;
      this.startListening();
    });
  }

  private startListening(): void {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void (async () => {
      const fn = await onOpenFilePath((filePath) => {
        if (!cancelled) {
          this.workbenchIo.openPath(filePath);
        }
      });
      if (cancelled) {
        fn();
        return;
      }
      unlisten = fn;

      const pending = await takePendingOpenPath();
      if (pending && !cancelled) {
        this.workbenchIo.openPath(pending);
      }
    })();

    this.destroyRef.onDestroy(() => {
      cancelled = true;
      unlisten?.();
    });
  }
}
