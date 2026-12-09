import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { expandMarkdownTableCommand } from '@/app/features/codemirror/extensions/markdown/markdown-table-commands';

/* -------------------------------------------------------------------------- */
/* Helpers (test-only) */
/* -------------------------------------------------------------------------- */

/** GFM 管道表：空单元格用 3 个空格（与 `---` 同宽） */
function pipeRow(cells: string[]): string {
  return `| ${cells.map((c) => (c === '' ? '   ' : c)).join(' | ')} |`;
}

function pipeTable(header: string[], dataRows: string[][]): string {
  const sep = `| ${header.map(() => '---').join(' | ')} |`;
  return [pipeRow(header), sep, ...dataRows.map(pipeRow)].join('\n');
}

/** caret 落在文档中 `token` 末尾（最后一次出现） */
function caretAfter(source: string, token: string): number {
  const at = source.lastIndexOf(token);
  assert.ok(at >= 0, `token not found: ${token}`);
  return at + token.length;
}

function expand(source: string, token: string) {
  return expandMarkdownTableCommand(source, caretAfter(source, token));
}

/* -------------------------------------------------------------------------- */
/* expandMarkdownTableCommand — 仅 t:R*C */
/* -------------------------------------------------------------------------- */

describe('expandMarkdownTableCommand', () => {
  it('replaces t:R*C with an empty GFM table (R data rows, C columns)', () => {
    const table = pipeTable(['', ''], [['', ''], ['', '']]);
    const result = expand('t:2*2', 't:2*2');
    assert.equal(result?.source, table);
    assert.equal(result?.caret, table.length);
    assert.equal(result?.from, 0);
    assert.equal(result?.to, 't:2*2'.length);
    assert.equal(result?.insert, table);
  });

  it('rejects t when R or C is below 1 or not a number', () => {
    assert.equal(expand('t:0*2', 't:0*2'), null);
    assert.equal(expand('t:2*0', 't:2*0'), null);
    assert.equal(expandMarkdownTableCommand('t:a*2', 4), null);
  });

  it('only expands a command token at word boundaries before the caret', () => {
    assert.equal(expandMarkdownTableCommand('xt:1*1', 6), null);
    assert.equal(expandMarkdownTableCommand('t:1*1x', 5), null);
  });

  it('does not expand tr/tc (out of scope for v1)', () => {
    assert.equal(expand('tr:1', 'tr:1'), null);
    assert.equal(expand('tc:1', 'tc:1'), null);
  });

  it('places caret at the end of the replacement when t: sits mid-line', () => {
    const table = pipeTable([''], [['']]);
    const result = expand(`x t:1*1 y`, 't:1*1');
    assert.equal(result?.source, `x ${table} y`);
    assert.equal(result?.caret, `x ${table}`.length);
    assert.equal(result?.from, 2);
    assert.equal(result?.to, 2 + 't:1*1'.length);
    assert.equal(result?.insert, table);
  });
});
