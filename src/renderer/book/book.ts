// 纸条本：信、纸条、设置
import type { BookApi, BookData, Settings } from '../../shared/ipc';

declare global {
  interface Window {
    book: BookApi;
  }
}

type Tab = BookData['tab'];
const api = window.book;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const INTERVALS = [30, 45, 60, 90, 120];

let data: BookData;
let audio: HTMLAudioElement | null = null;

function show(tab: Tab): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('.tabs button')) {
    b.setAttribute('aria-selected', String(b.dataset['tab'] === tab));
  }
  for (const id of ['letter', 'notes', 'settings'] as const) $(id).hidden = id !== tab;
  if (tab === 'notes') {
    const fresh = data.notes.filter((n) => n.isNew).map((n) => n.id);
    if (fresh.length > 0) api.markNotesSeen(fresh);
  }
  window.scrollTo(0, 0);
}

function play(url: string): void {
  audio?.pause();
  audio = new Audio(url);
  audio.volume = data.settings.volume;
  void audio.play().catch(() => undefined);
}

function renderLetter(): void {
  $('letter-title').textContent = data.letter.title;
  $('letter-body').textContent = data.letter.body;
  const voice = $<HTMLButtonElement>('letter-voice');
  const url = data.letter.voiceUrl;
  voice.hidden = !url;
  voice.onclick = () => url && play(url);
  $('autostart-ask').hidden = !data.askAutostart;
}

function renderNotes(): void {
  const { notes, lockedCount, nextInDays } = data;
  const parts = [`已经拆开 ${notes.length} 张`];
  if (lockedCount > 0) {
    const when = nextInDays === 1 ? '明天' : `${nextInDays} 天后`;
    parts.push(`还有 ${lockedCount} 张在路上，下一张${when}到`);
  }
  $('notes-summary').textContent = parts.join('，');

  const list = $<HTMLUListElement>('notes-list');
  list.replaceChildren();
  if (notes.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = '还没有纸条，明天再来看看';
    list.append(li);
    return;
  }
  for (const n of [...notes].reverse()) {
    const li = document.createElement('li');
    li.className = 'note';
    if (n.isNew) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = '新';
      li.append(badge);
    }
    if (n.title) {
      const h = document.createElement('h2');
      h.textContent = n.title;
      li.append(h);
    }
    const p = document.createElement('p');
    p.textContent = n.text;
    li.append(p);
    const meta = document.createElement('div');
    meta.className = 'meta';
    const date = document.createElement('span');
    date.textContent = n.unlockedOn.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1 年 $2 月 $3 日');
    meta.append(date);
    if (n.voiceUrl) {
      const btn = document.createElement('button');
      btn.className = 'voice';
      btn.textContent = '▶ 听';
      const url = n.voiceUrl;
      btn.onclick = () => play(url);
      meta.append(btn);
    }
    li.append(meta);
    list.append(li);
  }
}

function renderSettings(): void {
  const s = data.settings;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#size button')) {
    b.setAttribute('aria-pressed', String(b.dataset['v'] === s.size));
  }
  $<HTMLInputElement>('voice').checked = s.voice;
  $<HTMLInputElement>('volume').value = String(s.volume);
  $<HTMLInputElement>('drink-on').checked = s.drinkWater.enabled;
  $<HTMLInputElement>('stand-on').checked = s.standUp.enabled;
  fillIntervals($<HTMLSelectElement>('drink-int'), s.drinkWater.intervalMin);
  fillIntervals($<HTMLSelectElement>('stand-int'), s.standUp.intervalMin);
  $<HTMLInputElement>('hours-start').value = s.activeHours.start;
  $<HTMLInputElement>('hours-end').value = s.activeHours.end;
  $<HTMLInputElement>('hide-fs').checked = s.hideOnFullscreen;
  $<HTMLInputElement>('gravity').checked = s.gravity;
  $<HTMLInputElement>('autostart').checked = data.autostart;
}

function fillIntervals(select: HTMLSelectElement, current: number): void {
  const values = INTERVALS.includes(current) ? INTERVALS : [...INTERVALS, current].sort((a, b) => a - b);
  select.replaceChildren(
    ...values.map((v) => {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = v < 60 ? `每 ${v} 分钟` : `每 ${v / 60} 小时`;
      o.selected = v === current;
      return o;
    }),
  );
}

async function save(patch: Partial<Settings>): Promise<void> {
  data.settings = await api.saveSettings(patch);
  renderSettings();
}

function bindSettings(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#size button')) {
    b.onclick = () => void save({ size: b.dataset['v'] as Settings['size'] });
  }
  $<HTMLInputElement>('voice').onchange = (e) => void save({ voice: (e.target as HTMLInputElement).checked });
  $<HTMLInputElement>('volume').onchange = (e) => void save({ volume: Number((e.target as HTMLInputElement).value) });
  const reminder = () => ({
    drinkWater: { enabled: $<HTMLInputElement>('drink-on').checked, intervalMin: Number($<HTMLSelectElement>('drink-int').value) },
    standUp: { enabled: $<HTMLInputElement>('stand-on').checked, intervalMin: Number($<HTMLSelectElement>('stand-int').value) },
  });
  for (const id of ['drink-on', 'drink-int', 'stand-on', 'stand-int']) $(id).onchange = () => void save(reminder());
  const hours = () => {
    const start = $<HTMLInputElement>('hours-start').value;
    const end = $<HTMLInputElement>('hours-end').value;
    if (start && end && start !== end) void save({ activeHours: { start, end } });
  };
  $('hours-start').onchange = hours;
  $('hours-end').onchange = hours;
  $<HTMLInputElement>('hide-fs').onchange = (e) => void save({ hideOnFullscreen: (e.target as HTMLInputElement).checked });
  $<HTMLInputElement>('gravity').onchange = (e) => void save({ gravity: (e.target as HTMLInputElement).checked });
  $<HTMLInputElement>('autostart').onchange = async (e) => {
    data.autostart = await api.setAutostart((e.target as HTMLInputElement).checked);
    renderSettings();
  };
}

async function load(tab?: Tab): Promise<void> {
  data = await api.getData();
  document.title = `${data.petName}的纸条本`;
  for (const el of document.querySelectorAll('[data-pet]')) el.textContent = data.petName;
  renderLetter();
  renderNotes();
  renderSettings();
  show(tab ?? data.tab);
}

for (const b of document.querySelectorAll<HTMLButtonElement>('.tabs button')) {
  b.onclick = () => show(b.dataset['tab'] as Tab);
}
$('autostart-yes').onclick = async () => {
  await api.answerAutostart(true);
  await load('letter');
};
$('autostart-no').onclick = async () => {
  await api.answerAutostart(false);
  await load('letter');
};
api.onTab((tab) => void load(tab));
bindSettings();
void load();
