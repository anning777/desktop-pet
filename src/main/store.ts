// 保存在 %APPDATA%/<应用名>/state.json 的状态。每次同时写一份 state.json.bak。
// 主文件内容坏了：改名留着，用备份。主文件暂时读不了（被占用）：启动时先等它（waitForMain），
// 读到就用；等不到才用备份或从头开始，而且在原文件改名留存之前不写主文件，绝不覆盖它。
import { readFileSync, renameSync } from 'node:fs';
import type { ReminderId } from '../shared/content-engine';
import type { Settings } from '../shared/ipc';
import { writeFileAtomic } from './fsutil';

export interface State {
  /** 第一次打开的日期 YYYY-MM-DD；没有就是还没打开过 */
  firstRunKey?: string;
  /** 已经问过开机启动 */
  autostartAsked: boolean;
  seenNoteIds: string[];
  reminderLastFired: Partial<Record<ReminderId, number>>;
  /** 今天已经做过的事，日期变了就清空 */
  daily: { key: string; greeted: boolean; celebrated: string[]; noteHint: boolean };
  /** 催睡过的那一晚（凌晨 5 点前算前一天） */
  lastSleepNagNight?: string;
  /** 最近说过的台词原文，避免重复 */
  recentLines: string[];
  lastPos?: { x: number; y: number };
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = {
  size: 'medium',
  voice: true,
  volume: 0.8,
  drinkWater: { enabled: true, intervalMin: 60 },
  standUp: { enabled: true, intervalMin: 90 },
  activeHours: { start: '09:00', end: '22:30' },
  hideOnFullscreen: true,
  gravity: true,
};

function defaults(): State {
  return {
    autostartAsked: false,
    seenNoteIds: [],
    reminderLastFired: {},
    daily: { key: '', greeted: false, celebrated: [], noteHint: false },
    recentLines: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

type ReadResult = { kind: 'ok'; value: Partial<State> } | { kind: 'missing' } | { kind: 'corrupt' } | { kind: 'unreadable' };

/** missing：确实没有；corrupt：读得到但内容不对；unreadable：文件在但暂时读不了（被占用等） */
function readState(file: string): ReadResult {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'missing' } : { kind: 'unreadable' };
  }
  try {
    const saved: unknown = JSON.parse(text);
    return saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? { kind: 'ok', value: saved as Partial<State> } : { kind: 'corrupt' };
  } catch {
    return { kind: 'corrupt' };
  }
}

function merge(base: State, saved: Partial<State> | null): State {
  return saved
    ? { ...base, ...saved, daily: { ...base.daily, ...saved.daily }, settings: { ...base.settings, ...saved.settings } }
    : base;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Store {
  readonly state: State;
  /** 这次的状态从哪来：main 主文件、backup 备份、new 从头开始 */
  loadedFrom: 'main' | 'backup' | 'new';
  /** 主文件在但暂时读不了：在 waitForMain 读到它、或确认把它改名留存之前，不写主文件 */
  private mainUnreadable = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly file: string) {
    const main = readState(file);
    if (main.kind === 'corrupt') this.archiveMain();
    this.mainUnreadable = main.kind === 'unreadable';
    const backup = main.kind === 'ok' ? null : readState(`${file}.bak`);
    const saved = main.kind === 'ok' ? main.value : backup?.kind === 'ok' ? backup.value : null;
    this.loadedFrom = main.kind === 'ok' ? 'main' : backup?.kind === 'ok' ? 'backup' : 'new';
    this.state = merge(defaults(), saved);
  }

  /**
   * 启动时主文件暂时读不了（被别的程序占用）：每隔 intervalMs 重读，最多等 timeoutMs。
   * 读到了就用它（比备份新）；一直读不到，有备份就用备份，没备份就先把原文件改名留存再从头开始。
   * 在这之前不要判断是不是第一次打开，也不要保存。
   */
  async waitForMain(timeoutMs = 30_000, intervalMs = 500): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (this.mainUnreadable && Date.now() < deadline) {
      await sleep(intervalMs);
      const main = readState(this.file);
      if (main.kind === 'unreadable') continue;
      this.mainUnreadable = false;
      if (main.kind === 'ok') {
        Object.assign(this.state, merge(defaults(), main.value));
        this.loadedFrom = 'main';
      } else if (main.kind === 'corrupt') {
        this.archiveMain();
      }
    }
    // 等不到：有备份就让它覆盖主文件（两份平时一起写，内容一样）；没备份就先留存原文件
    if (this.mainUnreadable && (this.loadedFrom === 'backup' || this.archiveMain())) this.mainUnreadable = false;
  }

  /** 把读不出来的主文件改名留着；成功返回 true */
  private archiveMain(): boolean {
    try {
      renameSync(this.file, `${this.file}.unreadable-${Date.now()}`);
      return true;
    } catch {
      return false;
    }
  }

  /** 改完状态后调用；合并 1 秒内的多次保存 */
  save(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 1000);
  }

  /** 写失败（磁盘满、被占用）不让程序崩，下次保存再试 */
  flush(): boolean {
    clearTimeout(this.timer);
    if (this.mainUnreadable) {
      // 原文件还没读到也没留存：先试着留存，成功了才写
      if (this.loadedFrom === 'backup' || !this.archiveMain()) return false;
      this.mainUnreadable = false;
    }
    const json = JSON.stringify(this.state, null, 2);
    try {
      writeFileAtomic(this.file, json);
      writeFileAtomic(`${this.file}.bak`, json);
      return true;
    } catch (err) {
      console.error('保存状态失败，下次再试', err);
      return false;
    }
  }
}
