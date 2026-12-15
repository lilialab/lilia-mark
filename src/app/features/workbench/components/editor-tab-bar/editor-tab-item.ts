import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideX } from '@lucide/angular';

import { WorkbenchStore } from '@/app/features/workbench/workbench.store';
import { AppButton } from '@/app/shared/directives/app-button';

export interface EditorTabItemModel {
  id: string;
  title: string;
  dirty: boolean;
  diskChange: boolean;
}

export interface TabContextMenuRequest {
  tabId: string;
  x: number;
  y: number;
}

const BASE_CLASS = 'group flex max-w-48 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-sm';

/** 单个标签：标题、脏点、关闭（关闭经 output，脏确认在页面）。 */
@Component({
  selector: 'app-editor-tab-item',
  imports: [AppButton, LucideX, TranslocoPipe],
  templateUrl: './editor-tab-item.html',
  host: {
    '[class]': 'hostClass()',
    role: 'tab',
    '[attr.aria-selected]': 'active()',
    tabindex: '-1',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class EditorTabItem {
  readonly workbenchStore = inject(WorkbenchStore);
  readonly tab = input.required<EditorTabItemModel>();
  /** 选中标签（由页面 setActive + 聚焦编辑器） */
  readonly selectRequest = output<string>();
  readonly closeRequest = output<string>();
  readonly contextMenuRequest = output<TabContextMenuRequest>();

  readonly active = computed(() => this.tab().id === this.workbenchStore.activeId());

  readonly hostClass = computed(() =>
    this.active()
      ? `${BASE_CLASS} bg-(--app-bg) text-(--app-fg)`
      : `${BASE_CLASS} bg-transparent text-(--app-muted) hover:bg-(--app-surface)`
  );

  close(event: Event): void {
    event.stopPropagation();
    this.closeRequest.emit(this.tab().id);
  }

  onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuRequest.emit({
      tabId: this.tab().id,
      x: event.clientX,
      y: event.clientY,
    });
  }
}
