import { CdkDrag, type CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject, output, signal } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { supportsDocumentFormat } from '@/app/features/codemirror/extensions/format-document';
import { WorkbenchCloseService } from '@/app/features/workbench/services/workbench-close.service';
import { WorkbenchIoService } from '@/app/features/workbench/services/workbench-io.service';
import { WorkbenchStore } from '@/app/features/workbench/workbench.store';
import { AppButton } from '@/app/shared/directives/app-button';
import { OverlayScrollbarDirective } from '@/app/shared/directives/overlay-scrollbar';
import { AppContextMenu } from '@/app/shared/ui/app-context-menu';
import { fileName } from '@/app/utils/path';
import { tabLanguagePath } from '@/app/utils/untitled';

import { EditorTabItem, type TabContextMenuRequest } from './editor-tab-item';

/** 标签条：横向拖拽排序、标签右键菜单（格式化 / 打开目录）；右侧投影挂菜单。 */
@Component({
  selector: 'app-editor-tab-bar',
  imports: [
    AppButton,
    AppContextMenu,
    CdkDrag,
    CdkDropList,
    EditorTabItem,
    OverlayScrollbarDirective,
    TranslocoPipe,
  ],
  templateUrl: './editor-tab-bar.html',
  styleUrl: './editor-tab-bar.css',
  host: {
    class: 'relative flex min-h-9 min-w-0 shrink-0 items-stretch bg-(--app-bg-raised) pr-1',
  },
})
export class EditorTabBar {
  readonly workbenchStore = inject(WorkbenchStore);
  private readonly workbenchClose = inject(WorkbenchCloseService);
  private readonly workbenchIo = inject(WorkbenchIoService);
  private readonly transloco = inject(TranslocoService);

  /** 选中标签（页面负责激活 + 聚焦） */
  readonly selectTab = output<string>();

  /** 松手瞬间禁 transition，避免清 transform / 重排插值成「冲一下」 */
  readonly settling = signal(false);
  readonly contextMenu = signal<TabContextMenuRequest | null>(null);

  readonly items = computed(() => {
    const untitled = this.transloco.translate('editor.untitled');
    return this.workbenchStore.tabs().map((tab) => ({
      id: tab.id,
      title: tab.path === null
        ? `${untitled}.${tab.untitledExt}`
        : fileName(tab.path),
      dirty: tab.dirty,
      diskChange: tab.diskChange !== null,
    }));
  });

  readonly contextMenuTab = computed(() => {
    const menu = this.contextMenu();
    if (!menu) {
      return null;
    }
    const tab = this.workbenchStore.tabs().find((item) => item.id === menu.tabId);
    if (!tab) {
      return null;
    }
    return {
      id: tab.id,
      canFormat: supportsDocumentFormat(tabLanguagePath(tab)) && !this.workbenchIo.isBusy(tab.id),
      canRevealInFolder: tab.path !== null,
    };
  });

  constructor() {
    effect(() => {
      if (this.contextMenu() && !this.contextMenuTab()) {
        this.closeContextMenu();
      }
    });
  }

  drop(event: CdkDragDrop<unknown>): void {
    this.settling.set(true);
    this.workbenchStore.reorderTabs(event.previousIndex, event.currentIndex);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.settling.set(false);
      });
    });
  }

  /* -------------------------------------------------------------------------- */
  /* Context menu                                                               */
  /* -------------------------------------------------------------------------- */

  openContextMenu(request: TabContextMenuRequest): void {
    this.contextMenu.set(request);
  }

  closeContextMenu(): void {
    this.contextMenu.set(null);
  }

  onCloseTab(tabId: string): void {
    void this.workbenchClose.closeTab(tabId);
  }

  formatContextTab(tabId: string): void {
    this.closeContextMenu();
    void this.workbenchIo.formatTab(tabId);
  }

  revealContextTabInFolder(tabId: string): void {
    this.closeContextMenu();
    void this.workbenchIo.revealTabInFolder(tabId);
  }
}
