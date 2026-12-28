import { DestroyRef, effect, inject, Injectable } from '@angular/core';

import { onDiskFileChanged, syncWatchedFiles } from '@/app/lib/tauri/fs';

import { WorkbenchStore } from '../workbench.store';
import { WorkbenchSessionService } from './workbench-session.service';

/**
 * 磁盘监听编排（非 Store）：同步已打开且已挂载路径 + 变更打标。
 * 自写抑制在 Rust；与 `WorkbenchPage` 同生命周期（providers）。
 */
@Injectable()
export class WorkbenchDiskWatchService {
  private readonly workbenchStore = inject(WorkbenchStore);
  private readonly workbenchSession = inject(WorkbenchSessionService);
  private readonly destroyRef = inject(DestroyRef);
  private lastSynced: readonly string[] | null = null;

  constructor() {
    this.syncPathsOnTabsChange();
    this.listenDiskChanges();
  }

  /** 已挂载且已落盘 tab 路径变化时同步 Rust 监听表 */
  private syncPathsOnTabsChange(): void {
    effect(() => {
      if (!this.workbenchSession.ready()) {
        return;
      }
      const paths = this.workbenchStore
        .tabs()
        .filter((tab) => tab.mounted && tab.path !== null)
        .map((tab) => tab.path as string);
      if (
        this.lastSynced !== null
        && this.lastSynced.length === paths.length
        && this.lastSynced.every((path, index) => path === paths[index])
      ) {
        return;
      }
      this.lastSynced = paths;
      void syncWatchedFiles(paths);
    });
  }

  private listenDiskChanges(): void {
    let cleaned = false;
    let unlisten: (() => void) | undefined;
    void onDiskFileChanged((payload) => {
      this.workbenchStore.applyDiskChange(payload.path, payload.kind);
    }).then((fn) => {
      if (cleaned) {
        fn();
        return;
      }
      unlisten = fn;
    });
    this.destroyRef.onDestroy(() => {
      cleaned = true;
      unlisten?.();
    });
  }
}
