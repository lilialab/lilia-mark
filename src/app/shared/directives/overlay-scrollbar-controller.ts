import {
  computeScrollbarAxis,
  type ScrollbarAxisMetrics,
  scrollbarHitAtPoint,
  scrollForDrag,
} from '@/app/utils/scrollbar-geometry';

const AXES = ['vertical', 'horizontal'] as const;
const MANAGED_CLASS = 'lm-overlay-scrollbar-managed';
const HOT_CLASS = 'lm-scrollbar-hot';

type Axis = (typeof AXES)[number];

interface AxisElements {
  track: HTMLDivElement;
  thumb: HTMLDivElement;
}

interface AxisState {
  metrics: ScrollbarAxisMetrics;
  maxTravel: number;
}

interface DragState {
  axis: Axis;
  pointerId: number;
  startCoord: number;
  startScroll: number;
  maxScroll: number;
  maxTravel: number;
}

export interface OverlayScrollbarOptions {
  /** 横向滚动条左端让出的像素（如编辑器行号 gutter 宽度），默认 0 */
  horizontalInsetLeft?: () => number;
}

/**
 * 自绘 overlay 滚动条控制器：给滚动容器隐藏原生滚动条并叠加不占布局的自绘条。
 * host 需为已定位祖先（position: relative/absolute 等），overlay 挂在 host 下。
 */
export class OverlayScrollbarController {
  private readonly scroller: HTMLElement;
  private readonly host: HTMLElement;
  private readonly options: OverlayScrollbarOptions;
  private readonly root: HTMLDivElement;
  private readonly axes: Record<Axis, AxisElements>;
  private readonly hitSize: number;
  private readonly state: Record<Axis, AxisState> = {
    vertical: createAxisState(),
    horizontal: createAxisState(),
  };
  private readonly hovered: Record<Axis, boolean> = { vertical: false, horizontal: false };
  private readonly cleanup: (() => void)[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly childObserver: MutationObserver;
  private readonly observedChildren = new Set<Element>();
  private drag: DragState | null = null;
  private rafId = 0;
  private lastLayout = '';
  private destroyed = false;

  constructor(scroller: HTMLElement, host: HTMLElement, options: OverlayScrollbarOptions = {}) {
    this.scroller = scroller;
    this.host = host;
    this.options = options;

    this.root = document.createElement('div');
    this.root.className = 'lm-scrollbar';
    this.root.setAttribute('aria-hidden', 'true');
    this.axes = {
      vertical: createAxisElements('vertical'),
      horizontal: createAxisElements('horizontal'),
    };
    this.root.append(this.axes.vertical.track, this.axes.horizontal.track);
    host.appendChild(this.root);
    this.hitSize = readHitSize(this.root);

    scroller.classList.add(MANAGED_CLASS);
    this.bindEvents();
    // ResizeObserver 在布局后、绘制前触发；直接同步可避免缩窗时 overlay 滞后一帧撑出宿主
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.destroyed) {
        this.sync();
      }
    });
    this.resizeObserver.observe(scroller);
    this.observeScrollerChildren();
    // 滚动容器子节点可能晚于控制器创建（如 CodeMirror 先建插件后渲染内容），动态跟踪其尺寸
    this.childObserver = new MutationObserver(() => {
      this.observeScrollerChildren();
      this.scheduleSync();
    });
    this.childObserver.observe(scroller, { childList: true });
    this.scheduleSync();
  }

  /** 合并到下一帧刷新（内容/布局变化后调用不频繁，滚动时自动 rAF 合并） */
  scheduleSync(): void {
    if (this.destroyed || this.rafId) {
      return;
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.sync();
    });
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.finishDrag();
    this.childObserver.disconnect();
    this.resizeObserver.disconnect();
    for (const dispose of this.cleanup) {
      dispose();
    }
    this.root.remove();
    this.scroller.classList.remove(MANAGED_CLASS, HOT_CLASS);
  }

  /* -------------------------------------------------------------------------- */
  /* 事件绑定                                                                   */
  /* -------------------------------------------------------------------------- */

  private bindEvents(): void {
    this.listen(this.scroller, 'scroll', this.handleScroll, { passive: true });
    this.listen(this.host, 'pointermove', this.handlePointerMove);
    this.listen(this.host, 'pointerleave', this.handlePointerLeave);

    for (const axis of AXES) {
      const { track, thumb } = this.axes[axis];
      this.listen(track, 'pointerdown', (event) => this.handleTrackPointerDown(axis, event));
      this.listen(thumb, 'pointerdown', (event) => this.startDrag(axis, event));
      this.listen(thumb, 'pointermove', this.handleThumbPointerMove);
      this.listen(thumb, 'pointerup', this.handleThumbPointerEnd);
      this.listen(thumb, 'pointercancel', this.handleThumbPointerEnd);
      this.listen(thumb, 'lostpointercapture', this.handleThumbPointerEnd);
    }
  }

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, handler, options);
    this.cleanup.push(() => target.removeEventListener(type, handler, options));
  }

  private readonly handleScroll = (): void => {
    this.scheduleSync();
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const rect = this.scroller.getBoundingClientRect();
    const hit = scrollbarHitAtPoint(
      { x: event.clientX, y: event.clientY },
      rect,
      this.hitSize,
    );
    for (const axis of AXES) {
      this.setHot(axis, hit[axis] && this.state[axis].metrics.visible);
    }
  };

  private readonly handlePointerLeave = (): void => {
    for (const axis of AXES) {
      this.setHot(axis, false);
    }
  };

  /* -------------------------------------------------------------------------- */
  /* 拖拽                                                                       */
  /* -------------------------------------------------------------------------- */

  private startDrag(axis: Axis, event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const state = this.state[axis];
    if (!state.metrics.visible) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.drag = {
      axis,
      pointerId: event.pointerId,
      startCoord: axisCoord(axis, event),
      startScroll: readScroll(this.scroller, axis),
      maxScroll: state.metrics.maxScroll,
      maxTravel: state.maxTravel,
    };
    this.axes[axis].thumb.setPointerCapture(event.pointerId);
    this.axes[axis].track.classList.add('is-dragging');
    this.updateHotClass();
  }

  private readonly handleTrackPointerDown = (axis: Axis, event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }
    const { metrics } = this.state[axis];
    if (!metrics.visible) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const trackRect = this.axes[axis].track.getBoundingClientRect();
    const clickOffset = axis === 'vertical'
      ? event.clientY - trackRect.top
      : event.clientX - trackRect.left;
    const direction = clickOffset < metrics.thumbOffset ? -1 : 1;
    if (axis === 'vertical') {
      this.scroller.scrollBy({ top: direction * this.scroller.clientHeight });
    } else {
      this.scroller.scrollBy({ left: direction * this.scroller.clientWidth });
    }
  };

  private readonly handleThumbPointerMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const coord = axisCoord(drag.axis, event);
    const scroll = scrollForDrag({
      startScroll: drag.startScroll,
      pointerDelta: coord - drag.startCoord,
      maxScroll: drag.maxScroll,
      maxTravel: drag.maxTravel,
    });
    writeScroll(this.scroller, drag.axis, scroll);
  };

  private readonly handleThumbPointerEnd = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    this.finishDrag();
  };

  private finishDrag(): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    this.drag = null;
    const { track, thumb } = this.axes[drag.axis];
    if (thumb.hasPointerCapture(drag.pointerId)) {
      thumb.releasePointerCapture(drag.pointerId);
    }
    track.classList.remove('is-dragging');
    this.updateHotClass();
  }

  /* -------------------------------------------------------------------------- */
  /* 几何同步                                                                   */
  /* -------------------------------------------------------------------------- */

  private sync(): void {
    const { scroller, host, root } = this;
    const width = scroller.clientWidth;
    const height = scroller.clientHeight;
    if (width <= 0 || height <= 0) {
      return;
    }

    const contentWidth = scroller.scrollWidth;
    const contentHeight = scroller.scrollHeight;
    const scrollLeft = scroller.scrollLeft;
    const scrollTop = scroller.scrollTop;
    const insetLeft = Math.min(Math.max(0, this.options.horizontalInsetLeft?.() ?? 0), width);
    const horizontalViewport = width - insetLeft;
    // 扣除 gutter 后的内容宽度；不足视口时按视口算，避免误判溢出
    const horizontalContent = Math.max(horizontalViewport, contentWidth - insetLeft);

    const vertical = computeScrollbarAxis({
      viewport: height,
      content: contentHeight,
      scroll: scrollTop,
      track: height,
    });
    const horizontal = computeScrollbarAxis({
      viewport: horizontalViewport,
      content: horizontalContent,
      scroll: scrollLeft,
      track: horizontalViewport,
    });

    const offset = offsetInHost(scroller, host);
    const layout = [offset.left, offset.top, width, height, insetLeft].join(',');
    if (layout !== this.lastLayout) {
      this.lastLayout = layout;
      root.style.left = `${offset.left}px`;
      root.style.top = `${offset.top}px`;
      root.style.width = `${width}px`;
      root.style.height = `${height}px`;
      this.axes.horizontal.track.style.left = `${insetLeft}px`;
    }

    this.applyAxis('vertical', vertical, height - vertical.thumbLength);
    this.applyAxis('horizontal', horizontal, horizontalViewport - horizontal.thumbLength);
  }

  private observeScrollerChildren(): void {
    const current = new Set(Array.from(this.scroller.children));
    for (const child of this.observedChildren) {
      if (!current.has(child)) {
        this.observedChildren.delete(child);
        this.resizeObserver.unobserve(child);
      }
    }
    for (const child of current) {
      if (!this.observedChildren.has(child)) {
        this.observedChildren.add(child);
        this.resizeObserver.observe(child);
      }
    }
  }

  private applyAxis(axis: Axis, metrics: ScrollbarAxisMetrics, maxTravel: number): void {
    this.state[axis] = { metrics, maxTravel };
    const { track, thumb } = this.axes[axis];
    track.classList.toggle('is-visible', metrics.visible);
    if (!metrics.visible) {
      this.setHot(axis, false);
      return;
    }
    if (axis === 'vertical') {
      thumb.style.height = `${metrics.thumbLength}px`;
      thumb.style.transform = `translate3d(0, ${metrics.thumbOffset}px, 0)`;
    } else {
      thumb.style.width = `${metrics.thumbLength}px`;
      thumb.style.transform = `translate3d(${metrics.thumbOffset}px, 0, 0)`;
    }
  }

  private setHot(axis: Axis, hot: boolean): void {
    if (this.hovered[axis] === hot) {
      return;
    }
    this.hovered[axis] = hot;
    this.axes[axis].track.classList.toggle('is-hot', hot);
    this.updateHotClass();
  }

  private updateHotClass(): void {
    const active = this.hovered.vertical || this.hovered.horizontal || this.drag !== null;
    this.scroller.classList.toggle(HOT_CLASS, active);
  }
}

/* -------------------------------------------------------------------------- */
/* 辅助                                                                       */
/* -------------------------------------------------------------------------- */

/** 命中带宽度跟随悬停宽度（--lm-scrollbar-size-hover），缺失时回退 16px */
function readHitSize(root: HTMLElement): number {
  const raw = getComputedStyle(root).getPropertyValue('--lm-scrollbar-size-hover');
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 16;
}

function createAxisState(): AxisState {
  return {
    metrics: { visible: false, maxScroll: 0, thumbLength: 0, thumbOffset: 0 },
    maxTravel: 0,
  };
}

function axisCoord(axis: Axis, event: PointerEvent): number {
  return axis === 'vertical' ? event.clientY : event.clientX;
}

function readScroll(scroller: HTMLElement, axis: Axis): number {
  return axis === 'vertical' ? scroller.scrollTop : scroller.scrollLeft;
}

function writeScroll(scroller: HTMLElement, axis: Axis, scroll: number): void {
  if (axis === 'vertical') {
    scroller.scrollTop = scroll;
  } else {
    scroller.scrollLeft = scroll;
  }
}

function createAxisElements(axis: Axis): AxisElements {
  const track = document.createElement('div');
  track.className = `lm-scrollbar-track is-${axis}`;
  const thumb = document.createElement('div');
  thumb.className = 'lm-scrollbar-thumb';
  track.appendChild(thumb);
  return { track, thumb };
}

/** 相对已定位宿主累计布局偏移（不用 getBoundingClientRect，避开祖先 transform 缩放影响） */
function offsetInHost(element: HTMLElement, host: HTMLElement): { left: number; top: number } {
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = element;
  while (node && node !== host) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
  }
  return { left, top };
}
