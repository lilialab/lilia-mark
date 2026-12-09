import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';

import { matchExpandCommandAtCaret } from './markdown-expand-commands';

const expandCmdMark = Decoration.mark({ class: 'cm-md-expand-cmd' });

function decorationsFor(view: EditorView): DecorationSet {
  const caret = view.state.selection.main.head;
  const hit = matchExpandCommandAtCaret(view.state.doc.toString(), caret);
  if (hit === null) return Decoration.none;
  return Decoration.set([expandCmdMark.range(hit.from, hit.to)]);
}

/**
 * 主光标紧贴在可 Tab 展开的关键字右侧时高亮该 token。
 * 匹配走 `matchExpandCommandAtCaret`，与具体关键字解耦。
 */
export const markdownExpandCommandHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = decorationsFor(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet) {
        this.decorations = decorationsFor(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);
