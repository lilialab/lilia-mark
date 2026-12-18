import type { Extension } from '@codemirror/state';
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

import { OverlayScrollbarController } from '@/app/shared/directives/overlay-scrollbar-controller';

/** 编辑器自绘滚动条：接管 `.cm-scroller`，overlay 挂在 `.cm-editor` */
export const overlayScrollbar: Extension = ViewPlugin.fromClass(
  class {
    private readonly controller: OverlayScrollbarController;

    constructor(view: EditorView) {
      this.controller = new OverlayScrollbarController(view.scrollDOM, view.dom, {
        horizontalInsetLeft: () => gutterWidth(view),
      });
      // 隐藏原生滚动条后视口宽度变化，让 CM 重新测量
      view.requestMeasure();
      // CM 初次测量结束并更新视口后（可能晚于控制器首帧同步）再刷一次
      view.requestMeasure({
        read: () => null,
        write: () => this.controller.scheduleSync(),
      });
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.geometryChanged || update.viewportChanged) {
        this.controller.scheduleSync();
      }
    }

    destroy(): void {
      this.controller.destroy();
    }
  },
);

/** CodeMirror 左侧行号 gutter 宽度（sticky 固定可见，横向滚动条需从其右侧开始） */
function gutterWidth(view: EditorView): number {
  const gutters = view.scrollDOM.querySelector('.cm-gutters-before');
  return gutters instanceof HTMLElement ? gutters.offsetWidth : 0;
}
