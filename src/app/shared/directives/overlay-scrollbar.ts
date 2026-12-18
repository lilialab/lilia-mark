import { Directive, ElementRef, inject, type OnDestroy } from '@angular/core';

import { OverlayScrollbarController } from './overlay-scrollbar-controller';

/**
 * 给滚动容器挂载自绘 overlay 滚动条；挂在滚动元素上，其父元素需已定位（position: relative 等）。
 */
@Directive({
  selector: '[appOverlayScrollbar]',
})
export class OverlayScrollbarDirective implements OnDestroy {
  private readonly controller: OverlayScrollbarController | null = null;

  constructor() {
    const scroller = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const host = scroller.parentElement;
    if (host) {
      this.controller = new OverlayScrollbarController(scroller, host);
    }
  }

  ngOnDestroy(): void {
    this.controller?.destroy();
  }
}
