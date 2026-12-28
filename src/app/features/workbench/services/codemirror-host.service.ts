import { effect, inject, Injectable, Injector, signal } from '@angular/core';

import type { CodemirrorEditor } from '@/app/features/codemirror/codemirror';
import type { FormatDocumentResult } from '@/app/features/codemirror/extensions/format-document';
import type { EditorCaretStatus } from '@/app/utils/editor-status';

/**
 * CM 宿主注册表：由 WorkbenchPage 用 viewChildren 同步实例。
 * IO / 预览 / 热键经此读正文、格式化、聚焦（不直接拿 DOM）。
 */
@Injectable()
export class CodemirrorHostService {
  private readonly injector = inject(Injector);
  private readonly editors = signal<readonly CodemirrorEditor[]>([]);

  /** 与 page 的 viewChildren(CodemirrorEditor) 对齐 */
  sync(editors: readonly CodemirrorEditor[]): void {
    this.editors.set(editors);
  }

  private editorOf(tabId: string): CodemirrorEditor | undefined {
    return this.editors().find((editor) => editor.tabId() === tabId);
  }

  /** 等待懒挂载 / @defer 的编辑器实例注册完成 */
  waitForEditor(tabId: string): Promise<boolean> {
    if (this.editorOf(tabId)) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => {
        ref.destroy();
        resolve(false);
      }, 2000);
      const ref = effect(
        () => {
          if (this.editorOf(tabId)) {
            window.clearTimeout(timer);
            ref.destroy();
            resolve(true);
          }
        },
        { injector: this.injector },
      );
    });
  }

  /** 读正文；未挂载为 null */
  getDoc(tabId: string): string | null {
    return this.editorOf(tabId)?.getDoc() ?? null;
  }

  getCaretStatus(tabId: string): EditorCaretStatus | null {
    return this.editorOf(tabId)?.getCaretStatus() ?? null;
  }

  focus(tabId: string): void {
    this.editorOf(tabId)?.focus();
  }

  selectAll(tabId: string): void {
    this.editorOf(tabId)?.selectAllInView();
  }

  /** 整篇格式化；未挂载为 null */
  formatDocument(
    tabId: string,
    languagePath: string,
    indentSize: number,
  ): Promise<FormatDocumentResult | null> {
    const editor = this.editorOf(tabId);
    if (!editor) {
      return Promise.resolve(null);
    }
    return editor.formatDocument(languagePath, indentSize);
  }
}
