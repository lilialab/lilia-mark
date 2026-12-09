/** 光标前完整 `t:R*C`（R/C ≥ 1、词边界） */
export interface TableCommandMatch {
  kind: 'table';
  from: number;
  to: number;
  rows: number;
  cols: number;
}

export interface TableCommandExpandResult {
  source: string;
  caret: number;
  from: number;
  to: number;
  insert: string;
}

/**
 * 匹配 caret 前词边界上的 `t:R*C`。
 * 供统一展开入口与高亮共用；其它关键字各自再加 match*。
 */
export function matchTableCommandAtCaret(
  source: string,
  caret: number,
): TableCommandMatch | null {
  if (caret < 0 || caret > source.length) return null;

  const after = source[caret];
  if (after !== undefined && isWordChar(after)) return null;

  const match = /(?:^|[^\w])(t:([1-9]\d*)\*([1-9]\d*))$/.exec(source.slice(0, caret));
  if (match === null) return null;

  const token = match[1];
  return {
    kind: 'table',
    from: caret - token.length,
    to: caret,
    rows: Number(match[2]),
    cols: Number(match[3]),
  };
}

/** 把已匹配的表格命令替换为空 GFM 表 */
export function applyTableCommand(
  source: string,
  match: TableCommandMatch,
): TableCommandExpandResult {
  const insert = formatEmptyTable(match.rows, match.cols);
  return {
    source: source.slice(0, match.from) + insert + source.slice(match.to),
    caret: match.from + insert.length,
    from: match.from,
    to: match.to,
    insert,
  };
}

/** 展开 caret 前的 `t:R*C`；失败返回 null */
export function expandMarkdownTableCommand(
  source: string,
  caret: number,
): TableCommandExpandResult | null {
  const match = matchTableCommandAtCaret(source, caret);
  return match === null ? null : applyTableCommand(source, match);
}

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function formatRow(cells: string[]): string {
  // 空单元格用 3 个空格，与分隔行 `---` 同宽，避免 `|  |` / `| --- |` 对不齐
  return `| ${cells.map((c) => (c === '' ? '   ' : c)).join(' | ')} |`;
}

function formatEmptyTable(rows: number, cols: number): string {
  const header = formatRow(Array.from({ length: cols }, () => ''));
  const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
  const data = Array.from(
    { length: rows },
    () => formatRow(Array.from({ length: cols }, () => '')),
  );
  return [header, sep, ...data].join('\n');
}
