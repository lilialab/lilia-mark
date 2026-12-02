import {
  afterNextRender,
  Component,
  effect,
  inject,
  Injector,
  signal,
  viewChildren,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { AppSettingsStore } from '@/app/app-settings.store';
import { CodemirrorEditor } from '@/app/features/codemirror/codemirror';
import { PreviewOverlay } from '@/app/features/preview/preview-overlay';
import { openLocalPath } from '@/app/lib/tauri/opener';
import { ConfirmDialog } from '@/app/shared/ui/confirm-dialog';
import type { EditorTab } from '@/app/types/editor-tab';
import type { EditorCaretStatus } from '@/app/utils/editor-status';
import { fileName } from '@/app/utils/path';
import { sniffUntitledExt } from '@/app/utils/sniff-untitled-ext';
import { markStartupUiReady } from '@/app/utils/startup-timing';
import { tabLanguagePath } from '@/app/utils/untitled';

import { AppMenu } from './components/app-menu/app-menu';
import { DiskChangeBanner } from './components/disk-change-banner/disk-change-banner';
import { EditorStatusBar } from './components/editor-status-bar/editor-status-bar';
import { EditorTabBar } from './components/editor-tab-bar/editor-tab-bar';
import { FileDragOverlay } from './components/file-drag-overlay/file-drag-overlay';
import { MarkdownCheatSheetOverlay } from './components/markdown-cheat-sheet-overlay/markdown-cheat-sheet-overlay';
import { SettingsOverlay } from './components/settings-overlay/settings-overlay';
import { ShortcutsOverlay } from './components/shortcuts-overlay/shortcuts-overlay';
import { StartupTimingOverlay } from './components/startup-timing-overlay/startup-timing-overlay';
import { AppUpdateCheckService } from './services/app-update-check.service';
import { CodemirrorHostService } from './services/codemirror-host.service';
import { ConfirmDialogService } from './services/confirm-dialog.service';
import { WorkbenchBlockBrowserShortcutsService } from './services/workbench-block-browser-shortcuts.service';
import { WorkbenchDiskWatchService } from './services/workbench-disk-watch.service';
import { WorkbenchExternalOpenService } from './services/workbench-external-open.service';
import { WorkbenchFileDragService } from './services/workbench-file-drag.service';
import { WorkbenchHotkeysService } from './services/workbench-hotkeys.service';
import { WorkbenchIoService } from './services/workbench-io.service';
import { WorkbenchSaveOnBlurService } from './services/workbench-save-on-blur.service';
import { WorkbenchSessionService } from './services/workbench-session.service';
import { WorkbenchUnsavedCloseService } from './services/workbench-unsaved-close.service';
import { WorkbenchStore } from './workbench.store';

/** 编辑页壳：接线 Store / 会话与 IO 服务 / 预览；会话状态在 WorkbenchStore。 */
@Component({
  selector: 'app-workbench-page',
  providers: [
    WorkbenchStore,
    CodemirrorHostService,
    WorkbenchSessionService,
    WorkbenchIoService,
    WorkbenchDiskWatchService,
    WorkbenchFileDragService,
    WorkbenchExternalOpenService,
    WorkbenchSaveOnBlurService,
    WorkbenchUnsavedCloseService,
    WorkbenchHotkeysService,
    WorkbenchBlockBrowserShortcutsService,
    ConfirmDialogService,
  ],
  imports: [
    AppMenu,
    CodemirrorEditor,
    ConfirmDialog,
    DiskChangeBanner,
    EditorStatusBar,
    EditorTabBar,
    FileDragOverlay,
    MarkdownCheatSheetOverlay,
    PreviewOverlay,
    SettingsOverlay,
    ShortcutsOverlay,
    StartupTimingOverlay,
    TranslocoPipe,
  ],
  templateUrl: './workbench.page.html',
  host: {
    class: 'relative flex h-full min-h-0 flex-col',
  },
})
export class WorkbenchPage {
  readonly workbenchStore = inject(WorkbenchStore);
  readonly settingsStore = inject(AppSettingsStore);
  readonly workbenchSession = inject(WorkbenchSessionService);
  readonly workbenchIo = inject(WorkbenchIoService);
  readonly fileDrag = inject(WorkbenchFileDragService);
  readonly confirmDialog = inject(ConfirmDialogService);
  private readonly host = inject(CodemirrorHostService);
  private readonly hotkeys = inject(WorkbenchHotkeysService);
  private readonly updateCheck = inject(AppUpdateCheckService);
  private readonly transloco = inject(TranslocoService);
  private readonly injector = inject(Injector);
  private readonly codemirrorEditors = viewChildren(CodemirrorEditor);

  readonly settingsOpen = signal(false);
  readonly shortcutsOpen = signal(false);
  readonly cheatSheetOpen = signal(false);
  readonly startupTimingOpen = signal(false);
  readonly previewOpen = signal(false);
  readonly previewSource = signal('');
  /** 供预览层 HTML「用浏览器打开」 */
  readonly openHtmlInBrowserFn = () => this.openHtmlInBrowser();

  constructor() {
    inject(WorkbenchDiskWatchService);
    inject(WorkbenchExternalOpenService);
    inject(WorkbenchSaveOnBlurService);
    inject(WorkbenchUnsavedCloseService);
    inject(WorkbenchBlockBrowserShortcutsService);

    effect(() => {
      this.host.sync(this.codemirrorEditors());
    });

    this.workbenchIo.setAfterFormat((tabId) => this.refreshPreviewIfOpen(tabId));

    this.hotkeys.bindHandlers({
      isPreviewOpen: () => this.previewOpen(),
      closePreview: () => this.previewOpen.set(false),
      togglePreview: () => this.togglePreview(),
      closeActiveTab: () => {
        const id = this.workbenchStore.activeId();
        if (id === null) {
          return;
        }
        void this.onCloseTab(id);
      },
      selectAllInEditor: () => this.selectAllInActiveEditor(),
    });

    this.updateCheck.startAutoCheck();
    markStartupUiReady();
    this.syncActiveCaretFromEditors();
    this.syncPreviewSourceOnActiveTab();
  }

  checkForUpdates(): void {
    this.updateCheck.checkForUpdates();
  }

  languagePathFor(tab: EditorTab): string {
    return tabLanguagePath(tab);
  }

  /** 点标签：激活并聚焦对应 CM（mousedown 已 preventDefault，避免按钮抢焦） */
  onSelectTab(tabId: string): void {
    this.workbenchStore.setActive(tabId);
    afterNextRender(
      () => {
        this.host.focus(tabId);
        this.workbenchStore.setCaretStatus(this.host.getCaretStatus(tabId));
      },
      { injector: this.injector },
    );
  }

  togglePreview(): void {
    const id = this.workbenchStore.activeId();
    if (id === null) {
      return;
    }
    if (!this.previewOpen()) {
      this.previewSource.set(this.host.getDoc(id) ?? '');
    }
    this.previewOpen.update((open) => !open);
  }

  async openHtmlInBrowser(): Promise<void> {
    const path = this.workbenchStore.activeTab()?.path;
    if (path === null || path === undefined) {
      this.workbenchIo.reportOpenFailed('invalidPath');
      return;
    }
    const ok = await openLocalPath(path);
    if (!ok) {
      this.workbenchIo.reportOpenFailed('openWithSystemFailed');
    }
  }

  async onCloseTab(id: string): Promise<void> {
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

  onReady(tabId: string): void {
    if (tabId !== this.workbenchStore.activeId()) {
      return;
    }
    this.workbenchStore.setCaretStatus(this.host.getCaretStatus(tabId));
    this.refreshPreviewIfOpen(tabId);
  }

  onCaretStatus(tabId: string, status: EditorCaretStatus): void {
    if (tabId !== this.workbenchStore.activeId()) {
      return;
    }
    this.workbenchStore.setCaretStatus(status);
  }

  onDirty(tabId: string): void {
    this.workbenchStore.markDirty(tabId);
    this.refreshPreviewIfOpen(tabId);
  }

  onPathResolved(tabId: string, path: string): void {
    this.workbenchStore.resolvePath(tabId, path);
  }

  onLoadError(tabId: string, error: unknown): void {
    this.workbenchIo.reportOpenError(error);
    this.workbenchStore.removeTab(tabId);
  }

  onEmptyPaste(tabId: string, text: string): void {
    const ext = sniffUntitledExt(text);
    if (ext === null) {
      return;
    }
    this.workbenchStore.applySniffedExt(tabId, ext);
  }

  /**
   * 底栏光标：依赖 `activeId` + host 同步（viewChildren）。
   * 切 tab / 编辑器挂载或销毁时，从对应宿主刷 `caretStatus`。
   */
  private syncActiveCaretFromEditors(): void {
    effect(() => {
      const id = this.workbenchStore.activeId();
      this.codemirrorEditors();
      if (id === null) {
        this.workbenchStore.setCaretStatus(null);
        return;
      }
      this.workbenchStore.setCaretStatus(this.host.getCaretStatus(id));
    });
  }

  /**
   * 预览正文：依赖 `previewOpen` + `activeId` + codemirrorEditors。
   * 无活跃 tab 时关预览；预览打开时随切 tab 刷新快照。
   */
  private syncPreviewSourceOnActiveTab(): void {
    effect(() => {
      const id = this.workbenchStore.activeId();
      const open = this.previewOpen();
      this.codemirrorEditors();
      if (id === null) {
        this.previewOpen.set(false);
        return;
      }
      if (!open) {
        return;
      }
      const doc = this.host.getDoc(id);
      if (doc !== null) {
        this.previewSource.set(doc);
      }
    });
  }

  private selectAllInActiveEditor(): void {
    const id = this.workbenchStore.activeId();
    if (id === null) {
      return;
    }
    this.host.selectAll(id);
  }

  private refreshPreviewIfOpen(tabId: string): void {
    if (!this.previewOpen() || tabId !== this.workbenchStore.activeId()) {
      return;
    }
    const doc = this.host.getDoc(tabId);
    if (doc !== null) {
      this.previewSource.set(doc);
    }
  }
}
