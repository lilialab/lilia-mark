/** 内容只超出视口 1px 以内视为无溢出（避免亚像素误差显示滚动条） */
const OVERFLOW_TOLERANCE = 1;

/** thumb 最小长度（像素） */
export const MIN_THUMB_LENGTH = 24;

export interface ScrollbarAxisInput {
  /** 视口尺寸（clientWidth / clientHeight） */
  viewport: number;
  /** 内容尺寸（scrollWidth / scrollHeight） */
  content: number;
  /** 当前滚动位置（scrollLeft / scrollTop） */
  scroll: number;
  /** 轨道可用长度（双轴溢出时需扣除角落） */
  track: number;
  minThumb?: number;
}

export interface ScrollbarAxisMetrics {
  visible: boolean;
  /** 最大可滚动距离 */
  maxScroll: number;
  /** thumb 视觉长度（长轴） */
  thumbLength: number;
  /** thumb 距轨道起点的偏移 */
  thumbOffset: number;
}

/** 计算单轴滚动条是否显示及 thumb 长度/位置 */
export function computeScrollbarAxis(input: ScrollbarAxisInput): ScrollbarAxisMetrics {
  const maxScroll = Math.max(0, input.content - input.viewport);
  const visible = maxScroll > OVERFLOW_TOLERANCE && input.track > 0 && input.viewport > 0;
  if (!visible) {
    return { visible: false, maxScroll, thumbLength: 0, thumbOffset: 0 };
  }
  const minThumb = Math.min(input.minThumb ?? MIN_THUMB_LENGTH, input.track);
  const ratioLength = (input.track * input.viewport) / input.content;
  const thumbLength = Math.max(minThumb, Math.min(input.track, ratioLength));
  const maxTravel = input.track - thumbLength;
  const progress = clamp(input.scroll / maxScroll, 0, 1);
  return {
    visible: true,
    maxScroll,
    thumbLength,
    thumbOffset: progress * maxTravel,
  };
}

export interface DragScrollInput {
  startScroll: number;
  pointerDelta: number;
  maxScroll: number;
  maxTravel: number;
}

/** 拖拽 thumb 位移换算为滚动位置 */
export function scrollForDrag(input: DragScrollInput): number {
  const maxScroll = Math.max(0, input.maxScroll);
  if (input.maxTravel <= 0 || maxScroll <= 0) {
    return clamp(input.startScroll, 0, maxScroll);
  }
  return clamp(
    input.startScroll + input.pointerDelta * (maxScroll / input.maxTravel),
    0,
    maxScroll,
  );
}

export interface PointLike {
  x: number;
  y: number;
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ScrollbarHit {
  vertical: boolean;
  horizontal: boolean;
}

/** 指针是否落在容器右边缘/下边缘的滚动条命中带内 */
export function scrollbarHitAtPoint(
  point: PointLike,
  rect: RectLike,
  hitSize: number,
): ScrollbarHit {
  const inside = point.x >= rect.left && point.x <= rect.right && point.y >= rect.top
    && point.y <= rect.bottom;
  if (!inside) {
    return { vertical: false, horizontal: false };
  }
  return {
    vertical: point.x >= rect.right - hitSize,
    horizontal: point.y >= rect.bottom - hitSize,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
