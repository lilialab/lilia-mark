import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  expandMarkdownCommand,
  matchExpandCommandAtCaret,
} from '@/app/features/codemirror/extensions/markdown/markdown-expand-commands';
import { matchTableCommandAtCaret } from '@/app/features/codemirror/extensions/markdown/markdown-table-commands';

describe('matchTableCommandAtCaret', () => {
  it('matches when caret sits just after a complete t:R*C', () => {
    assert.deepEqual(matchTableCommandAtCaret('t:3*2', 5), {
      kind: 'table',
      from: 0,
      to: 5,
      rows: 3,
      cols: 2,
    });
    assert.deepEqual(matchTableCommandAtCaret('see t:3*2', 9), {
      kind: 'table',
      from: 4,
      to: 9,
      rows: 3,
      cols: 2,
    });
  });

  it('does not match when caret is not at the token end', () => {
    assert.equal(matchTableCommandAtCaret('t:3*2', 3), null);
    assert.equal(matchTableCommandAtCaret('t:3*2 here', 10), null);
  });

  it('rejects incomplete, zero, or non-boundary tokens', () => {
    assert.equal(matchTableCommandAtCaret('t:0*2', 5), null);
    assert.equal(matchTableCommandAtCaret('xt:1*1', 6), null);
    assert.equal(matchTableCommandAtCaret('t:1*1x', 5), null);
    assert.equal(matchTableCommandAtCaret('t:', 2), null);
  });
});

describe('matchExpandCommandAtCaret', () => {
  it('delegates to registered matchers (table today)', () => {
    assert.deepEqual(matchExpandCommandAtCaret('t:2*2', 5), matchTableCommandAtCaret('t:2*2', 5));
    assert.equal(matchExpandCommandAtCaret('nope', 4), null);
  });
});

describe('expandMarkdownCommand', () => {
  it('expands a matched table command', () => {
    const result = expandMarkdownCommand('t:1*1', 5);
    assert.ok(result);
    assert.equal(result.from, 0);
    assert.equal(result.to, 5);
    assert.equal(result.insert.split('\n').length, 3);
    assert.equal(result.caret, result.insert.length);
  });
});
