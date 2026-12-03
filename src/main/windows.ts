// 每个窗口建好后都要调用：页面不许跳到别的地址、不许开新窗口。tests/guards.test.ts 会核对每个窗口都调用了。
import type { BrowserWindow } from 'electron';

export function lockNavigation(win: BrowserWindow): void {
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
