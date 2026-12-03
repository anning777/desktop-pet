// 主进程和两个页面之间传的消息

import type { Pose } from './content-types';
export { POSES, type Pose } from './content-types';

/** 姿势图：装扮 → 姿势 → 帧的地址（只有一帧的姿势也是数组） */
export type SpriteManifest = Record<string, Partial<Record<Pose, string[]>>>;

export type Effect = 'bounce' | 'squash' | 'shake' | 'confetti' | 'hearts' | 'dust';

export interface PetView {
  pose: Pose;
  facing: 'left' | 'right';
  outfit: string;
}

export interface BubbleMsg {
  text: string;
  ms: number;
}

/** 姿势图的不透明区域，用来判断鼠标是不是点在小人身上。data 是按行排的 '0'/'1' */
export interface SpriteMask {
  w: number;
  h: number;
  data: string;
}

export interface PetInit {
  manifest: SpriteManifest;
  /** 地址 → 不透明区域 */
  masks: Record<string, SpriteMask>;
  /** 小人显示高度（逻辑像素） */
  spriteHeight: number;
  /** 小人上方、下方各留给气泡的高度 */
  bubbleSpace: number;
  view: PetView;
}

export interface PetApi {
  onInit(cb: (init: PetInit) => void): void;
  onView(cb: (view: PetView) => void): void;
  onEffect(cb: (effect: Effect) => void): void;
  onBubble(cb: (bubble: BubbleMsg | null) => void): void;
  onPlay(cb: (url: string, volume: number) => void): void;
  /** 停掉正在放的录音（新的回应顶掉旧的时） */
  onStopVoice(cb: () => void): void;
  /** 被拎着晃、被扔出去转的角度（度，顺时针为正） */
  onTilt(cb: (deg: number) => void): void;
  /** 窗口左、右、上各有多少露在屏幕外（逻辑像素） */
  onRoom(cb: (room: { left: number; right: number; top: number }) => void): void;
  /** 主进程自己改了点击穿透（拖动、放下、藏起来）：页面要马上重新报告鼠标在哪儿 */
  onPassthrough(cb: (ignore: boolean) => void): void;
  /** 主进程判断出按在了小人身上：页面记下位置，连戳时小人在跳、在换动作也算点到 */
  onPressed(cb: () => void): void;
  /** 小人刚重新出现（全屏结束）：鼠标现在在窗口里的位置（不在窗口里为 null），页面据此重新报告 */
  onMouseAt(cb: (p: { x: number; y: number } | null) => void): void;
  /** 鼠标现在在小人的哪儿；不在小人和气泡上时让点击穿透 */
  setHover(hover: Hover): void;
  /**
   * 页面收到的鼠标主键按下、松开。松开只认这里的；按下还会由主进程读鼠标主键补上（src/shared/press.ts）：
   * 小人窗口不能获得焦点，Windows 有时会吞掉页面的"按下"，只靠页面会戳不动、拖不动
   */
  pointer(kind: 'down' | 'up', at: Hover): void;
  contextMenu(): void;
  ready(): void;
}

/** 鼠标在小人身上、在气泡上，或者都不在（透明处） */
export type Hover = 'body' | 'bubble' | null;

export interface Settings {
  size: 'small' | 'medium' | 'large';
  voice: boolean;
  /** 0–1 */
  volume: number;
  drinkWater: { enabled: boolean; intervalMin: number };
  standUp: { enabled: boolean; intervalMin: number };
  activeHours: { start: string; end: string };
  hideOnFullscreen: boolean;
  /** 开着：扔出去会掉到屏幕底下，平时到处走；关着：拎到哪儿就待在哪儿，不走动 */
  gravity: boolean;
}

export interface BookNote {
  id: string;
  title?: string;
  text: string;
  /** YYYY-MM-DD 解锁日期 */
  unlockedOn: string;
  isNew: boolean;
  /** 录音地址 */
  voiceUrl?: string;
}

export interface BookData {
  petName: string;
  recipientName: string;
  letter: { title: string; body: string; voiceUrl?: string };
  notes: BookNote[];
  lockedCount: number;
  /** 下一张纸条还要几天，没有了是 null */
  nextInDays: number | null;
  settings: Settings;
  /** 系统里实际会不会开机启动 */
  autostart: boolean;
  /** 第一次打开，信下面要问开机启动 */
  askAutostart: boolean;
  tab: 'letter' | 'notes' | 'settings';
}

export interface BookApi {
  getData(): Promise<BookData>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
  /** 打开或关闭开机自动出现，返回系统里实际的状态 */
  setAutostart(enabled: boolean): Promise<boolean>;
  /** 第一次打开时回答"要不要开机就出现" */
  answerAutostart(yes: boolean): Promise<void>;
  markNotesSeen(ids: string[]): void;
  onTab(cb: (tab: BookData['tab']) => void): void;
}

/** 录音台里的一条 */
export interface RecordItem {
  /** 也是录音文件名（不含扩展名） */
  id: string;
  group: string;
  text: string;
  voiceUrl?: string;
}

export interface RecorderApi {
  list(): Promise<RecordItem[]>;
  save(id: string, data: ArrayBuffer): Promise<string>;
}
