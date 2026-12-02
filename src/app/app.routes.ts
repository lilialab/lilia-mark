import type { Routes } from '@angular/router';

import { WorkbenchPage } from './features/workbench/workbench.page';

/** 实质单页：仅主编辑路由。 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', component: WorkbenchPage },
  { path: '**', redirectTo: '' },
];
