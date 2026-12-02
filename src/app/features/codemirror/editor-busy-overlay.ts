import { Component, DestroyRef, inject, input, signal } from '@angular/core';

const REVEAL_DELAY_MS = 300;

/** 立刻盖住防误操作；满 REVEAL_DELAY_MS 再淡入 scrim / 文案。 */
@Component({
  selector: 'app-editor-busy-overlay',
  template: `
    <div
      class="absolute inset-0 z-10 flex items-center justify-center"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div
        class="absolute inset-0 bg-(--app-overlay-scrim) transition-opacity duration-150 motion-reduce:transition-none"
        [class.opacity-100]="revealed()"
        [class.opacity-0]="!revealed()"
        aria-hidden="true"
      ></div>
      <div
        class="relative flex items-center gap-3 rounded-md bg-(--app-overlay-card) px-5 py-2.5 text-sm text-(--app-fg) transition-opacity duration-150 motion-reduce:transition-none"
        [class.opacity-100]="revealed()"
        [class.opacity-0]="!revealed()"
      >
        <span
          class="size-4 shrink-0 animate-spin rounded-full border-2 border-(--app-muted) border-t-(--app-fg) motion-reduce:animate-none"
          aria-hidden="true"
        ></span>
        {{ message() }}
      </div>
    </div>
  `,
})
export class EditorBusyOverlay {
  readonly message = input.required<string>();
  readonly revealed = signal(false);

  constructor() {
    const timer = window.setTimeout(() => {
      this.revealed.set(true);
    }, REVEAL_DELAY_MS);
    inject(DestroyRef).onDestroy(() => {
      window.clearTimeout(timer);
    });
  }
}
