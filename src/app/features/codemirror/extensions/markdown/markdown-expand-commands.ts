import { EditorSelection } from '@codemirror/state';
import type { EditorView, KeyBinding } from '@codemirror/view';

import {
  applyTableCommand,
  matchTableCommandAtCaret,
  type TableCommandExpandResult,
  type TableCommandMatch,
} from './markdown-table-commands';

/**
 * 行内可 Tab 展开的命令。
 * 新增关键字：加一种 Match 成员 + 写入 MATCHERS + 在 apply 里分支。
 */
export type ExpandCommandMatch = TableCommandMatch;

export type ExpandCommandResult = TableCommandExpandResult;

type ExpandCommandMatcher = (source: string, caret: number) => ExpandCommandMatch | null;

/** 按顺序尝试；先匹配先生效 */
const MATCHERS: readonly ExpandCommandMatcher[] = [matchTableCommandAtCaret];

/** caret 前是否有可展开关键字（高亮 / Tab 共用） */
export function matchExpandCommandAtCaret(
  source: string,
  caret: number,
): ExpandCommandMatch | null {
  for (const match of MATCHERS) {
    const hit = match(source, caret);
    if (hit !== null) return hit;
  }
  return null;
}

/** 展开 caret 前命中的命令 */
export function expandMarkdownCommand(
  source: string,
  caret: number,
): ExpandCommandResult | null {
  const hit = matchExpandCommandAtCaret(source, caret);
  if (hit === null) return null;

  switch (hit.kind) {
    case 'table':
      return applyTableCommand(source, hit);
  }
}

function expandCommandOnTab(view: EditorView): boolean {
  const caret = view.state.selection.main.head;
  const result = expandMarkdownCommand(view.state.doc.toString(), caret);
  if (result === null) return false;

  view.dispatch({
    changes: { from: result.from, to: result.to, insert: result.insert },
    selection: EditorSelection.cursor(result.caret),
  });
  return true;
}

/** Tab：caret 前命中可展开关键字时替换；否则不接管（交给 indentWithTab） */
export const markdownExpandCommandKeymap: KeyBinding[] = [
  { key: 'Tab', run: expandCommandOnTab },
];
