import { Component, ElementRef, inject, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  LucideDownload,
  LucideFilePlus,
  LucideFolderOpen,
  LucideKeyboard,
  LucideMenu,
  LucideSave,
  LucideSettings,
} from '@lucide/angular';

import { AppUpdateCheckService } from '@/app/features/workbench/services/app-update-check.service';
import { WorkbenchIoService } from '@/app/features/workbench/services/workbench-io.service';
import { WorkbenchStore } from '@/app/features/workbench/workbench.store';
import { AppButton } from '@/app/shared/directives/app-button';

import { AppMenuItem } from './app-menu-item';

/** 编辑器应用菜单；会话 / IO / 更新直调域服务；需页面 overlay 状态的经 output。 */
@Component({
  selector: 'app-menu',
  imports: [
    AppButton,
    AppMenuItem,
    LucideDownload,
    LucideFilePlus,
    LucideFolderOpen,
    LucideKeyboard,
    LucideMenu,
    LucideSave,
    LucideSettings,
    TranslocoPipe,
  ],
  templateUrl: './app-menu.html',
  host: {
    class: 'relative shrink-0 self-center',
    '(click)': 'onHostClick($event)',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(window:keydown)': 'onWindowKeyDown($event)',
  },
})
export class AppMenu {
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly workbenchStore = inject(WorkbenchStore);
  readonly workbenchIo = inject(WorkbenchIoService);
  readonly updateCheck = inject(AppUpdateCheckService);
  readonly open = signal(false);
  readonly iconSize = 16;

  readonly settings = output<void>();
  readonly shortcuts = output<void>();
  readonly cheatSheet = output<void>();
  readonly startupTiming = output<void>();

  toggle(): void {
    this.open.update((value) => !value);
  }

  /** 点到菜单项后收起 */
  onHostClick(event: MouseEvent): void {
    if (!this.open()) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('[role="menuitem"]')) {
      this.open.set(false);
    }
  }

  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.open()) {
      return;
    }
    const root = this.host.nativeElement;
    if (!root.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  onWindowKeyDown(event: KeyboardEvent): void {
    if (this.open() && event.key === 'Escape') {
      this.open.set(false);
    }
  }
}
