import { Injectable, signal } from '@angular/core';

export type AppToastKind = 'error' | 'warning' | 'success' | 'info';

export interface AppToastAction {
  label: string;
  run: () => void;
}

export interface AppToastItem {
  id: string;
  kind: AppToastKind;
  title: string;
  description: string | undefined;
  action: AppToastAction | undefined;
  /** 自动关闭时长 */
  durationMs: number;
}

export interface AppToastOptions {
  description?: string;
  durationMs?: number;
  action?: AppToastAction;
}

interface ToastTimer {
  handle: ReturnType<typeof setTimeout>;
  remainingMs: number;
  deadline: number;
  paused: boolean;
}

const DEFAULT_DISMISS_MS = 4000;

/**
 * 应用内 toast：顶栏文字提示。
 * 宿主为 `AppToastHost`（挂在 `app-root`）。
 */
@Injectable({ providedIn: 'root' })
export class AppToast {
  readonly items = signal<AppToastItem[]>([]);
  private readonly timers = new Map<string, ToastTimer>();

  error(title: string, description?: string): void {
    this.push('error', title, { description });
  }

  warning(message: string): void {
    this.push('warning', message);
  }

  success(title: string, options?: AppToastOptions): void {
    this.push('success', title, options);
  }

  info(title: string, options?: AppToastOptions): void {
    this.push('info', title, options);
  }

  /** 悬停暂停自动关闭倒计时 */
  pause(id: string): void {
    const timer = this.timers.get(id);
    if (!timer || timer.paused) {
      return;
    }
    clearTimeout(timer.handle);
    timer.remainingMs = Math.max(0, timer.deadline - Date.now());
    timer.paused = true;
  }

  /** 离开后按剩余时间继续 */
  resume(id: string): void {
    const timer = this.timers.get(id);
    if (!timer || !timer.paused) {
      return;
    }
    timer.paused = false;
    if (timer.remainingMs <= 0) {
      this.dismiss(id);
      return;
    }
    timer.deadline = Date.now() + timer.remainingMs;
    timer.handle = setTimeout(() => {
      this.dismiss(id);
    }, timer.remainingMs);
  }

  dismiss(id: string): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer.handle);
      this.timers.delete(id);
    }
    this.items.update((list) => list.filter((item) => item.id !== id));
  }

  private push(kind: AppToastKind, title: string, options?: AppToastOptions): void {
    const id = crypto.randomUUID();
    const durationMs = options?.durationMs ?? DEFAULT_DISMISS_MS;
    this.items.update((list) => [
      ...list,
      {
        id,
        kind,
        title,
        description: options?.description,
        action: options?.action,
        durationMs,
      },
    ]);
    this.timers.set(id, {
      handle: setTimeout(() => {
        this.dismiss(id);
      }, durationMs),
      remainingMs: durationMs,
      deadline: Date.now() + durationMs,
      paused: false,
    });
  }
}
