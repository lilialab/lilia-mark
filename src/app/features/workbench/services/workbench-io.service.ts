import { inject, Injectable, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { AppSettingsStore } from '@/app/app-settings.store';
import { supportsDocumentFormat } from '@/app/features/codemirror/extensions/format-document';
import { pickSaveTextFile, pickTextFile, writeTextFile } from '@/app/lib/tauri/fs';
import { AppToast } from '@/app/shared/ui/app-toast';
import { LARGE_DOC_MAX_LENGTH } from '@/app/utils/doc-limits';
import { errorMessage } from '@/app/utils/error-message';
import { fileName } from '@/app/utils/path';
import { tabLanguagePath } from '@/app/utils/untitled';

import { WorkbenchStore } from '../workbench.store';
import { CodemirrorHostService } from './codemirror-host.service';

/**
 * 开改存 / 格式化编排（非 Store）：文件对话框 + 写盘 + busy。
 * 与 `WorkbenchPage` 同生命周期（providers）。
 */
@Injectable()
export class WorkbenchIoService {
  private readonly workbenchStore = inject(WorkbenchStore);
  private readonly settingsStore = inject(AppSettingsStore);
  private readonly transloco = inject(TranslocoService);
  private readonly appToast = inject(AppToast);
  private readonly host = inject(CodemirrorHostService);

  private readonly formattingIds = signal(new Set<string>());
  private readonly savingIds = signal(new Set<string>());

  /** 格式化写回后钩子（如刷新预览）；由 page 注册 */
  private afterFormat: ((tabId: string) => void) | null = null;

  /* -------------------------------------------------------------------------- */
  /* Busy */
  /* -------------------------------------------------------------------------- */

  /** 注册格式化后回调 */
  setAfterFormat(handler: (tabId: string) => void): void {
    this.afterFormat = handler;
  }

  /** 该 tab 是否正在保存 / 格式化 */
  isBusy(tabId: string): boolean {
    return this.formattingIds().has(tabId) || this.savingIds().has(tabId);
  }

  /** 忙碌蒙版文案；未 busy 时为 null */
  busyMessage(tabId: string): string | null {
    if (this.formattingIds().has(tabId)) {
      return this.transloco.translate('editor.busyFormatting');
    }
    if (this.savingIds().has(tabId)) {
      return this.transloco.translate('editor.busySaving');
    }
    return null;
  }

  /* -------------------------------------------------------------------------- */
  /* Open */
  /* -------------------------------------------------------------------------- */

  async openFile(): Promise<void> {
    try {
      const path = await pickTextFile();
      if (path === null) {
        return;
      }
      this.workbenchStore.focusOrOpenPath(path);
    } catch (error) {
      this.reportOpenError(error);
    }
  }

  /** 打开路径（拖入 / 外部打开） */
  openPath(path: string): void {
    this.workbenchStore.focusOrOpenPath(path);
  }

  reportOpenError(error: unknown): void {
    this.appToast.error(
      this.transloco.translate('toast.openFailed'),
      errorMessage(error),
    );
  }

  reportOpenFailed(detailKey: 'invalidPath' | 'openWithSystemFailed'): void {
    const titleKey = detailKey === 'invalidPath' ? 'toast.cannotOpen' : 'toast.openFailed';
    this.appToast.error(
      this.transloco.translate(titleKey),
      this.transloco.translate(`toast.${detailKey}`),
    );
  }

  /* -------------------------------------------------------------------------- */
  /* Save */
  /* -------------------------------------------------------------------------- */

  async save(): Promise<void> {
    const tab = this.workbenchStore.activeTab();
    if (!tab) {
      return;
    }
    if (tab.path === null) {
      await this.saveTabAs(tab.id);
      return;
    }
    await this.saveTab(tab.id, { requireReadyError: true });
  }

  async saveAs(): Promise<void> {
    const id = this.workbenchStore.activeId();
    if (id === null) {
      return;
    }
    await this.saveTabAs(id);
  }

  /** 有路径则保存，未命名则另存为 */
  async saveTabOrAs(tabId: string): Promise<boolean> {
    const tab = this.workbenchStore.tabs().find((item) => item.id === tabId);
    if (!tab) {
      return false;
    }
    if (tab.path === null) {
      return await this.saveTabAs(tabId);
    }
    return await this.saveTab(tabId, { requireReadyError: true });
  }

  /** 退出前保存全部脏标签（含未命名）；任一取消/失败则 false */
  async saveAllDirtyTabs(): Promise<boolean> {
    const dirtyIds = this.workbenchStore.tabs().filter((tab) => tab.dirty).map((tab) => tab.id);
    for (const id of dirtyIds) {
      if (!(await this.saveTabOrAs(id))) {
        return false;
      }
    }
    return true;
  }

  /** 保存已落盘脏标签。成功 true。 */
  async saveTab(
    tabId: string,
    options?: { requireReadyError?: boolean },
  ): Promise<boolean> {
    const tab = this.workbenchStore.tabs().find((item) => item.id === tabId);
    if (!tab?.dirty || tab.path === null) {
      return true;
    }
    if (this.savingIds().has(tabId)) {
      return false;
    }

    await this.formatTabBeforeSave(tabId);

    const content = this.host.getDoc(tabId);
    if (content === null) {
      if (options?.requireReadyError) {
        this.appToast.error(
          this.transloco.translate('toast.saveFailed'),
          this.transloco.translate('toast.editorNotReady'),
        );
      }
      return false;
    }

    this.addBusy(this.savingIds, tabId);
    try {
      await writeTextFile(tab.path, content);
      this.workbenchStore.markSaved(tabId);
      return true;
    } catch (error) {
      this.appToast.error(
        this.transloco.translate('toast.saveFailed'),
        errorMessage(error),
      );
      return false;
    } finally {
      this.removeBusy(this.savingIds, tabId);
    }
  }

  /** 另存为；取消或失败 false */
  private async saveTabAs(tabId: string): Promise<boolean> {
    const tab = this.workbenchStore.tabs().find((item) => item.id === tabId);
    if (!tab) {
      return false;
    }
    if (this.savingIds().has(tabId)) {
      return false;
    }

    await this.formatTabBeforeSave(tabId);

    const content = this.host.getDoc(tabId);
    if (content === null) {
      this.appToast.error(
        this.transloco.translate('toast.saveFailed'),
        this.transloco.translate('toast.editorNotReady'),
      );
      return false;
    }

    this.addBusy(this.savingIds, tabId);
    const defaultName = tab.path === null
      ? `${this.transloco.translate('editor.untitled')}.${tab.untitledExt}`
      : fileName(tab.path);
    try {
      const path = await pickSaveTextFile(defaultName);
      if (path === null) {
        return false;
      }
      await writeTextFile(path, content);
      this.workbenchStore.promotePath(tabId, path);
      return true;
    } catch (error) {
      this.appToast.error(
        this.transloco.translate('toast.saveFailed'),
        errorMessage(error),
      );
      return false;
    } finally {
      this.removeBusy(this.savingIds, tabId);
    }
  }

  /* -------------------------------------------------------------------------- */
  /* Format */
  /* -------------------------------------------------------------------------- */

  /** Shift+Alt+F：活跃 tab 整篇格式化 */
  async formatActiveDocument(): Promise<void> {
    const tab = this.workbenchStore.activeTab();
    if (!tab) {
      return;
    }
    const tabId = tab.id;
    if (this.formattingIds().has(tabId)) {
      return;
    }
    const languagePath = tabLanguagePath(tab);
    if (!supportsDocumentFormat(languagePath)) {
      this.appToast.error(this.transloco.translate('toast.formatUnsupported'));
      return;
    }
    const indentSize = this.settingsStore.indentSize();
    this.addBusy(this.formattingIds, tabId);
    try {
      const result = await this.host.formatDocument(tabId, languagePath, indentSize);
      if (result === null) {
        this.appToast.error(
          this.transloco.translate('toast.formatFailed'),
          this.transloco.translate('toast.editorNotReady'),
        );
        return;
      }
      this.afterFormat?.(tabId);
    } catch (error) {
      this.appToast.error(
        this.transloco.translate('toast.formatFailed'),
        errorMessage(error),
      );
    } finally {
      this.removeBusy(this.formattingIds, tabId);
    }
  }

  /** 设置开启且体积未超限时，保存前格式化；失败只报错，仍继续存 */
  private async formatTabBeforeSave(tabId: string): Promise<void> {
    if (this.formattingIds().has(tabId)) {
      return;
    }
    const tab = this.workbenchStore.tabs().find((item) => item.id === tabId);
    if (!tab) {
      return;
    }
    const settings = this.settingsStore.settings();
    if (!settings?.formatOnSave) {
      return;
    }
    const languagePath = tabLanguagePath(tab);
    if (!supportsDocumentFormat(languagePath)) {
      return;
    }
    const doc = this.host.getDoc(tabId);
    if (doc === null || doc.length > LARGE_DOC_MAX_LENGTH) {
      return;
    }

    this.addBusy(this.formattingIds, tabId);
    try {
      await this.host.formatDocument(tabId, languagePath, settings.indentSize);
      this.afterFormat?.(tabId);
    } catch (error) {
      this.appToast.error(
        this.transloco.translate('toast.formatFailed'),
        errorMessage(error),
      );
    } finally {
      this.removeBusy(this.formattingIds, tabId);
    }
  }

  private addBusy(target: typeof this.savingIds, tabId: string): void {
    const next = new Set(target());
    next.add(tabId);
    target.set(next);
  }

  private removeBusy(target: typeof this.savingIds, tabId: string): void {
    const next = new Set(target());
    next.delete(tabId);
    target.set(next);
  }
}
