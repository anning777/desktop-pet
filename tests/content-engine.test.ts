import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  dateKey, dayIndex, dueReminders, fillTemplate, pickLine, specialsOn, timeSlot, unlockedNotes, validateContent,
  type ReminderSettings,
} from '../src/shared/content-engine';
import { FESTIVAL_IDS, LINE_KEYS, type ContentPack, type Note, type SpecialDate } from '../src/shared/content-types';

function pack(overrides: Partial<ContentPack> = {}): ContentPack {
  const lines = {} as ContentPack['lines'];
  for (const key of LINE_KEYS) lines[key] = [];
  return {
    version: 1, petName: '团团', recipientName: '小林', letter: { title: '给你', body: '你好！' },
    lines, notes: [], dates: [], milestones: [], festivals: {}, ...overrides,
  };
}

function localDay(date: string, time = '00:00'): Date {
  return new Date(`${date}T${time}:00`);
}

function annual(calendar: SpecialDate['calendar'], month: number, day: number): SpecialDate {
  return { id: 'birthday', name: '生日', calendar, month, day, lines: [] };
}

function note(id: string, unlock: Note['unlock']): Note {
  return { id, text: '给你的小纸条', unlock };
}

describe('validateContent', () => {
  it('直接校验仓库里的手写内容文件', () => {
    const raw: unknown = JSON.parse(readFileSync(new URL('../content/content.json', import.meta.url), 'utf8'));
    expect(validateContent(raw)).toEqual({ ok: true, pack: raw });
  });

  const base = pack();
  const missingClick: Partial<ContentPack['lines']> = { ...base.lines };
  delete missingClick.click;
  const first = note('a', { type: 'day', day: 1 });
  const solar = annual('solar', 2, 29);
  const milestone = { id: 'a', name: '第几天', since: '2024-02-29', days: [1], lines: [] };

  it.each<[string, unknown]>([
    ['lines.click', { ...base, lines: missingClick }],
    ['notes[1].id', { ...base, notes: [first, { ...first }] }],
    ['notes[0].unlock.day', { ...base, notes: [note('a', { type: 'day', day: 0 })] }],
    ['notes[0].unlock.date', { ...base, notes: [note('a', { type: 'date', date: '2027-02-30' })] }],
    ['dates[0].month', { ...base, dates: [annual('lunar', 13, 1)] }],
    ['festivals.typo', { ...base, festivals: { typo: { enabled: true, lines: [] } } }],
    ['lines.click[0].text', { ...base, lines: { ...base.lines, click: [{ text: '' }] } }],
    ['$', null],
    ['$', '这不是内容对象'],
    ['$', []],
    ['version', { ...base, version: '1' }],
    ['recipientName', { ...base, recipientName: 3 }],
    ['letter.body', { ...base, letter: { title: '信' } }],
    ['letter.voice', { ...base, letter: { ...base.letter, voice: false } }],
    ['lines.wakeUp[0]', { ...base, lines: { ...base.lines, wakeUp: ['你好'] } }],
    ['notes[0].text', { ...base, notes: [{ ...first, text: '  ' }] }],
    ['notes[0].unlock.type', { ...base, notes: [{ ...first, unlock: { type: 'soon' } }] }],
    ['dates[1].id', { ...base, dates: [solar, { ...solar }] }],
    ['dates[0].day', { ...base, dates: [annual('solar', 4, 31)] }],
    ['dates[0].day', { ...base, dates: [annual('lunar', 8, 31)] }],
    ['dates[0].sinceYear', { ...base, dates: [{ ...solar, sinceYear: '2025' }] }],
    ['milestones[1].id', { ...base, milestones: [milestone, { ...milestone }] }],
    ['milestones[0].since', { ...base, milestones: [{ ...milestone, since: '2027-2-01' }] }],
    ['milestones[0].days[1]', { ...base, milestones: [{ ...milestone, days: [1, 1.5] }] }],
    ['festivals.lantern.enabled', { ...base, festivals: { lantern: { enabled: 'true', lines: [] } } }],
    ['festivals.qixi.lines[0].voice', { ...base, festivals: { qixi: { enabled: false, lines: [{ text: '七夕', voice: 1 }] } } }],
    ['lines.click[0].pose', { ...base, lines: { ...base.lines, click: [{ text: '嘿', pose: 'dance' }] } }],
  ])('给坏输入指出 %s 的中文改法', (path, raw) => {
    const result = validateContent(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.find(message => message.includes(path))).toMatch(/[\u3400-\u9fff]/u);
  });

  it('允许空台词数组、合法的闰日和不同列表里的同名 id', () => {
    const raw = pack({ notes: [first], dates: [{ ...solar, id: first.id }], milestones: [milestone] });
    expect(validateContent(raw)).toEqual({ ok: true, pack: raw });
  });
});

describe('本地日期与纸条解锁', () => {
  it('第一次打开那天一直是第 1 天，到本地午夜才换日', () => {
    const key = '2027-01-09';
    for (const time of ['00:00', '12:00', '23:59']) {
      expect(dateKey(localDay(key, time))).toBe(key);
      expect(dayIndex(key, localDay(key, time))).toBe(1);
    }
    expect(dayIndex(key, localDay('2027-01-10'))).toBe(2);
  });

  it.each([
    ['2025-03-08', '2025-03-10', 3],
    ['2025-11-01', '2025-11-03', 3],
    ['1999-12-31', '2000-03-01', 62],
    ['1900-02-28', '1900-03-01', 2],
  ])('按公历日从 %s 数到 %s', (start, end, index) => {
    expect(dayIndex(start, localDay(end))).toBe(index);
  });

  it('两种解锁方式合排，同日保持手写顺序，午夜起包含当天', () => {
    const notes = [
      note('同日按天', { type: 'day', day: 3 }),
      note('未来日期', { type: 'date', date: '2027-01-02' }),
      note('首日以前', { type: 'date', date: '2026-12-29' }),
      note('同日按日期', { type: 'date', date: '2027-01-01' }),
      note('首日', { type: 'day', day: 1 }),
      note('未来天数', { type: 'day', day: 4 }),
      note('第二天', { type: 'date', date: '2026-12-31' }),
      note('同日最后一张', { type: 'day', day: 3 }),
    ];
    const content = pack({ notes });
    const ids = notes.map(item => item.id);
    expect(unlockedNotes(content, '2026-12-30', localDay('2026-12-31', '23:59')).map(item => item.id))
      .toEqual(['首日以前', '首日', '第二天']);
    expect(unlockedNotes(content, '2026-12-30', localDay('2027-01-01')).map(item => item.id))
      .toEqual(['首日以前', '首日', '第二天', '同日按天', '同日按日期', '同日最后一张']);
    expect(content.notes.map(item => item.id)).toEqual(ids);
  });

  it('跨过夏令时切换日后，按天解锁和按日期解锁都在午夜生效', () => {
    const content = pack({ notes: [
      note('按日期', { type: 'date', date: '2025-03-10' }), note('按天', { type: 'day', day: 3 }),
    ] });
    expect(unlockedNotes(content, '2025-03-08', localDay('2025-03-09', '23:59'))).toEqual([]);
    expect(unlockedNotes(content, '2025-03-08', localDay('2025-03-10'))).toEqual(content.notes);
  });
});

describe('specialsOn', () => {
  const festivals = Object.fromEntries(FESTIVAL_IDS.map(id => [id, { enabled: true, lines: [] }]));

  it.each([
    ['2027-02-05', 'springFestivalEve'], ['2027-02-06', 'springFestival'], ['2027-02-20', 'lantern'],
    ['2027-08-08', 'qixi'], ['2027-09-15', 'midAutumn'], ['2028-01-26', 'springFestival'],
    ['2028-10-03', 'midAutumn'], ['2027-01-01', 'newYear'], ['2027-02-14', 'valentine'],
    ['2027-05-20', 'day520'], ['2027-12-24', 'christmasEve'], ['2027-12-25', 'christmas'],
  ])('%s 只命中节日 %s', (date, id) => {
    expect(specialsOn(pack({ festivals }), localDay(date)).map(hit => hit.id)).toEqual([`festival:${id}`]);
  });

  it('关闭或没有配置的节日均不出现', () => {
    const content = pack({ festivals: { springFestivalEve: { enabled: false, lines: [{ text: '除夕' }] } } });
    expect(specialsOn(content, localDay('2027-02-05'))).toEqual([]);
    expect(specialsOn(content, localDay('2027-02-06'))).toEqual([]);
  });

  it('农历二月三十在 2025 年小月落在二十九，农历大月仍在三十', () => {
    const small = pack({ dates: [annual('lunar', 2, 30)] });
    expect(specialsOn(small, localDay('2025-03-27'))).toEqual([]);
    expect(specialsOn(small, localDay('2025-03-28')).map(hit => hit.id)).toEqual(['date:birthday']);
    expect(specialsOn(small, localDay('2025-03-29'))).toEqual([]);
    const large = pack({ dates: [annual('lunar', 1, 30)] });
    expect(specialsOn(large, localDay('2027-03-06'))).toEqual([]);
    expect(specialsOn(large, localDay('2027-03-07')).map(hit => hit.id)).toEqual(['date:birthday']);
  });

  it('普通六月初七命中，闰六月初七跳过', () => {
    const content = pack({ dates: [annual('lunar', 6, 7)] });
    expect(specialsOn(content, localDay('2025-07-01')).map(hit => hit.id)).toEqual(['date:birthday']);
    expect(specialsOn(content, localDay('2025-07-31'))).toEqual([]);
  });

  it('公历 2 月 29 日按平年、闰年分别落在对应日期', () => {
    const content = pack({ dates: [annual('solar', 2, 29)] });
    expect(specialsOn(content, localDay('2027-02-28')).map(hit => hit.id)).toEqual(['date:birthday']);
    expect(specialsOn(content, localDay('2028-02-28'))).toEqual([]);
    expect(specialsOn(content, localDay('2028-02-29')).map(hit => hit.id)).toEqual(['date:birthday']);
  });

  it('按公历年份计算周年，到一周年才触发并代入台词', () => {
    const anniversary = {
      ...annual('solar', 1, 1), sinceYear: 2025, outfit: 'party',
      lines: [{ text: '{petName}祝{recipientName}第{n}周年快乐', voice: 'anniversary.m4a' }],
    };
    const content = pack({ dates: [
      anniversary, { ...anniversary, id: 'zero', sinceYear: 2026 }, { ...anniversary, id: 'future', sinceYear: 2027 },
    ] });
    expect(specialsOn(content, localDay('2026-01-01'))).toEqual([{
      id: 'date:birthday', kind: 'date', name: '生日', outfit: 'party', n: 1,
      lines: [{ text: '团团祝小林第1周年快乐', voice: 'anniversary.m4a' }],
    }]);
    expect(anniversary.lines[0]?.text).toContain('{n}');
  });

  it('起始日算第 1 天，4 月 10 日满 100 天', () => {
    const content = pack({ milestones: [
      { id: 'together', name: '在一起', since: '2025-01-01', days: [1, 100], lines: [{ text: '第{n}天' }] },
    ] });
    expect(specialsOn(content, localDay('2025-01-01')).map(hit => hit.n)).toEqual([1]);
    expect(specialsOn(content, localDay('2025-04-09'))).toEqual([]);
    expect(specialsOn(content, localDay('2025-04-10'))).toEqual([{
      id: 'milestone:together', name: '在一起', kind: 'milestone', n: 100, lines: [{ text: '第100天' }],
    }]);
  });

  it('情人节与春节同日，先列手写日子和里程碑，再按 FESTIVAL_IDS 排节日', () => {
    const dates = ['z', 'a'].map(id => ({ ...annual('solar', 2, 14), id }));
    const milestones = ['y', 'b'].map(id => ({ id, name: id, since: '2010-02-01', days: [14], lines: [] }));
    const content = pack({ dates, milestones, festivals: {
      springFestival: { enabled: true, lines: [] }, valentine: { enabled: true, lines: [] },
    } });
    expect(specialsOn(content, localDay('2010-02-14')).map(hit => hit.id)).toEqual([
      'date:z', 'date:a', 'milestone:y', 'milestone:b', 'festival:valentine', 'festival:springFestival',
    ]);
  });
});

describe('timeSlot', () => {
  it.each([
    ['04:59', 'lateNight'], ['05:00', 'morning'], ['10:59', 'morning'], ['11:00', 'noon'],
    ['13:29', 'noon'], ['13:30', 'afternoon'], ['17:59', 'afternoon'], ['18:00', 'evening'],
    ['23:29', 'evening'], ['23:30', 'lateNight'],
  ])('%s 属于 %s', (time, slot) => {
    expect(timeSlot(localDay('2027-01-01', time))).toBe(slot);
  });
});

describe('台词与占位符', () => {
  const content = pack();
  const template = '{petName}叫{recipientName}走{n}步，{unknown}';
  content.lines.click = [{ text: template, voice: 'hello.m4a' }, { text: '第二句' }, { text: '第三句' }];

  it('根据原文避开 recent，用传入的 rng 可复现选择', () => {
    const opts = { recent: [template], rng: () => 0 };
    expect(pickLine(content, 'click', opts)).toEqual({ text: '第二句' });
    expect(pickLine(content, 'click', opts)).toEqual({ text: '第二句' });
    expect(pickLine(content, 'click', { ...opts, rng: () => 0.99 })).toEqual({ text: '第三句' });
  });

  it('全部选过时回到完整候选集，代入名字与变量并保留录音', () => {
    const recent = content.lines.click.map(line => line.text);
    expect(pickLine(content, 'click', { recent, rng: () => 0, vars: { n: 8 } }))
      .toEqual({ text: '团团叫小林走8步，{unknown}', voice: 'hello.m4a' });
    expect(pickLine(content, 'click', { recent, rng: () => 0.5 })).toEqual({ text: '第二句' });
    expect(content.lines.click[0]?.text).toBe(template);
  });

  it('场合没有台词时返回 null', () => {
    expect(pickLine(content, 'wakeUp', { recent: [], rng: () => 0 })).toBeNull();
  });

  it('替换所有已知占位符，保留未知占位符和替换值里的原文', () => {
    expect(fillTemplate('{x}/{x}/{n}/{unknown}/{constructor}', { x: '$&', n: 0 }))
      .toBe('$&/$&/0/{unknown}/{constructor}');
  });
});

describe('dueReminders', () => {
  const settings: ReminderSettings = {
    drinkWater: { enabled: true, intervalMin: 30 }, standUp: { enabled: true, intervalMin: 60 },
    activeHours: { start: '09:00', end: '22:30' },
  };
  const now = localDay('2027-01-01', '12:00');
  const nowMs = now.getTime();
  const minuteMs = 60_000;

  it('首次从开始活动时计时，到间隔的那一毫秒才触发', () => {
    expect(dueReminders(settings, {}, nowMs - 30 * minuteMs + 1, now)).toEqual([]);
    expect(dueReminders(settings, {}, nowMs - 30 * minuteMs, now)).toEqual(['drinkWater']);
    expect(dueReminders(settings, {}, nowMs - 60 * minuteMs, now)).toEqual(['drinkWater', 'standUp']);
  });

  it('各提醒独立计时，上次响铃晚于开始活动时从响铃算起', () => {
    const activeSince = nowMs - 90 * minuteMs;
    expect(dueReminders(settings, { drinkWater: nowMs - 5 * minuteMs }, activeSince, now)).toEqual(['standUp']);
    expect(dueReminders(settings, { drinkWater: nowMs - 30 * minuteMs }, activeSince, now)).toEqual(['drinkWater', 'standUp']);
  });

  it('离开回来后重新开始计时', () => {
    const lastFired = { drinkWater: nowMs - 90 * minuteMs, standUp: nowMs - 90 * minuteMs };
    expect(dueReminders(settings, lastFired, nowMs - 10 * minuteMs, now)).toEqual([]);
    expect(dueReminders(settings, lastFired, nowMs - 30 * minuteMs, now)).toEqual(['drinkWater']);
  });

  it.each([['08:59', false], ['09:00', true], ['22:29', true], ['22:30', false]] as const)(
    '活跃时段含开始不含结束，%s 的结果为 %s', (time, active) => {
      const current = localDay('2027-01-01', time);
      expect(dueReminders(settings, {}, current.getTime() - 60 * minuteMs, current)).toEqual(active ? ['drinkWater', 'standUp'] : []);
    },
  );

  it.each([['21:59', false], ['22:00', true], ['23:00', true], ['01:00', true], ['02:00', false], ['03:00', false]] as const)(
    '跨午夜的活跃时段，%s 的结果为 %s', (time, active) => {
      const night = { ...settings, activeHours: { start: '22:00', end: '02:00' } };
      const current = localDay('2027-01-01', time);
      expect(dueReminders(night, {}, current.getTime() - 60 * minuteMs, current)).toEqual(active ? ['drinkWater', 'standUp'] : []);
    },
  );

  it('已关闭的提醒即使到点也跳过', () => {
    const quiet = { ...settings, drinkWater: { ...settings.drinkWater, enabled: false } };
    expect(dueReminders(quiet, {}, nowMs - 60 * minuteMs, now)).toEqual(['standUp']);
  });
});
