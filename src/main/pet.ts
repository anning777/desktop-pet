// 小人窗口：位置、物理、行为状态机、气泡队列
import { BrowserWindow, ipcMain, powerMonitor, screen, type Rectangle } from 'electron';
import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import type { BubbleMsg, Effect, Hover, PetInit, PetView, Pose, Settings, SpriteManifest, SpriteMask } from '../shared/ipc';
import { classifyClick, CONFIRM_MS, NO_CLICKS, POKE_CALM_MS, type ClickState } from '../shared/clicks';
import { NOT_PRESSING, stepPress, type PressEvent, type PressState } from '../shared/press';
import { BODY_HALF_W, BUBBLE_SPACE, clampFoot, flightHeight, onAnyScreen, SPRITE_H, walkSpan, WIN_W } from '../shared/placement';
import { isPrimaryButtonDown } from './win32';
import { lockNavigation } from './windows';

const GRAVITY = 2600; // 逻辑像素/秒²
const FRAME_MS = 33;
const AWAY_SLEEP_SEC = 300;

const DRAG_THRESHOLD = 5;
/** 鼠标在小人身上时多久看一次鼠标主键（毫秒）；一次点击按住一般 50 毫秒以上 */
const BUTTON_POLL_MS = 10;
/** 按键早已松开、页面的松开却一直没来：过这么久按松开收尾（毫秒） */
const STALE_PRESS_MS = 500;
/** 收尾以后，等那条迟到的页面松开最多等这么久（毫秒）；过了就当它不会来了 */
const LATE_UP_MS = 1000;

type Mode = 'idle' | 'walk' | 'sit' | 'sleep' | 'drag' | 'fall' | 'react' | 'hidden';

export interface SayOptions {
  voiceUrl?: string | null;
  /** 安静模式下也要说（比如对方主动双击后的回应） */
  force?: boolean;
  /** 对方点出来的回应：顶掉正在说的和排着的，马上说这一句 */
  replace?: boolean;
}

export interface PetEvents {
  click: [];
  /** 刚才那一下单击其实是双击或连戳的开头，别再为它说话 */
  clickCancelled: [];
  pokeTooMuch: [];
  dblclick: [];
  contextMenu: [];
  dragged: [];
  dropped: [fallHeight: number];
  userBack: [awayMs: number];
  landedFirstTime: [];
}

export class Pet extends EventEmitter<PetEvents> {
  readonly win: BrowserWindow;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private mode: Mode = 'idle';
  private view: PetView = { pose: 'idle', facing: 'right', outfit: 'default' };
  private spriteH: number;
  private loop: NodeJS.Timeout | null = null;
  private decide: NodeJS.Timeout | null = null;
  private walkTarget = 0;
  private walkStart = 0;
  private tilt = 0;
  private room = { left: -1, right: -1, top: -1 };
  private lastStep = 0;
  private grab = { dx: 0, dy: 0 };
  private press: { at: number; cx: number; cy: number } | null = null;
  private samples: { t: number; x: number; y: number }[] = [];
  private fallStartY = 0;
  private entering = false;
  private clicks: ClickState = NO_CLICKS;
  private pendingDblclick: NodeJS.Timeout | null = null;
  private pokeCalm: NodeJS.Timeout | null = null;
  private quietUntil = 0;
  private sleepingForAway = false;
  private awaySince = 0;
  private bubbleQueue: { msg: BubbleMsg; voiceUrl?: string | null }[] = [];
  private bubbleTimer: NodeJS.Timeout | null = null;
  private bubbleShowing = false;
  private hiddenForFullscreen = false;
  /** 页面报告的鼠标位置：在小人身上、在气泡上，或者都不在 */
  private hover: Hover = null;
  private buttonTimer: NodeJS.Timeout | null = null;
  private buttonDown = false;
  /** 读按键最后一次看到按着的时间、这次按下开始的时间、上次收尾的时间（单调时钟，不受系统校时影响） */
  private lastSeenDownAt = 0;
  private heldSince = 0;
  private endedAt = 0;
  /** 按下、松开两路合起来的状态（src/shared/press.ts） */
  private pressState: PressState = NOT_PRESSING;
  /** 按住小人后看是不是拖起来了 */
  private dragWatch: NodeJS.Timeout | null = null;

  constructor(
    private readonly manifest: SpriteManifest,
    private readonly masks: Record<string, SpriteMask>,
    private settings: Settings,
    start: { x: number; y: number } | undefined,
    /** 第一次打开时为 false：先等入场下落，落地后再开始平时的走动 */
    startIdle = true,
  ) {
    super();
    this.spriteH = SPRITE_H[settings.size];
    const area = screen.getPrimaryDisplay().workArea;
    this.x = start?.x ?? area.x + area.width * 0.75;
    this.y = start?.y ?? area.y + area.height;
    this.clampToScreen();
    if (settings.gravity) this.y = this.floorY();
    this.win = new BrowserWindow({
      ...this.bounds(),
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      hasShadow: false,
      alwaysOnTop: true,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/pet.js'),
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });
    this.win.setAlwaysOnTop(true, 'screen-saver');
    lockNavigation(this.win);
    this.setPassthrough(true);
    this.win.loadFile(join(__dirname, '../renderer/pet/pet.html'));
    this.bindIpc();
    // 换显示器、改缩放、任务栏挪位置后，把小人放回屏幕里的地面上
    // 窗口没了：停掉所有计时，之后的显示器事件、每秒检查都不再碰它
    this.win.on('closed', () => {
      this.stopLoop();
      this.clearDecide();
      if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
      if (this.pokeCalm) clearTimeout(this.pokeCalm);
      if (this.pendingDblclick) clearTimeout(this.pendingDblclick);
      this.stopButtonWatch();
      this.stopDragWatch();
    });
    screen.on('display-added', () => this.settle());
    screen.on('display-removed', () => this.settle());
    screen.on('display-metrics-changed', () => this.settle());
    this.clampToScreen();
    this.place();
    // 启动后马上开始发呆、走动的循环；第一次打开时等入场落地后由 land() 开始。
    // tests/guards.test.ts 守着这一行，免得重启后小人一直站着不动
    if (startIdle) this.toIdle();
  }

  // ───────── 对外 ─────────

  /** 第一次打开：从屏幕顶上掉下来 */
  enterFromTop(): void {
    const area = screen.getPrimaryDisplay().workArea;
    this.x = area.x + area.width / 2;
    this.y = area.y + this.spriteH * 0.2;
    this.entering = true;
    this.startFall(0, 0);
  }

  /** 脚底中心点（逻辑像素），用来找小人所在那块屏幕、判断那块屏幕是不是在全屏 */
  get footPoint(): { x: number; y: number } {
    return { x: Math.round(this.x), y: Math.round(this.y - 1) };
  }

  get position(): { x: number; y: number } {
    return { x: Math.round(this.x), y: Math.round(this.y) };
  }

  get isQuiet(): boolean {
    return Date.now() < this.quietUntil;
  }

  /** 对方正在用电脑、小人看得见、不在安静模式 */
  get canTalk(): boolean {
    return !this.isQuiet && !this.hiddenForFullscreen && this.mode !== 'sleep';
  }

  setOutfit(outfit: string): void {
    if (this.view.outfit === outfit) return;
    this.view = { ...this.view, outfit };
    this.sendView();
  }

  applySettings(settings: Settings): void {
    const sizeChanged = settings.size !== this.settings.size;
    const gravityChanged = settings.gravity !== this.settings.gravity;
    this.settings = settings;
    if (sizeChanged) {
      this.spriteH = SPRITE_H[settings.size];
      this.clampToScreen();
      this.place();
      this.sendInit();
    }
    if (gravityChanged && this.mode !== 'drag' && this.mode !== 'hidden') {
      // 打开重力：悬在半空的掉下去；关掉重力：走到一半的停下
      if (settings.gravity && this.y < this.floorY() - 1) this.startFall(0, 0);
      else if (!settings.gravity && this.mode === 'fall') {
        this.clampToScreen();
        this.place();
        this.land();
      } else if (!settings.gravity && this.mode === 'walk') this.toIdle();
    }
  }

  get onFloor(): boolean {
    return this.y >= this.floorY() - 1;
  }

  quietFor(ms: number): void {
    this.quietUntil = Date.now() + ms;
    this.stopPoking();
    this.clearBubbles();
    this.goSleep();
  }

  endQuiet(): void {
    if (!this.isQuiet) return;
    this.quietUntil = 0;
    this.wake();
  }

  /** 回到鼠标所在那块屏幕的地面（双屏时在哪块屏幕上点的菜单就回到哪块） */
  backToFloor(): void {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    this.x = area.x + area.width * 0.75;
    this.y = area.y + area.height;
    this.press = null;
    this.mode = 'idle';
    this.setPassthrough(true);
    this.setTilt(0);
    this.toIdle();
    this.place();
  }

  /** 做一个动作，持续 ms 后回到发呆 */
  react(pose: Pose, ms: number, effect?: Effect): void {
    if (this.mode === 'drag' || this.mode === 'fall' || this.mode === 'hidden') return;
    if (this.isQuiet && pose !== 'sleep') return;
    this.stopLoop();
    this.clearDecide();
    this.mode = 'react';
    this.setPose(pose);
    if (effect) this.effect(effect);
    this.decide = setTimeout(() => this.toIdle(), ms);
  }

  effect(effect: Effect): void {
    this.send('pet:effect', effect);
  }

  say(text: string, opts: SayOptions = {}): void {
    if (!opts.force && (this.isQuiet || this.hiddenForFullscreen)) return;
    if (opts.replace) {
      this.bubbleQueue = [];
      if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
      this.bubbleShowing = false;
      this.send('pet:stop-voice');
    }
    const ms = Math.min(9000, Math.max(2800, text.length * 230 + 1800));
    if (this.bubbleQueue.length >= 3) this.bubbleQueue.shift();
    this.bubbleQueue.push({ msg: { text, ms }, voiceUrl: opts.voiceUrl });
    if (!this.bubbleShowing) this.nextBubble();
  }

  /** 每秒调用：朝向鼠标、离开电脑睡着、回来醒来、全屏隐藏 */
  slowTick(fullscreenBusy: boolean): void {
    if (this.win.isDestroyed()) return;
    const hide = this.settings.hideOnFullscreen && fullscreenBusy;
    if (hide !== this.hiddenForFullscreen) {
      this.hiddenForFullscreen = hide;
      if (hide) {
        this.win.hide();
        this.stopLoop();
        this.clearDecide();
        this.clearBubbles();
        this.press = null;
        this.stopButtonWatch();
        this.stopDragWatch();
        this.pressState = NOT_PRESSING;
        this.setTilt(0);
        this.setPassthrough(true);
        this.mode = 'hidden';
      } else {
        this.mode = 'idle';
        this.settle();
        this.win.showInactive();
        this.win.setAlwaysOnTop(true, 'screen-saver');
        // 告诉页面鼠标现在在窗口里的哪儿，让它马上重新报告（藏起来期间的报告都没收，之前记的位置也过时了）
        const c = screen.getCursorScreenPoint();
        const b = this.win.getBounds();
        const inside = c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height;
        this.send('pet:mouse-at', inside ? { x: c.x - b.x, y: c.y - b.y } : null);
        this.toIdle();
      }
    }
    if (this.hiddenForFullscreen) return;

    if (this.quietUntil !== 0 && !this.isQuiet) {
      this.quietUntil = 0;
      this.wake();
    }

    const idleSec = powerMonitor.getSystemIdleTime();
    if (idleSec >= AWAY_SLEEP_SEC && !this.sleepingForAway && (this.mode === 'idle' || this.mode === 'sit' || this.mode === 'walk')) {
      this.sleepingForAway = true;
      this.awaySince = Date.now() - idleSec * 1000;
      this.goSleep();
    } else if (idleSec < 3 && this.sleepingForAway) {
      this.sleepingForAway = false;
      if (!this.isQuiet) {
        this.wake();
        this.emit('userBack', Date.now() - this.awaySince);
      }
    }

    if (this.mode === 'idle' || this.mode === 'sit') {
      const c = screen.getCursorScreenPoint();
      if (Math.abs(c.x - this.x) > this.spriteH * 0.3) this.face(c.x < this.x ? 'left' : 'right');
    }
  }

  // ───────── 行为 ─────────

  private toIdle(): void {
    this.stopLoop();
    this.clearDecide();
    if (this.isQuiet || this.sleepingForAway) {
      this.goSleep();
      return;
    }
    this.mode = 'idle';
    this.setPose('idle');
    this.decide = setTimeout(() => this.next(), rand(4000, 10000));
  }

  private next(): void {
    const r = Math.random();
    if (r < 0.42) {
      if (this.settings.gravity) this.startWalk();
      else this.toIdle();
    } else if (r < 0.52) {
      if (this.onFloor) this.sit();
      else this.toIdle();
    }
    else if (r < 0.57) this.react('stretch', 2200);
    else if (r < 0.6) this.react('wave', 1800);
    else if (r < 0.63) this.react('flex', 2000);
    else if (r < 0.65) this.react('surprised', 1800, 'bounce');
    else this.toIdle();
  }

  private startWalk(): void {
    const [min, max] = this.spanLimits(false);
    const dist = rand(this.spriteH * 0.8, this.spriteH * 3) * (Math.random() < 0.5 ? -1 : 1);
    this.walkTarget = clamp(this.x + dist, min, max);
    if (Math.abs(this.walkTarget - this.x) < 10) return this.toIdle();
    this.mode = 'walk';
    this.face(this.walkTarget < this.x ? 'left' : 'right');
    this.setPose('walk');
    this.walkStart = Date.now();
    this.startLoop();
  }

  private sit(): void {
    this.mode = 'sit';
    this.setPose('sit');
    this.decide = setTimeout(() => this.toIdle(), rand(10000, 30000));
  }

  private goSleep(): void {
    // 拖着或正在掉：不打断物理，落地后 toIdle 发现在安静 / 离开就会接着睡
    if (this.mode === 'drag' || this.mode === 'fall') return;
    this.stopLoop();
    this.clearDecide();
    this.mode = 'sleep';
    this.setPose('sleep');
  }

  private wake(): void {
    if (this.mode !== 'sleep') return;
    this.mode = 'idle';
    this.react('stretch', 2000);
  }

  // ───────── 物理 ─────────

  private startLoop(): void {
    if (this.loop) return;
    this.lastStep = Date.now();
    this.loop = setInterval(() => this.step(), FRAME_MS);
  }

  private stopLoop(): void {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }

  private step(): void {
    if (this.win.isDestroyed()) return this.stopLoop();
    const now = Date.now();
    const dt = Math.min(0.05, (now - this.lastStep) / 1000);
    this.lastStep = now;

    if (this.mode === 'drag') {
      if (!isPrimaryButtonDown()) return this.endDrag();
      const c = screen.getCursorScreenPoint();
      const target = screen.getDisplayNearestPoint(c).workArea;
      this.x = c.x - this.grab.dx;
      this.y = Math.min(c.y - this.grab.dy, target.y + target.height);
      this.samples.push({ t: now, x: this.x, y: this.y });
      while (this.samples.length > 0 && now - (this.samples[0]?.t ?? now) > 100) this.samples.shift();
      const first = this.samples[0];
      const vx = first && now - first.t > 10 ? ((this.x - first.x) / (now - first.t)) * 1000 : 0;
      this.setTilt(this.tilt + (clamp(vx * 0.02, -35, 35) - this.tilt) * 0.25);
    } else if (this.mode === 'fall') {
      this.vy += GRAVITY * dt;
      this.setTilt(this.tilt + (clamp(this.vx * 0.012, -25, 25) - this.tilt) * 0.2);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const [minX, maxX] = this.spanLimits(true);
      if (this.x < minX || this.x > maxX) {
        this.x = clamp(this.x, minX, maxX);
        this.vx = -this.vx * 0.4;
      }
      const floor = this.floorY();
      if (this.y >= floor) {
        this.y = floor;
        if (this.vy > 900) {
          this.vy = -this.vy * 0.28;
          this.vx *= 0.6;
          this.effect('squash');
        } else {
          // 落地时脚要踩在某块屏幕上；万一不在（屏幕布局刚变过），放回最近的那块
          if (!onAnyScreen(screen.getAllDisplays().map((d) => d.workArea), this.x, this.y - 1)) this.clampToScreen();
          this.place();
          return this.land();
        }
      }
    } else if (this.mode === 'walk') {
      const remaining = Math.abs(this.walkTarget - this.x);
      const ease = Math.min(1, (now - this.walkStart) / 300, Math.max(0.35, remaining / (this.spriteH * 0.15)));
      const speed = this.spriteH * 0.4 * ease;
      const dir = Math.sign(this.walkTarget - this.x);
      this.x += dir * speed * dt;
      const [minX, maxX] = this.spanLimits(false);
      const outside = this.x < minX || this.x > maxX;
      if (outside) this.x = clamp(this.x, minX, maxX);
      if (outside || (dir > 0 && this.x >= this.walkTarget) || (dir < 0 && this.x <= this.walkTarget) || dir === 0) {
        if (!outside) this.x = this.walkTarget;
        this.place();
        return this.toIdle();
      }
    } else {
      return this.stopLoop();
    }
    this.place();
  }

  private startFall(vx: number, vy: number): void {
    this.clearDecide();
    this.mode = 'fall';
    this.vx = vx;
    this.vy = vy;
    this.fallStartY = this.y;
    this.setPose('fall');
    this.startLoop();
  }

  private land(): void {
    this.stopLoop();
    this.mode = 'idle';
    const height = this.y - this.fallStartY;
    this.setTilt(0);
    this.effect('squash');
    if (height > this.spriteH * 0.5 || this.entering) this.effect('dust');
    if (this.entering) {
      this.entering = false;
      if (this.isQuiet || this.sleepingForAway) this.goSleep();
      else this.react('wave', 3000);
      this.emit('landedFirstTime');
      return;
    }
    this.toIdle();
    this.emit('dropped', height);
  }

  // ───────── 鼠标 ─────────

  private bindIpc(): void {
    const from = (e: Electron.IpcMainEvent) => !this.win.isDestroyed() && e.sender === this.win.webContents;
    ipcMain.on('pet:ready', (e) => from(e) && this.sendInit());
    ipcMain.on('pet:hover', (e, hover: unknown) => {
      // 藏起来时（全屏）不收迟到的位置报告，免得点别的程序也算点了小人
      if (!from(e) || !isHover(hover) || this.mode === 'hidden') return;
      this.hover = hover;
      if (this.mode !== 'drag') this.setPassthrough(hover === null, true);
      if (hover !== null) this.watchButton();
    });
    ipcMain.on('pet:pointer', (e, kind: unknown, at: unknown) => {
      if (!from(e) || (kind !== 'down' && kind !== 'up') || !isHover(at) || this.mode === 'hidden') return;
      this.feedPress(kind === 'down' ? { kind, at, fromPage: true } : { kind, at });
    });
    ipcMain.on('pet:menu', (e) => from(e) && this.emit('contextMenu'));
  }

  /**
   * 鼠标在小人或气泡上时，每 10 毫秒读一次鼠标主键，补上页面没收到的按下（src/shared/press.ts）。
   * 小人窗口不能获得焦点，Windows 有时会把点它的"按下"吞掉、只给页面"松开"，只靠页面会戳不动、拖不动。
   */
  private watchButton(): void {
    if (this.buttonTimer) return;
    // 移到小人身上时已经按着（比如拖着别的东西经过）不算按到小人
    this.buttonDown = isPrimaryButtonDown();
    this.buttonTimer = setInterval(() => this.checkButton(), BUTTON_POLL_MS);
  }

  private checkButton(): void {
    if (this.win.isDestroyed()) return this.stopButtonWatch();
    const now = performance.now();
    const down = isPrimaryButtonDown();
    // 只报按下；松开只认页面的（读按键的松开和页面的松开对不上号，会把一次点击算成两次）
    if (down && !this.buttonDown) this.feedPress({ kind: 'down', at: this.hover, fromPage: false });
    // 刚松开：页面没收到这次按下（被吞了），鼠标又不在小人身上——页面收不到这次松开，当场收尾
    const released = !down && this.buttonDown;
    if (down) this.lastSeenDownAt = now;
    this.buttonDown = down;
    const { held, pageSawDown } = this.pressState;
    if (released && held !== undefined && !pageSawDown && this.hover === null) this.feedPress({ kind: 'end' });
    // 按键早已松开、页面的松开却一直没来：收尾，免得下一次点击被当成这次的继续
    else if (!down && held !== undefined && now - Math.max(this.heldSince, this.lastSeenDownAt) >= STALE_PRESS_MS) this.feedPress({ kind: 'end' });
    if (!down && this.hover === null && this.pressState.held === undefined && this.mode !== 'drag') this.stopButtonWatch();
  }

  private stopButtonWatch(): void {
    if (this.buttonTimer) clearInterval(this.buttonTimer);
    this.buttonTimer = null;
    this.pressState = { ...this.pressState, held: undefined };
  }

  private feedPress(e: PressEvent): void {
    const now = performance.now();
    // 收尾后迟到的页面松开过了时限还没来，就当它不会来了：之后只收到松开的轻点照常算
    if (this.pressState.lateUpExpected && now - this.endedAt > LATE_UP_MS) this.pressState = { ...this.pressState, lateUpExpected: false };
    const r = stepPress(this.pressState, e);
    if (this.pressState.held === undefined && r.state.held !== undefined) this.heldSince = now;
    if (e.kind === 'end' && r.state.lateUpExpected) this.endedAt = now;
    this.pressState = r.state;
    for (const action of r.actions) {
      if (action === 'press') this.pointerDown();
      else if (action === 'release') this.pointerUp();
      else this.skipBubble();
    }
  }

  private stopDragWatch(): void {
    if (this.dragWatch) clearInterval(this.dragWatch);
    this.dragWatch = null;
  }

  private pointerDown(): void {
    this.send('pet:pressed');
    const c = screen.getCursorScreenPoint();
    this.press = { at: Date.now(), cx: c.x, cy: c.y };
    this.grab = { dx: c.x - this.x, dy: c.y - this.y };
    // 按住后移动超过阈值才算拖
    this.stopDragWatch();
    this.dragWatch = setInterval(() => {
      if (!this.press || !isPrimaryButtonDown() || this.win.isDestroyed()) return this.stopDragWatch();
      const p = screen.getCursorScreenPoint();
      if (Math.hypot(p.x - this.press.cx, p.y - this.press.cy) > DRAG_THRESHOLD) {
        this.stopDragWatch();
        this.beginDrag();
      }
    }, 16);
  }

  private pointerUp(): void {
    const press = this.press;
    this.press = null;
    if (this.mode === 'drag') return this.endDrag();
    if (!press) return;
    // 安静的时候点它不做任何反应（右键菜单里可以结束安静）
    if (this.isQuiet) {
      this.stopPoking();
      return;
    }
    const { kind, state } = classifyClick(this.clicks, Date.now());
    this.clicks = state;

    // 连戳：只在刚开始时委屈一次、说一句；之后每戳一下只抖一下，不再冒气泡
    if (kind === 'pokeStart' || kind === 'poke') {
      if (this.pendingDblclick) clearTimeout(this.pendingDblclick);
      this.pendingDblclick = null;
      if (this.pokeCalm) clearTimeout(this.pokeCalm);
      this.pokeCalm = setTimeout(() => this.endPoking(), POKE_CALM_MS);
      if (kind === 'poke') {
        this.effect('shake');
        return;
      }
      this.sleepingForAway = false;
      if (this.mode === 'sleep') this.mode = 'idle';
      this.react('pout', 60_000, 'shake');
      this.emit('clickCancelled');
      this.emit('pokeTooMuch');
      return;
    }

    // 双击：先等一会儿，确认后面没有第三下（那就是连戳）再打开纸条本
    if (kind === 'double') {
      this.emit('clickCancelled');
      this.pendingDblclick = setTimeout(() => {
        this.pendingDblclick = null;
        this.emit('dblclick');
      }, CONFIRM_MS);
      return;
    }
    if (this.mode === 'sleep') {
      this.sleepingForAway = false;
      this.mode = 'idle';
    }
    this.react('happy', 1600, 'bounce');
    this.emit('click');
  }

  private endPoking(): void {
    this.pokeCalm = null;
    this.clicks = NO_CLICKS;
    // 只结束连戳的委屈；这期间换成了别的动作（比如喝水提醒）就不打断它
    if (this.mode === 'react' && this.view.pose === 'pout') this.toIdle();
  }

  /** 进入安静时连戳立刻结束，之后的点击也不再抖 */
  private stopPoking(): void {
    if (this.pokeCalm) clearTimeout(this.pokeCalm);
    this.pokeCalm = null;
    if (this.pendingDblclick) clearTimeout(this.pendingDblclick);
    this.pendingDblclick = null;
    this.clicks = NO_CLICKS;
  }

  private beginDrag(): void {
    if (this.mode === 'hidden') return;
    this.press = null;
    this.clearDecide();
    this.mode = 'drag';
    this.samples = [];
    this.setPassthrough(false);
    this.setPose('drag');
    this.startLoop();
    this.emit('dragged');
  }

  private endDrag(): void {
    this.setPassthrough(true);
    const s = this.samples;
    let vx = 0;
    let vy = 0;
    const first = s[0];
    const last = s[s.length - 1];
    if (first && last && last.t - first.t > 10) {
      vx = ((last.x - first.x) / (last.t - first.t)) * 1000;
      vy = ((last.y - first.y) / (last.t - first.t)) * 1000;
    }
    if (!this.settings.gravity) {
      this.mode = 'idle';
      this.setTilt(0);
      this.clampToScreen();
      this.place();
      this.effect('squash');
      this.toIdle();
      this.emit('dropped', 0);
      return;
    }
    this.startFall(clamp(vx, -2500, 2500), clamp(vy, -2500, 2500));
  }

  // ───────── 气泡 ─────────

  private nextBubble(): void {
    const item = this.bubbleQueue.shift();
    if (!item) {
      this.bubbleShowing = false;
      this.send('pet:bubble', null);
      return;
    }
    this.bubbleShowing = true;
    this.send('pet:bubble', item.msg);
    if (item.voiceUrl && this.settings.voice) this.send('pet:play', item.voiceUrl, this.settings.volume);
    this.bubbleTimer = setTimeout(() => this.nextBubble(), item.msg.ms);
  }

  private skipBubble(): void {
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    this.nextBubble();
  }

  private clearBubbles(): void {
    this.bubbleQueue = [];
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    this.bubbleShowing = false;
    this.send('pet:bubble', null);
  }

  // ───────── 窗口 ─────────

  private winW(): number {
    return WIN_W;
  }

  private bounds(): Rectangle {
    const w = this.winW();
    const h = BUBBLE_SPACE + this.spriteH + BUBBLE_SPACE;
    return { x: Math.round(this.x - w / 2), y: Math.round(this.y - this.spriteH - BUBBLE_SPACE), width: w, height: h };
  }

  private place(): void {
    const b = this.bounds();
    this.win.setBounds(b);
    // 窗口有多少露在当前屏幕外面：页面据此把气泡挪回屏幕里，贴着屏幕顶时把气泡放到脚下。
    // 双屏时也按脚下这一块屏幕算：气泡整个留在一块屏幕上，不会被两块屏幕中间的边框切开
    const a = this.area();
    const room = {
      left: Math.max(0, a.x - b.x),
      right: Math.max(0, b.x + b.width - (a.x + a.width)),
      top: Math.max(0, a.y - b.y),
    };
    if (room.left !== this.room.left || room.right !== this.room.right || room.top !== this.room.top) {
      this.room = room;
      this.send('pet:room', room);
    }
  }

  /**
   * 走路、空中飞的时候中心点的左右范围：身体贴到这一片屏幕的最左、最右边。
   * 左右双屏时走路能走到地面一样高的隔壁屏幕；被扔出去能飞到隔壁屏幕
   */
  private spanLimits(flying: boolean): [number, number] {
    const area = this.area();
    const span = walkSpan(
      screen.getAllDisplays().map((d) => d.workArea),
      area,
      flying ? flightHeight(area, this.y) : undefined,
    );
    const half = this.spriteH * BODY_HALF_W;
    return [span.left + half, span.right - half];
  }

  /** 脚底所在那块屏幕的可用区域 */
  private area(): Rectangle {
    return screen.getDisplayNearestPoint(this.footPoint).workArea;
  }

  private floorY(): number {
    const a = this.area();
    return a.y + a.height;
  }

  /** 放回当前所在屏幕的范围内；不在拖、不在掉的话贴到地面 */
  private settle(): void {
    if (this.win.isDestroyed()) return;
    this.clampToScreen();
    if (this.settings.gravity && this.mode !== 'drag' && this.mode !== 'fall') this.y = this.floorY();
    this.place();
    if (this.mode === 'walk') this.toIdle();
  }

  /** 点击穿透只在这里设置，并告诉页面实际状态，免得两边记的不一样 */
  private setPassthrough(ignore: boolean, fromPage = false): void {
    // 穿透时就当鼠标不在小人身上，等页面下次报告位置
    if (ignore) this.hover = null;
    this.win.setIgnoreMouseEvents(ignore, { forward: true });
    // 只在主进程自己改的时候告诉页面（页面会马上重新报告鼠标在哪儿）。
    // 不回应页面自己的报告：回应晚到时会把页面后来的报告冲掉，透明处就一直点不穿
    if (!fromPage) this.send('pet:passthrough', ignore);
  }

  /** 放回当前屏幕：身体可以贴到左右边和顶边，脚不低于地面 */
  private clampToScreen(): void {
    const p = clampFoot({ x: this.x, y: this.y }, this.area(), this.spriteH);
    this.x = p.x;
    this.y = p.y;
  }

  /** 给小人页面发消息只走这里：窗口已经关掉就不发（否则主进程会报错弹窗） */
  private send(channel: string, ...args: unknown[]): void {
    if (!this.win.isDestroyed()) this.win.webContents.send(channel, ...args);
  }

  private setTilt(deg: number): void {
    const next = Math.abs(deg) < 0.5 ? 0 : Math.round(deg * 10) / 10;
    if (next === this.tilt) return;
    this.tilt = next;
    this.send('pet:tilt', next);
  }

  private face(facing: PetView['facing']): void {
    if (this.view.facing === facing) return;
    this.view = { ...this.view, facing };
    this.sendView();
  }

  private setPose(pose: Pose): void {
    this.view = { ...this.view, pose };
    this.sendView();
  }

  private sendView(): void {
    this.send('pet:view', this.view);
  }

  private sendInit(): void {
    const init: PetInit = { manifest: this.manifest, masks: this.masks, spriteHeight: this.spriteH, bubbleSpace: BUBBLE_SPACE, view: this.view };
    this.send('pet:init', init);
    // 页面刚加载好：把窗口露在屏幕外的情况补发一次（之前算的那次页面还没准备好）
    this.send('pet:room', this.room);
    if (!this.win.isVisible() && !this.hiddenForFullscreen) this.win.showInactive();
  }

  private clearDecide(): void {
    if (this.decide) clearTimeout(this.decide);
    this.decide = null;
  }
}

function isHover(v: unknown): v is Hover {
  return v === 'body' || v === 'bubble' || v === null;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
