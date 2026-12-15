import {
  afterRenderEffect,
  Component,
  effect,
  type ElementRef,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';

export interface ContextMenuPosition {
  x: number;
  y: number;
}

const VIEWPORT_PADDING = 8;

/**
 * 通用右键菜单浮层壳：按视口边界防溢出定位；打开时监听外部点击 / Esc / 失焦关闭。
 * 菜单项通过默认 `<ng-content />` 传入（纯交互壳，不碰业务状态）。
 */
@Component({
  selector: 'app-context-menu',
  templateUrl: './app-context-menu.html',
})
export class AppContextMenu {
  readonly position = input<ContextMenuPosition | null>(null);
  readonly ariaLabel = input<string | undefined>(undefined);
  /** 面板附加宽度等 class，默认 min-w-44 */
  readonly panelClass = input('min-w-44');
  readonly closed = output<void>();

  private readonly menuEl = viewChild<ElementRef<HTMLElement>>('menuEl');
  readonly coords = linkedSignal(() => this.position());

  constructor() {
    afterRenderEffect(() => {
      const pos = this.coords();
      const el = this.menuEl()?.nativeElement;
      if (!pos || !el) {
        return;
      }
      const rect = el.getBoundingClientRect();
      const maxX = Math.max(VIEWPORT_PADDING, window.innerWidth - rect.width - VIEWPORT_PADDING);
      const maxY = Math.max(VIEWPORT_PADDING, window.innerHeight - rect.height - VIEWPORT_PADDING);
      const x = Math.min(Math.max(VIEWPORT_PADDING, pos.x), maxX);
      const y = Math.min(Math.max(VIEWPORT_PADDING, pos.y), maxY);
      if (x !== pos.x || y !== pos.y) {
        this.coords.set({ x, y });
      }
    });

    effect((onCleanup) => {
      if (!this.position()) {
        return;
      }

      const onPointerDown = (event: PointerEvent): void => {
        const el = this.menuEl()?.nativeElement;
        if (el && !el.contains(event.target as Node)) {
          this.closed.emit();
        }
      };

      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          this.closed.emit();
        }
      };

      const onBlur = (): void => {
        this.closed.emit();
      };

      document.addEventListener('pointerdown', onPointerDown, true);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onBlur);
      onCleanup(() => {
        document.removeEventListener('pointerdown', onPointerDown, true);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('blur', onBlur);
      });
    });
  }
}
