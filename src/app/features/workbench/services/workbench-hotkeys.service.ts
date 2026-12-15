import { DestroyRef, inject, Injectable } from '@angular/core';

import { closeCurrentWindow } from '@/app/lib/tauri/fs';

import { WorkbenchStore } from '../workbench.store';
import { ConfirmDialogService } from './confirm-dialog.service';
import { WorkbenchCloseService } from './workbench-close.service';
import { WorkbenchIoService } from './workbench-io.service';

/** 依赖页面状态 / viewChildren 的快捷键动作 */
export interface EditorHotkeyHandlers {
  /** Esc：预览是否打开 */
  isPreviewOpen: () => boolean;
  closePreview: () => void;
  togglePreview: () => void;
  /** Mod+A：编辑区外时聚焦并全选 */
  selectAllInEditor: () => void;
}

interface HotkeyBinding {
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  code: string;
  run: () => void;
  when?: (event: KeyboardEvent) => boolean;
}

function shouldKeepNativeSelectAll(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (target.closest('.cm-editor')) {
    return true;
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  return false;
}

/** 修饰键按「要/不要」全等匹配，避免 Mod+S 吃掉 Mod+Shift+S。 */
function matchesBinding(event: KeyboardEvent, binding: HotkeyBinding): boolean {
  const wantsMod = binding.mod === true;
  const wantsShift = binding.shift === true;
  const wantsAlt = binding.alt === true;
  const hasMod = event.ctrlKey || event.metaKey;

  if (wantsMod !== hasMod || wantsShift !== event.shiftKey || wantsAlt !== event.altKey) {
    return false;
  }
  if (event.code !== binding.code) {
    return false;
  }
  return binding.when?.(event) ?? true;
}

/**
 * 编辑页应用级快捷键（window capture）。
 * 与 `WorkbenchPage` 同生命周期；页面相关动作经 `bindHandlers` 接入。
 */
@Injectable()
export class WorkbenchHotkeysService {
  private readonly workbenchStore = inject(WorkbenchStore);
  private readonly workbenchClose = inject(WorkbenchCloseService);
  private readonly workbenchIo = inject(WorkbenchIoService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);

  private handlers: EditorHotkeyHandlers | null = null;

  /** 由 WorkbenchPage 绑定预览 / 全选等仍依赖页面状态的动作 */
  bindHandlers(handlers: EditorHotkeyHandlers): void {
    this.handlers = handlers;
  }

  constructor() {
    this.listen();
  }

  private listen(): void {
    const onKeyDown = (event: KeyboardEvent): void => {
      const handlers = this.handlers;
      if (!handlers) {
        return;
      }

      if (
        event.key === 'Escape'
        && handlers.isPreviewOpen()
        && this.confirmDialog.request() === null
      ) {
        event.preventDefault();
        handlers.closePreview();
        return;
      }

      const bindings: HotkeyBinding[] = [
        {
          alt: true,
          shift: true,
          code: 'KeyF',
          run: () => {
            void this.workbenchIo.formatActiveDocument();
          },
        },
        {
          mod: true,
          shift: true,
          code: 'KeyS',
          run: () => {
            void this.workbenchIo.saveAs();
          },
        },
        {
          mod: true,
          code: 'KeyN',
          run: () => {
            this.workbenchStore.newUntitled();
          },
        },
        {
          mod: true,
          code: 'KeyS',
          run: () => {
            void this.workbenchIo.save();
          },
        },
        {
          mod: true,
          code: 'KeyE',
          run: () => {
            handlers.togglePreview();
          },
        },
        {
          mod: true,
          code: 'KeyW',
          run: () => {
            void this.workbenchClose.closeActiveTab();
          },
        },
        {
          mod: true,
          code: 'KeyA',
          when: (event) => !shouldKeepNativeSelectAll(event.target),
          run: () => {
            handlers.selectAllInEditor();
          },
        },
        {
          mod: true,
          code: 'KeyQ',
          run: () => {
            void closeCurrentWindow();
          },
        },
      ];

      for (const binding of bindings) {
        if (!matchesBinding(event, binding)) {
          continue;
        }
        event.preventDefault();
        binding.run();
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('keydown', onKeyDown, true);
    });
  }
}
