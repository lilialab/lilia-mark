import { inject, Injectable, signal, type WritableSignal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { AppSettingsStore } from '@/app/app-settings.store';
import { supportsDocumentFormat } from '@/app/features/codemirror/extensions/format-document';
import { pickSaveTextFile, pickTextFile, writeTextFile } from '@/app/lib/tauri/fs';
import { revealInFileManager } from '@/app/lib/tauri/opener';
import { AppToast } from '@/app/shared/ui/app-toast';
import type { IndentSize } from '@/app/types/app-settings';
import type { EditorTab } from '@/app/types/editor-tab';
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
  /* Busy                                                                       */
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
  /* Open                                                                       */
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

  reportOpenFailed(
    detailKey: 'invalidPath' | 'openWithSystemFailed' | 'revealInFolderFailed',
  ): void {
    const titleKey = detailKey === 'invalidPath' ? 'toast.cannotOpen' : 'toast.openFailed';
    this.appToast.error(
      this.transloco.translate(titleKey),
      this.transloco.translate(`toast.${detailKey}`),
    );
  }

  /** 在系统文件管理器中打开指定标签的所在目录 */
  async revealTabInFolder(tabId: string): Promise<void> {
    const tab = this.findTab(tabId);
    if (!tab || tab.path === null) {
      return;
    }
    const ok = await revealInFileManager(tab.path);
    if (!ok) {
      this.reportOpenFailed('revealInFolderFailed');
    }
  }

  /* -------------------------------------------------------------------------- */
  /* Save                                                                       */
  /* -------------------------------------------------------------------------- */

  async save(): Promise<void> {
    const id = this.workbenchStore.activeId();
    if (id === null) {
      return;
    }
    await this.saveTabOrAs(id);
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
    const tab = this.findTab(tabId);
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
    const tab = this.findTab(tabId);
    if (!tab?.dirty || tab.path === null) {
      return true;
    }
    if (this.savingIds().has(tabId)) {
      return false;
    }

    const content = await this.prepareSaveContent(tabId, options?.requireReadyError === true);
    if (content === null) {
      return false;
    }

    const targetPath = tab.path;
    return await this.writeWithSaveBusy(tabId, async () => {
      await writeTextFile(targetPath, content);
      this.workbenchStore.markSaved(tabId);
      return true;
    });
  }

  /** 另存为；取消或失败 false */
  private async saveTabAs(tabId: string): Promise<boolean> {
    const tab = this.findTab(tabId);
    if (!tab || this.savingIds().has(tabId)) {
      return false;
    }

    const content = await this.prepareSaveContent(tabId, true);
    if (content === null) {
      return false;
    }

    const defaultName = tab.path === null
      ? `${this.transloco.translate('editor.untitled')}.${tab.untitledExt}`
      : fileName(tab.path);

    return await this.writeWithSaveBusy(tabId, async () => {
      const path = await pickSaveTextFile(defaultName);
      if (path === null) {
        return false;
      }
      await writeTextFile(path, content);
      this.workbenchStore.promotePath(tabId, path);
      return true;
    });
  }

  /** 保存前格式化并读取正文；未就绪按需报错，返回 null 表示中止 */
  private async prepareSaveContent(
    tabId: string,
    reportNotReady: boolean,
  ): Promise<string | null> {
    await this.formatTabBeforeSave(tabId);
    const content = this.host.getDoc(tabId);
    if (content !== null) {
      return content;
    }
    if (reportNotReady) {
      this.appToast.error(
        this.transloco.translate('toast.saveFailed'),
        this.transloco.translate('toast.editorNotReady'),
      );
    }
    return null;
  }

  /** 占住 savingIds 写盘；写盘或选路径异常时统一 toast 并返回 false */
  private async writeWithSaveBusy(
    tabId: string,
    write: () => Promise<boolean>,
  ): Promise<boolean> {
    return await this.runWithBusy(this.savingIds, tabId, async () => {
      try {
        return await write();
      } catch (error) {
        this.appToast.error(
          this.transloco.translate('toast.saveFailed'),
          errorMessage(error),
        );
        return false;
      }
    });
  }

  /* -------------------------------------------------------------------------- */
  /* Format                                                                     */
  /* -------------------------------------------------------------------------- */

  /** Shift+Alt+F：活跃 tab 整篇格式化 */
  async formatActiveDocument(): Promise<void> {
    const id = this.workbenchStore.activeId();
    if (id === null) {
      return;
    }
    await this.formatTab(id);
  }

  /** 对指定 tab 执行整篇格式化（标签右键 / 快捷键共用） */
  async formatTab(tabId: string): Promise<void> {
    const tab = this.findTab(tabId);
    if (!tab || this.formattingIds().has(tab.id)) {
      return;
    }
    const languagePath = tabLanguagePath(tab);
    if (!supportsDocumentFormat(languagePath)) {
      this.appToast.error(this.transloco.translate('toast.formatUnsupported'));
      return;
    }
    if (!tab.mounted) {
      this.workbenchStore.mountTab(tab.id);
      await this.host.waitForEditor(tab.id);
    }
    await this.runFormat(tab.id, languagePath, this.settingsStore.indentSize(), true);
  }

  /** 设置开启且体积未超限时，保存前格式化；失败只报错，仍继续存 */
  private async formatTabBeforeSave(tabId: string): Promise<void> {
    if (this.formattingIds().has(tabId)) {
      return;
    }
    const tab = this.findTab(tabId);
    const settings = this.settingsStore.settings();
    if (!tab || !settings?.formatOnSave) {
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
    await this.runFormat(tabId, languagePath, settings.indentSize, false);
  }

  private async runFormat(
    tabId: string,
    languagePath: string,
    indentSize: IndentSize,
    reportNotReady: boolean,
  ): Promise<void> {
    await this.runWithBusy(this.formattingIds, tabId, async () => {
      try {
        const result = await this.host.formatDocument(tabId, languagePath, indentSize);
        if (result === null) {
          if (reportNotReady) {
            this.appToast.error(
              this.transloco.translate('toast.formatFailed'),
              this.transloco.translate('toast.editorNotReady'),
            );
          }
          return;
        }
        this.afterFormat?.(tabId);
      } catch (error) {
        this.appToast.error(
          this.transloco.translate('toast.formatFailed'),
          errorMessage(error),
        );
      }
    });
  }

  /* -------------------------------------------------------------------------- */
  /* Helpers                                                                    */
  /* -------------------------------------------------------------------------- */

  private findTab(tabId: string): EditorTab | undefined {
    return this.workbenchStore.tabs().find((item) => item.id === tabId);
  }

  private async runWithBusy<T>(
    target: WritableSignal<Set<string>>,
    tabId: string,
    task: () => Promise<T>,
  ): Promise<T> {
    this.setBusy(target, tabId, true);
    try {
      return await task();
    } finally {
      this.setBusy(target, tabId, false);
    }
  }

  private setBusy(
    target: WritableSignal<Set<string>>,
    tabId: string,
    busy: boolean,
  ): void {
    const next = new Set(target());
    if (busy) {
      next.add(tabId);
    } else {
      next.delete(tabId);
    }
    target.set(next);
  }
}
