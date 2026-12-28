import { Component } from '@angular/core';

import { WorkbenchPage } from '@/app/features/workbench/workbench.page';
import { AppToastHost } from '@/app/shared/ui/app-toast-host';

@Component({
  selector: 'app-root',
  imports: [WorkbenchPage, AppToastHost],
  template: `
    <app-workbench-page />
    <app-toast-host />
  `,
})
export class AppComponent {}
