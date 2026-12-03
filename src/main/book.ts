// 纸条本窗口：信、纸条、设置
import { BrowserWindow, ipcMain, screen } from 'electron';
import { join } from 'node:path';
import type { ContentPack } from '../shared/content-types';
import type { BookData, Settings } from '../shared/ipc';
import { sanitizeSettingsPatch } from '../shared/settings';
import { voiceUrl } from './assets';
import { isAutostartOn, setAutostart } from './autostart';
import type { Director } from './director';
import type { Store } from './store';
import { lockNavigation } from './windows';

type Tab = BookData['tab'];

export class Book {
  private win: BrowserWindow | null = null;
  private tab: Tab = 'notes';

  constructor(
    private readonly store: Store,
    private readonly pack: ContentPack,
    private readonly director: () => Director,
    private readonly onSettings: (s: Settings) => void,
    private readonly icon: string,
  ) {
    const from = (e: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) => this.win !== null && e.sender === this.win.webContents;
    ipcMain.handle('book:get', (e) => (from(e) ? this.data() : null));
    ipcMain.handle('book:save-settings', (e, patch: unknown) => {
      if (!from(e)) return this.store.state.settings;
      const next = { ...this.store.state.settings, ...sanitizeSettingsPatch(patch) };
      this.store.state.settings = next;
      this.store.save();
      this.onSettings(next);
      return next;
    });
    ipcMain.handle('book:set-autostart', (e, enabled: unknown) => {
      if (!from(e) || typeof enabled !== 'boolean') return isAutostartOn();
      setAutostart(enabled);
      return isAutostartOn();
    });
    ipcMain.handle('book:answer-autostart', (e, yes: unknown) => {
      if (!from(e) || typeof yes !== 'boolean') return;
      this.store.state.autostartAsked = true;
      this.store.save();
      setAutostart(yes);
    });
    ipcMain.on('book:seen', (e, ids: unknown) => {
      if (!from(e) || !Array.isArray(ids)) return;
      const known = new Set(this.pack.notes.map((n) => n.id));
      const seen = new Set(this.store.state.seenNoteIds);
      for (const id of ids) if (typeof id === 'string' && known.has(id)) seen.add(id);
      this.store.state.seenNoteIds = [...seen];
      this.store.save();
    });
  }

  open(tab: Tab): void {
    this.tab = tab;
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send('book:tab', tab);
      if (this.win.isMinimized()) this.win.restore();
      this.win.show();
      this.win.focus();
      return;
    }
    // 双屏时开在鼠标所在那块屏幕的正中（双击小人、点菜单、点托盘时鼠标就在那块屏幕上）；
    // 不给位置的话总是开在主屏上
    const width = 460;
    const height = 640;
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    this.win = new BrowserWindow({
      x: Math.round(area.x + Math.max(0, area.width - width) / 2),
      y: Math.round(area.y + Math.max(0, area.height - height) / 2),
      width,
      height,
      minWidth: 380,
      minHeight: 480,
      title: `${this.pack.petName}的纸条本`,
      icon: this.icon,
      autoHideMenuBar: true,
      backgroundColor: '#fff8ef',
      show: false,
      webPreferences: { preload: join(__dirname, '../preload/book.js'), sandbox: true, contextIsolation: true },
    });
    this.win.removeMenu();
    lockNavigation(this.win);
    this.win.once('ready-to-show', () => this.win?.show());
    this.win.on('closed', () => (this.win = null));
    this.win.loadFile(join(__dirname, '../renderer/book/book.html'));
  }

  private data(): BookData {
    const s = this.store.state;
    const { notes, lockedCount, nextInDays } = this.director().notesForBook();
    return {
      petName: this.pack.petName,
      recipientName: this.pack.recipientName,
      letter: {
        title: this.pack.letter.title,
        body: this.pack.letter.body,
        voiceUrl: (this.pack.letter.voice && voiceUrl(this.pack.letter.voice)) || undefined,
      },
      notes,
      lockedCount,
      nextInDays,
      settings: s.settings,
      autostart: isAutostartOn(),
      askAutostart: !s.autostartAsked,
      tab: this.tab,
    };
  }
}
