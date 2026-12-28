function clampedIndex(index: number, length: number): number {
  return Math.max(0, Math.min(index, length - 1));
}

/** 返回按 CDK 拖拽索引移动后的新数组，不修改输入。 */
export function reordered<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (items.length < 2) {
    return items.slice();
  }
  const from = clampedIndex(fromIndex, items.length);
  const to = clampedIndex(toIndex, items.length);
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
