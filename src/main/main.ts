// 入口：只允许开一个；建小人、纸条本、托盘，接上调度
import { app, dialog, Menu, nativeImage, screen, Tray, type MenuItemConstructorOptions } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { dateKey } from '../shared/content-engine';
import type { Settings } from '../shared/ipc';
import { buildMasks, iconFile, loadContent, loadManifest } from './assets';
import { Book } from './book';
import { Director } from './director';
import { Pet } from './pet';
import { openRecorder } from './recorder';
import { Store } from './store';
import { isFullscreenOn } from './win32';

const QUIET_MS = 60 * 60 * 1000;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(start).catch((err: unknown) => {
    dialog.showErrorBox('小人出门卡住了', `刚出了点小状况，可以重新打开试试。还是不行的话，把这个窗口截图发给送你小人的人。

${String(err instanceof Error ? err.message : err)}`);
    app.quit();
  });
}

async function start(): Promise<void> {
  if (!app.isPackaged && process.argv.includes('--recorder')) return openRecorder();
  app.setAppUserModelId('desktop-pet.gift');
  const store = new Store(join(app.getPath('userData'), 'state.json'));
  // 存档暂时被别的程序占用：先等它，免得误当成第一次打开
  await store.waitForMain();
  const pack = loadContent();
  const manifest = loadManifest();
  const icon = existsSync(iconFile()) ? iconFile() : '';

  const pet = new Pet(manifest, buildMasks(manifest), store.state.settings, store.state.lastPos, Boolean(store.state.firstRunKey));
  let director: Director;
  const applySettings = (s: Settings) => {
    pet.applySettings(s);
  };
  const book = new Book(store, pack, () => director, applySettings, icon);
  director = new Director(pet, store, pack, manifest, (tab) => book.open(tab));

  const set = (patch: Partial<Settings>) => {
    store.state.settings = { ...store.state.settings, ...patch };
    store.save();
    applySettings(store.state.settings);
  };

  const menuTemplate = (): MenuItemConstructorOptions[] => {
    const s = store.state.settings;
    return [
      { label: '纸条本', click: () => book.open('notes') },
      { label: '那封信', click: () => book.open('letter') },
      { type: 'separator' },
      pet.isQuiet
        ? { label: '可以说话了', click: () => pet.endQuiet() }
        : { label: '安静一小时', click: () => pet.quietFor(QUIET_MS) },
      { label: '回到屏幕底下', click: () => pet.backToFloor() },
      {
        label: `${pack.petName}的大小`,
        submenu: (['small', 'medium', 'large'] as const).map((size) => ({
          label: { small: '小', medium: '中', large: '大' }[size],
          type: 'radio' as const,
          checked: s.size === size,
          click: () => set({ size }),
        })),
      },
      { label: '说话出声', type: 'checkbox', checked: s.voice, click: () => set({ voice: !s.voice }) },
      { label: '重力（关掉后拎到哪儿就待在哪儿）', type: 'checkbox', checked: s.gravity, click: () => set({ gravity: !s.gravity }) },
      { label: '设置', click: () => book.open('settings') },
      { type: 'separator' },
      { label: `让${pack.petName}下班（退出）`, click: () => app.quit() },
    ];
  };

  const tray = new Tray(icon ? nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }) : nativeImage.createEmpty());
  tray.setToolTip(pack.petName);
  tray.on('click', () => book.open('notes'));
  // 每次弹出时现做菜单，安静状态、大小、声音这些勾选才是最新的
  tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate(menuTemplate())));
  pet.on('contextMenu', () => Menu.buildFromTemplate(menuTemplate()).popup({ window: pet.win }));
  // 小人窗口没了，整个程序就该退出（托盘、计时器都不再留着）
  pet.win.on('closed', () => {
    clearInterval(every);
    app.quit();
  });

  if (!store.state.firstRunKey) {
    store.state.firstRunKey = dateKey(new Date());
    store.save();
    pet.win.once('show', () => setTimeout(() => pet.enterFromTop(), 600));
  }

  director.start();

  let tick = 0;
  let fullscreen = false;
  const every = setInterval(() => {
    tick++;
    if (tick % 2 === 0) fullscreen = isFullscreenOn(screen.dipToScreenPoint(pet.footPoint));
    pet.slowTick(fullscreen);
    if (tick % 10 === 0) {
      store.state.lastPos = pet.position;
      store.save();
    }
  }, 1000);

  app.on('second-instance', () => book.open('notes'));
  app.on('before-quit', () => {
    store.state.lastPos = pet.position;
    store.flush();
  });
}
