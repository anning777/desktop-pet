// 内容文件 content/content.json 的结构。送礼人手写这个文件，所以校验报错要写清楚是哪一项、该怎么改。

/** 台词出现的场合 */
export const LINE_KEYS = [
  'firstRun', // 第一次见面（信看完之后）
  'greetMorning', // 当天第一次出现：05:00–10:59
  'greetNoon', // 11:00–13:29
  'greetAfternoon', // 13:30–17:59
  'greetEvening', // 18:00–23:29
  'greetLateNight', // 23:30–04:59
  'click', // 被点一下
  'pokeTooMuch', // 短时间被戳很多下
  'dragged', // 被拎起来
  'dropped', // 被扔下落地
  'wakeUp', // 对方离开电脑一阵后回来
  'idleChatter', // 闲着时偶尔自言自语
  'drinkWater', // 喝水提醒
  'standUp', // 起身活动提醒
  'goToSleep', // 深夜催睡
  'newNote', // 今天有新纸条
] as const;
export type LineKey = (typeof LINE_KEYS)[number];

/** 小人的姿势（美术图按这些名字放在 art/sprites/<装扮>/ 下） */
export const POSES = [
  'idle',
  'blink',
  'walk',
  'drag',
  'fall',
  'sit',
  'sleep',
  'happy',
  'pout',
  'wave',
  'drink',
  'stretch',
  'note',
  'flex',
  'cheer',
  'surprised',
  'love',
] as const;
export type Pose = (typeof POSES)[number];

export interface Line {
  /** 可用占位符：{petName} {recipientName}，特殊日子里还有 {n} */
  text: string;
  /** content/voices/ 下的文件名，例如 "click-03.webm" */
  voice?: string;
  /** 说这句时做的动作；不写就用这个场合默认的动作 */
  pose?: Pose;
}

/** 每年一次的日子：生日、纪念日 */
export interface SpecialDate {
  id: string;
  name: string;
  calendar: 'solar' | 'lunar';
  /** 农历时是农历月份（1–12）。闰月那个月不算。 */
  month: number;
  day: number;
  /** 公历年份。给了就提供 {n} = 今年公历年份 − sinceYear；n < 1 的年份不算这个日子 */
  sinceYear?: number;
  outfit?: string;
  lines: Line[];
}

/** 在一起第 N 天 */
export interface Milestone {
  id: string;
  name: string;
  /** YYYY-MM-DD，这一天算第 1 天 */
  since: string;
  /** 哪些天数要庆祝，例如 [100, 200, 300, 520, 1000] */
  days: number[];
  outfit?: string;
  /** {n} = 天数 */
  lines: Line[];
}

export const FESTIVAL_IDS = [
  'newYear', // 元旦 公历 1-1
  'valentine', // 情人节 公历 2-14
  'day520', // 公历 5-20
  'springFestivalEve', // 除夕 农历腊月最后一天
  'springFestival', // 春节 农历正月初一
  'lantern', // 元宵 农历正月十五
  'qixi', // 七夕 农历七月初七
  'midAutumn', // 中秋 农历八月十五
  'christmasEve', // 平安夜 公历 12-24
  'christmas', // 圣诞 公历 12-25
] as const;
export type FestivalId = (typeof FESTIVAL_IDS)[number];

export interface FestivalContent {
  enabled: boolean;
  outfit?: string;
  lines: Line[];
}

export type NoteUnlock =
  /** 从第一次打开那天算第 1 天 */
  | { type: 'day'; day: number }
  /** 到这一天（YYYY-MM-DD，含当天）才解锁 */
  | { type: 'date'; date: string };

export interface Note {
  id: string;
  title?: string;
  text: string;
  unlock: NoteUnlock;
  voice?: string;
}

export interface ContentPack {
  version: 1;
  petName: string;
  recipientName: string;
  letter: { title: string; body: string; voice?: string };
  lines: Record<LineKey, Line[]>;
  notes: Note[];
  dates: SpecialDate[];
  milestones: Milestone[];
  festivals: Partial<Record<FestivalId, FestivalContent>>;
}
