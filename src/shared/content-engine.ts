// 内容引擎：纯函数，不碰文件、不碰 Electron。所有"今天/现在"都用传进来的 Date 的本地时间。
import { type Lunar, Solar, LunarYear } from 'lunar-typescript';
import {
  FESTIVAL_IDS, LINE_KEYS, POSES, type ContentPack, type FestivalId, type Line, type LineKey, type Note, type SpecialDate,
} from './content-types';

export type TimeSlot = 'morning' | 'noon' | 'afternoon' | 'evening' | 'lateNight';

export interface SpecialHit {
  /** 'date:<id>' | 'milestone:<id>' | 'festival:<FestivalId>' */
  id: string;
  name: string;
  kind: 'date' | 'milestone' | 'festival';
  outfit?: string;
  /** 纪念日的年数或在一起的天数 */
  n?: number;
  /** 已经代入 {n} {petName} {recipientName} 的台词 */
  lines: Line[];
}

export type ReminderId = 'drinkWater' | 'standUp';

export interface ReminderSetting {
  enabled: boolean;
  /** 分钟，≥ 1 */
  intervalMin: number;
}

export interface ReminderSettings {
  drinkWater: ReminderSetting;
  standUp: ReminderSetting;
  /** "HH:MM"，含 start 不含 end；start 晚于 end 表示跨午夜 */
  activeHours: { start: string; end: string };
}

export type ValidateResult = { ok: true; pack: ContentPack } | { ok: false; errors: string[] };

function parseLocalDate(key: string): Date {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7)) - 1;
  const day = Number(key.slice(8, 10));
  const date = new Date(year, month, day);
  // Date 的多参数构造器会把 00–99 年映射到 1900–1999 年。
  if (year >= 0 && year < 100) date.setFullYear(year, month, day);
  return date;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

const daysBeforeMonth = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

// 按完整的公历年、月、日累加，夏令时改变一天的小时数时序号仍连续。
function calendarDay(date: Date): number {
  const year = date.getFullYear();
  const priorYear = year - 1;
  const leapDays = Math.floor(priorYear / 4) - Math.floor(priorYear / 100) + Math.floor(priorYear / 400);
  const month = date.getMonth();
  const extraDay = month >= 2 && isLeapYear(year) ? 1 : 0;
  return priorYear * 365 + leapDays + daysBeforeMonth[month]! + extraDay + date.getDate();
}

function integerInRange(value: unknown, min: number, max = Infinity): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * 校验手写的内容文件。errors 每条写明位置和改法，例如
 * "notes[3].unlock.day 应该是从 1 开始的整数，现在是 0"。
 * 要查的：必填字段和类型；LINE_KEYS 每个场合都要有（可以是空数组）；id 在各自列表里不重复；
 * 日期格式 YYYY-MM-DD 且是真实日期；公历月日合法（2-29 允许）；农历月 1–12、日 1–30；
 * Milestone.days 是正整数；festivals 的键只能是 FESTIVAL_IDS；text 非空。
 */
export function validateContent(raw: unknown): ValidateResult {
  const errors: string[] = [];
  type Fields = Record<string, unknown>;
  type ItemCheck = (item: Fields, path: string) => void;

  function object(value: unknown, path: string): Fields | undefined {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value as Fields;
    errors.push(`${path} 应填写对象`);
  }

  function array(value: unknown, path: string): unknown[] {
    if (Array.isArray(value)) return value;
    errors.push(`${path} 应填写数组`);
    return [];
  }

  function checkString(value: unknown, path: string, optional = false): void {
    if (typeof value !== 'string' && !(optional && value === undefined)) {
      errors.push(`${path} 应填写字符串`);
    }
  }

  function checkDateKey(value: unknown, path: string): void {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || dateKey(parseLocalDate(value)) !== value) {
      errors.push(`${path} 应按 YYYY-MM-DD 填写真实的公历日期`);
    }
  }

  function eachObject(value: unknown, path: string, check: ItemCheck): void {
    for (const [index, entry] of array(value, path).entries()) {
      const location = `${path}[${index}]`;
      const item = object(entry, location);
      if (item) check(item, location);
    }
  }

  function checkListWithIds(value: unknown, path: string, check: ItemCheck): void {
    const ids = new Set<string>();
    eachObject(value, path, (item, location) => {
      checkString(item.id, `${location}.id`);
      if (typeof item.id === 'string') {
        if (ids.has(item.id)) errors.push(`${location}.id 重复，请更换为本列表中唯一的 id`);
        ids.add(item.id);
      }
      check(item, location);
    });
  }

  function checkLine(item: Fields, path: string): void {
    if (typeof item.text !== 'string' || item.text.trim() === '') {
      errors.push(`${path}.text 应填写非空文字`);
    }
    checkString(item.voice, `${path}.voice`, true);
    if (item.pose !== undefined && !POSES.some(p => p === item.pose)) {
      errors.push(`${path}.pose 应填写以下动作之一：${POSES.join('、')}`);
    }
  }

  function checkSpecialContent(item: Fields, path: string): void {
    checkString(item.outfit, `${path}.outfit`, true);
    eachObject(item.lines, `${path}.lines`, checkLine);
  }

  const pack = object(raw, '$（内容根节点）');
  if (!pack) return { ok: false, errors };
  if (pack.version !== 1) errors.push('version 应填写数字 1');
  checkString(pack.petName, 'petName');
  checkString(pack.recipientName, 'recipientName');

  const letter = object(pack.letter, 'letter');
  if (letter) {
    checkString(letter.title, 'letter.title');
    checkString(letter.body, 'letter.body');
    checkString(letter.voice, 'letter.voice', true);
  }
  const lines = object(pack.lines, 'lines');
  if (lines) {
    for (const key of LINE_KEYS) eachObject(lines[key], `lines.${key}`, checkLine);
  }

  checkListWithIds(pack.notes, 'notes', (note, path) => {
    checkLine(note, path);
    checkString(note.title, `${path}.title`, true);
    const unlock = object(note.unlock, `${path}.unlock`);
    if (!unlock) return;
    if (unlock.type === 'date') {
      checkDateKey(unlock.date, `${path}.unlock.date`);
    } else if (unlock.type === 'day') {
      if (!integerInRange(unlock.day, 1)) errors.push(`${path}.unlock.day 应填写从 1 开始的整数`);
    } else {
      errors.push(`${path}.unlock.type 应填写 day 或 date`);
    }
  });

  checkListWithIds(pack.dates, 'dates', (date, path) => {
    checkString(date.name, `${path}.name`);
    checkSpecialContent(date, path);
    if (date.sinceYear !== undefined && !Number.isInteger(date.sinceYear)) {
      errors.push(`${path}.sinceYear 应填写整数公历年份`);
    }
    if (date.calendar !== 'solar' && date.calendar !== 'lunar') {
      errors.push(`${path}.calendar 应填写 solar 或 lunar`);
    }
    let maxDay = date.calendar === 'lunar' ? 30 : 31;
    if (!integerInRange(date.month, 1, 12)) {
      errors.push(`${path}.month 应填写 1 到 12 的整数`);
    } else if (date.calendar === 'solar') {
      // 用闰年的月长校验每年重复的公历日期，允许填写 2 月 29 日。
      maxDay = new Date(2000, date.month, 0).getDate();
    }
    if (!integerInRange(date.day, 1, maxDay)) errors.push(`${path}.day 应填写 1 到 ${maxDay} 的整数`);
  });

  checkListWithIds(pack.milestones, 'milestones', (milestone, path) => {
    checkString(milestone.name, `${path}.name`);
    checkSpecialContent(milestone, path);
    checkDateKey(milestone.since, `${path}.since`);
    for (const [index, day] of array(milestone.days, `${path}.days`).entries()) {
      if (!integerInRange(day, 1)) errors.push(`${path}.days[${index}] 应填写正整数`);
    }
  });

  const festivals = object(pack.festivals, 'festivals');
  if (festivals) {
    for (const [key, value] of Object.entries(festivals)) {
      const path = `festivals.${key}`;
      if (!FESTIVAL_IDS.some(id => id === key)) {
        errors.push(`${path} 是未知节日，请使用以下节日键之一：${FESTIVAL_IDS.join('、')}`);
        continue;
      }
      const festival = object(value, path);
      if (festival) {
        if (typeof festival.enabled !== 'boolean') errors.push(`${path}.enabled 应填写 true 或 false`);
        checkSpecialContent(festival, path);
      }
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, pack: raw as ContentPack };
}

/** 本地日期 "YYYY-MM-DD" */
export function dateKey(d: Date): string {
  const year = String(d.getFullYear()).padStart(4, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 第一次打开那天（firstRunKey，YYYY-MM-DD）是第 1 天；按本地日历日算，跟时分无关 */
export function dayIndex(firstRunKey: string, now: Date): number {
  return calendarDay(now) - calendarDay(parseLocalDate(firstRunKey)) + 1;
}

/**
 * 到 now 为止已解锁的纸条，按解锁日期从早到晚排；同一天解锁的保持在 notes 里的先后顺序。
 * day 型的解锁日期 = 第一次打开那天 + (day − 1) 天。
 */
export function unlockedNotes(pack: ContentPack, firstRunKey: string, now: Date): Note[] {
  const firstDay = calendarDay(parseLocalDate(firstRunKey));
  const today = calendarDay(now);
  return pack.notes
    .map(note => {
      const { unlock } = note;
      const day = unlock.type === 'day' ? firstDay + unlock.day - 1 : calendarDay(parseLocalDate(unlock.date));
      return { note, day };
    })
    .filter(entry => entry.day <= today)
    .sort((a, b) => a.day - b.day)
    .map(entry => entry.note);
}

type AnnualDay = Pick<SpecialDate, 'calendar' | 'month' | 'day'>;

const festivalDates: Record<FestivalId, AnnualDay & { name: string }> = {
  newYear: { name: '元旦', calendar: 'solar', month: 1, day: 1 },
  valentine: { name: '情人节', calendar: 'solar', month: 2, day: 14 },
  day520: { name: '520', calendar: 'solar', month: 5, day: 20 },
  springFestivalEve: { name: '除夕', calendar: 'lunar', month: 12, day: 30 },
  springFestival: { name: '春节', calendar: 'lunar', month: 1, day: 1 },
  lantern: { name: '元宵', calendar: 'lunar', month: 1, day: 15 },
  qixi: { name: '七夕', calendar: 'lunar', month: 7, day: 7 },
  midAutumn: { name: '中秋', calendar: 'lunar', month: 8, day: 15 },
  christmasEve: { name: '平安夜', calendar: 'solar', month: 12, day: 24 },
  christmas: { name: '圣诞', calendar: 'solar', month: 12, day: 25 },
};

/**
 * 今天的特殊日子，顺序：dates、milestones、festivals（按 FESTIVAL_IDS 顺序）。
 * - 公历 2-29 的日子在非闰年算 2-28。
 * - 农历：今天是闰月时不匹配；日子定在 30 而这个农历月只有 29 天时，算在 29。
 * - 除夕 = 农历腊月（12 月，非闰）的最后一天。
 * - festivals 里没写或 enabled 为 false 的节日不算。
 * - SpecialDate 给了 sinceYear 时 n = 今年公历年份 − sinceYear，n < 1 不算。
 * - Milestone：since 当天是第 1 天，天数在 days 里才算，n = 天数。
 * 农历换算用 lunar-typescript（已装）。
 */
export function specialsOn(pack: ContentPack, now: Date): SpecialHit[] {
  const year = now.getFullYear();
  const solarMonth = now.getMonth() + 1;
  const solarDay = now.getDate();
  const hits: SpecialHit[] = [];
  let lunar: Lunar | undefined;

  function matches({ calendar, month, day }: AnnualDay): boolean {
    if (calendar === 'solar') {
      const observedDay = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day;
      return month === solarMonth && observedDay === solarDay;
    }
    lunar ??= Solar.fromYmd(year, solarMonth, solarDay).getLunar();
    if (lunar.getMonth() !== month) return false;
    if (lunar.getDay() === day) return true;
    return day === 30 && lunar.getDay() === 29
      && LunarYear.fromYear(lunar.getYear()).getMonth(month)?.getDayCount() === 29;
  }

  function addHit(
    kind: SpecialHit['kind'],
    id: string,
    name: string,
    content: Pick<SpecialHit, 'lines' | 'outfit'>,
    n?: number,
  ): void {
    const vars: Record<string, string | number> = { petName: pack.petName, recipientName: pack.recipientName };
    if (n !== undefined) vars.n = n;
    const hit: SpecialHit = {
      id: `${kind}:${id}`,
      kind,
      name,
      lines: content.lines.map(line => ({ ...line, text: fillTemplate(line.text, vars) })),
    };
    if (n !== undefined) hit.n = n;
    if (content.outfit !== undefined) hit.outfit = content.outfit;
    hits.push(hit);
  }

  for (const date of pack.dates) {
    const n = date.sinceYear === undefined ? undefined : year - date.sinceYear;
    if ((n === undefined || n >= 1) && matches(date)) addHit('date', date.id, date.name, date, n);
  }
  for (const milestone of pack.milestones) {
    const n = dayIndex(milestone.since, now);
    if (milestone.days.includes(n)) addHit('milestone', milestone.id, milestone.name, milestone, n);
  }
  for (const id of FESTIVAL_IDS) {
    const content = pack.festivals[id];
    const date = festivalDates[id];
    if (content?.enabled && matches(date)) addHit('festival', id, date.name, content);
  }
  return hits;
}

function localMinutes(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

/** 05:00–10:59 morning，11:00–13:29 noon，13:30–17:59 afternoon，18:00–23:29 evening，23:30–04:59 lateNight */
export function timeSlot(now: Date): TimeSlot {
  const minute = localMinutes(now);
  if (minute < 5 * 60 || minute >= 23 * 60 + 30) return 'lateNight';
  if (minute < 11 * 60) return 'morning';
  if (minute < 13 * 60 + 30) return 'noon';
  if (minute < 18 * 60) return 'afternoon';
  return 'evening';
}

/** 替换 {key}；vars 里没有的占位符原样保留 */
export function fillTemplate(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{([^{}]+)\}/g, (placeholder, key: string) =>
    Object.hasOwn(vars, key) ? String(vars[key]) : placeholder);
}

/**
 * 从 pack.lines[key] 里随机挑一句并代入占位符（vars 之外自动带上 petName、recipientName）。
 * 尽量不挑 recent 里出现过的原文（recent 存的是代入前的 text）；全都出现过时从全部里挑。
 * 这个场合没有台词时返回 null。随机数只用 rng（返回 [0,1)），便于测试。
 */
export function pickLine(
  pack: ContentPack,
  key: LineKey,
  opts: { recent: readonly string[]; rng: () => number; vars?: Record<string, string | number> },
): Line | null {
  const lines = pack.lines[key];
  if (!lines.length) return null;
  const fresh = lines.filter(line => !opts.recent.includes(line.text));
  const choices = fresh.length ? fresh : lines;
  const line = choices[Math.floor(opts.rng() * choices.length)]!;
  const vars = { petName: pack.petName, recipientName: pack.recipientName, ...opts.vars };
  return { ...line, text: fillTemplate(line.text, vars) };
}

function clockMinutes(clock: string): number {
  const [hours, minutes] = clock.split(':');
  return Number(hours) * 60 + Number(minutes);
}

/**
 * 现在该响的提醒（按 drinkWater、standUp 顺序）。
 * 条件：enabled；now 在 activeHours 里；距离 max(lastFired[id] ?? activeSince, activeSince) 已满 intervalMin 分钟。
 * activeSince 是对方这一次开始连续使用电脑的时刻（毫秒时间戳）；离开回来后会重置，提醒间隔也跟着重新算。
 */
export function dueReminders(
  settings: ReminderSettings,
  lastFired: Partial<Record<ReminderId, number>>,
  activeSince: number,
  now: Date,
): ReminderId[] {
  const minute = localMinutes(now);
  const start = clockMinutes(settings.activeHours.start);
  const end = clockMinutes(settings.activeHours.end);
  const active = start <= end ? minute >= start && minute < end : minute >= start || minute < end;
  if (!active) return [];

  return (['drinkWater', 'standUp'] as const).filter(id => {
    const setting = settings[id];
    const since = Math.max(lastFired[id] ?? activeSince, activeSince);
    return setting.enabled && now.getTime() - since >= setting.intervalMin * 60_000;
  });
}

export type { FestivalId };
