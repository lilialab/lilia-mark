import { effect, inject, Injectable, signal } from '@angular/core';

import {
  loadEditorSession,
  saveEditorSession,
  takeBootEditorSession,
} from '@/app/lib/tauri/storage';
import type { EditorSession } from '@/app/types/editor-session';
import { sameEditorSession, workbenchSessionFromTabs } from '@/app/utils/editor-session';
import { reportStartupTiming, startupMark } from '@/app/utils/startup-timing';

import { WorkbenchStore } from '../workbench.store';

/**
 * 编辑会话编排（非 Store）：启动恢复 + 变更落盘。
 * 与 `WorkbenchPage` 同生命周期（providers）。
 */
@Injectable()
export class WorkbenchSessionService {
  private readonly workbenchStore = inject(WorkbenchStore);
  private lastSaved: EditorSession | null = null;

  /** 已恢复（或跳过）；此前不写盘、不显示空态 */
  readonly ready = signal(false);

  constructor() {
    void this.restore();
    this.persistOnChange();
  }

  /** 启动恢复标签：有预注入快照时同步完成，无需等待 IPC 往返。 */
  private restore(): void {
    const boot = takeBootEditorSession();
    if (boot !== null) {
      this.lastSaved = boot;
      this.workbenchStore.restoreFromSession(boot);
      this.finishRestore();
      return;
    }
    void this.restoreAsync();
  }

  private async restoreAsync(): Promise<void> {
    try {
      const session = await loadEditorSession();
      this.lastSaved = session;
      this.workbenchStore.restoreFromSession(session);
    } catch (error) {
      console.error(error);
    } finally {
      this.finishRestore();
    }
  }

  private finishRestore(): void {
    this.ready.set(true);
    startupMark('session-done');
    void reportStartupTiming();
  }

  /**
   * 会话落盘：依赖 `ready` + `tabs` + `activeId`。
   * 恢复完成前或与磁盘内容一致时不写；变更后才保存（未命名不入 paths）。
   */
  private persistOnChange(): void {
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const session = workbenchSessionFromTabs(
        this.workbenchStore.tabs(),
        this.workbenchStore.activeId(),
      );
      if (this.lastSaved !== null && sameEditorSession(session, this.lastSaved)) {
        return;
      }
      this.lastSaved = session;
      void saveEditorSession(session);
    });
  }
}
