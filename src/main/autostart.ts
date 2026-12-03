// 开机自动出现。只在对方明确打开或关闭这一项时改系统设置；改其他设置不碰它，
// 免得把对方在 Windows"启动应用"里关掉的又打开。tests/guards.test.ts 拦住别处直接调系统接口。
import { app } from 'electron';

/** 写进注册表 Run 的值名；卸载程序（build/installer.nsh）按这个名字删除 */
export const AUTOSTART_NAME = 'DesktopPet';

export function setAutostart(enabled: boolean): void {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: enabled, name: AUTOSTART_NAME });
}

/** 系统里实际会不会开机启动（对方在 Windows 里关掉了就是 false） */
export function isAutostartOn(): boolean {
  if (!app.isPackaged) return false;
  return app.getLoginItemSettings().executableWillLaunchAtLogin;
}
