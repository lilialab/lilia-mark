import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { reordered } from '@/app/utils/reorder';

describe('reordered', () => {
  it('moves an item without modifying the input', () => {
    const items = ['a', 'b', 'c'];
    assert.deepEqual(reordered(items, 0, 2), ['b', 'c', 'a']);
    assert.deepEqual(items, ['a', 'b', 'c']);
  });

  it('clamps out-of-range drag indices like CDK moveItemInArray', () => {
    assert.deepEqual(reordered(['a', 'b', 'c'], -1, 9), ['b', 'c', 'a']);
    assert.deepEqual(reordered(['a', 'b', 'c'], 9, -1), ['c', 'a', 'b']);
  });

  it('preserves empty and single-item values', () => {
    assert.deepEqual(reordered([], 0, 1), []);
    assert.deepEqual(reordered(['a'], 0, 1), ['a']);
  });
});
