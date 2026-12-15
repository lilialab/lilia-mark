import { DestroyRef, inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { destroyCurrentWindow, onWindowCloseRequested } from '@/app/lib/tauri/fs';
import { fileName } from '@/app/utils/path';

import { WorkbenchStore } from '../workbench.store';
import { ConfirmDialogService } from './confirm-dialog.service';
import { WorkbenchIoService } from './workbench-io.service';

/**
 * 关闭编排：关标签 / 关窗口；有脏则确认，可选先保存。
 */
@Injectable()
export class WorkbenchCloseService {
  private readonly workbenchStore = inject(WorkbenchStore);
  private readonly workbenchIo = inject(WorkbenchIoService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const ready = onWindowCloseRequested(async (event) => {
      const dirtyCount = this.workbenchStore.tabs().filter((tab) => tab.dirty).length;
      if (dirtyCount === 0) {
        return;
      }
      event.preventDefault();
      const shouldClose = await this.decideWindowClose(dirtyCount);
      if (shouldClose) {
        await destroyCurrentWindow();
      }
    });
    this.destroyRef.onDestroy(() => {
      void ready.then((unlisten) => unlisten());
    });
  }

  /** 关活跃标签（含脏确认） */
  async closeActiveTab(): Promise<void> {
    const id = this.workbenchStore.activeId();
    if (id === null) {
      return;
    }
    await this.closeTab(id);
  }

  /** 关指定标签：脏则确认 → 可选保存 → Store.closeTab */
  async closeTab(id: string): Promise<void> {
    const tab = this.workbenchStore.tabs().find((item) => item.id === id);
    if (!tab) {
      return;
    }
    if (tab.dirty) {
      const title = tab.path === null
        ? `${this.transloco.translate('editor.untitled')}.${tab.untitledExt}`
        : fileName(tab.path);
      const result = await this.confirmDialog.confirm({
        message: this.transloco.translate('dialog.discardChanges', { title }),
        primaryLabel: this.transloco.translate('dialog.save'),
        secondaryLabel: this.transloco.translate('dialog.discard'),
      });
      if (result === 'cancel') {
        return;
      }
      if (result === 'primary' && !(await this.workbenchIo.saveTabOrAs(id))) {
        return;
      }
    }
    this.workbenchStore.closeTab(id);
  }

  private async decideWindowClose(count: number): Promise<boolean> {
    const result = await this.confirmDialog.confirm({
      message: this.transloco.translate('dialog.discardUnsavedTabs', { count }),
      primaryLabel: this.transloco.translate('dialog.save'),
      secondaryLabel: this.transloco.translate('dialog.discard'),
    });
    if (result === 'cancel') {
      return false;
    }
    if (result === 'secondary') {
      return true;
    }
    return await this.workbenchIo.saveAllDirtyTabs();
  }
}
