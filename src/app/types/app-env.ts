/** 运行平台（来自系统环境；原生菜单分支与快捷键文案用） */
export const AppPlatform = {
  Mac: 'mac',
  Win: 'win',
  Linux: 'linux',
} as const;
export type AppPlatform = (typeof AppPlatform)[keyof typeof AppPlatform];
