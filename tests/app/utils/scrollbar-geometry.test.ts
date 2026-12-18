import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computeScrollbarAxis,
  MIN_THUMB_LENGTH,
  scrollbarHitAtPoint,
  scrollForDrag,
} from '@/app/utils/scrollbar-geometry';

describe('computeScrollbarAxis', () => {
  it('hides the bar when content fits or only overflows within tolerance', () => {
    assert.deepEqual(
      computeScrollbarAxis({ viewport: 100, content: 100, scroll: 0, track: 100 }),
      { visible: false, maxScroll: 0, thumbLength: 0, thumbOffset: 0 },
    );
    assert.equal(
      computeScrollbarAxis({ viewport: 100, content: 100.5, scroll: 0, track: 100 }).visible,
      false,
    );
  });

  it('computes proportional thumb length and offset', () => {
    const top = computeScrollbarAxis({ viewport: 100, content: 400, scroll: 0, track: 200 });
    assert.equal(top.visible, true);
    assert.equal(top.maxScroll, 300);
    assert.equal(top.thumbLength, 50);
    assert.equal(top.thumbOffset, 0);

    const bottom = computeScrollbarAxis({ viewport: 100, content: 400, scroll: 300, track: 200 });
    assert.equal(bottom.thumbOffset, 150);
  });

  it('clamps scroll progress and thumb travel', () => {
    const past = computeScrollbarAxis({ viewport: 100, content: 400, scroll: 999, track: 200 });
    assert.equal(past.thumbOffset, 150);

    const negative = computeScrollbarAxis({ viewport: 100, content: 400, scroll: -50, track: 200 });
    assert.equal(negative.thumbOffset, 0);
  });

  it('keeps a minimum thumb length', () => {
    const metrics = computeScrollbarAxis({
      viewport: 100,
      content: 100_000,
      scroll: 0,
      track: 200,
    });
    assert.equal(metrics.thumbLength, MIN_THUMB_LENGTH);
  });

  it('caps the minimum thumb at track length', () => {
    const metrics = computeScrollbarAxis({ viewport: 10, content: 1000, scroll: 0, track: 12 });
    assert.equal(metrics.thumbLength, 12);
  });

  it('hides the bar when track is empty', () => {
    const metrics = computeScrollbarAxis({ viewport: 100, content: 400, scroll: 0, track: 0 });
    assert.equal(metrics.visible, false);
  });
});

describe('scrollForDrag', () => {
  it('scales pointer delta by maxScroll / maxTravel', () => {
    const scroll = scrollForDrag({
      startScroll: 0,
      pointerDelta: 50,
      maxScroll: 300,
      maxTravel: 150,
    });
    assert.equal(scroll, 100);
  });

  it('clamps at both ends', () => {
    assert.equal(
      scrollForDrag({ startScroll: 0, pointerDelta: -10, maxScroll: 300, maxTravel: 150 }),
      0,
    );
    assert.equal(
      scrollForDrag({ startScroll: 0, pointerDelta: 999, maxScroll: 300, maxTravel: 150 }),
      300,
    );
  });

  it('returns start scroll when there is no travel', () => {
    assert.equal(
      scrollForDrag({ startScroll: 42, pointerDelta: 10, maxScroll: 300, maxTravel: 0 }),
      42,
    );
  });
});

describe('scrollbarHitAtPoint', () => {
  const rect = { left: 0, top: 0, right: 100, bottom: 80 };

  it('hits vertical band near the right edge', () => {
    assert.deepEqual(scrollbarHitAtPoint({ x: 95, y: 20 }, rect, 12), {
      vertical: true,
      horizontal: false,
    });
  });

  it('hits horizontal band near the bottom edge', () => {
    assert.deepEqual(scrollbarHitAtPoint({ x: 20, y: 75 }, rect, 12), {
      vertical: false,
      horizontal: true,
    });
  });

  it('hits both axes in the corner', () => {
    assert.deepEqual(scrollbarHitAtPoint({ x: 99, y: 79 }, rect, 12), {
      vertical: true,
      horizontal: true,
    });
  });

  it('misses inside the content area and outside the rect', () => {
    assert.deepEqual(scrollbarHitAtPoint({ x: 50, y: 40 }, rect, 12), {
      vertical: false,
      horizontal: false,
    });
    assert.deepEqual(scrollbarHitAtPoint({ x: 105, y: 40 }, rect, 12), {
      vertical: false,
      horizontal: false,
    });
  });
});
