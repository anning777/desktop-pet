// 录音台（只在开发时用：npm run recorder）。把信、每句台词、每张纸条列出来，逐条录音，
// 录好的文件存到 content/voices/，并把文件名写回 content.json 对应那一项的 voice。
import { BrowserWindow, ipcMain, session } from 'electron';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FESTIVAL_IDS, LINE_KEYS, type ContentPack, type Line } from '../shared/content-types';
import type { RecordItem } from '../shared/ipc';
import { contentFile, voicesDir } from './assets';
import { writeFileAtomic } from './fsutil';
import { lockNavigation } from './windows';

const LINE_LABEL: Record<(typeof LINE_KEYS)[number], string> = {
  firstRun: '第一次见面',
  greetMorning: '早上问候',
  greetNoon: '中午问候',
  greetAfternoon: '下午问候',
  greetEvening: '晚上问候',
  greetLateNight: '深夜问候',
  click: '被点一下',
  pokeTooMuch: '被连着戳',
  dragged: '被拎起来',
  dropped: '被扔下来',
  wakeUp: '收礼人回来了',
  idleChatter: '自言自语',
  drinkWater: '提醒喝水',
  standUp: '提醒起身',
  goToSleep: '催睡觉',
  newNote: '有新纸条',
};

/** 每一条能录音的文字，和它在 content.json 里的位置 */
function collect(pack: ContentPack): { item: RecordItem; target: { voice?: string } }[] {
  const out: { item: RecordItem; target: { voice?: string } }[] = [];
  const add = (id: string, group: string, text: string, target: { voice?: string }) =>
    out.push({ item: { id, group, text, voiceUrl: url(target.voice) }, target });
  add('letter', '信', pack.letter.body, pack.letter);
  for (const key of LINE_KEYS) pack.lines[key].forEach((l: Line, i) => add(`${key}-${i + 1}`, LINE_LABEL[key], l.text, l));
  for (const d of pack.dates) d.lines.forEach((l, i) => add(`date-${d.id}-${i + 1}`, d.name, l.text, l));
  for (const m of pack.milestones) m.lines.forEach((l, i) => add(`ms-${m.id}-${i + 1}`, m.name, l.text, l));
  for (const id of FESTIVAL_IDS) pack.festivals[id]?.lines.forEach((l, i) => add(`fest-${id}-${i + 1}`, '节日', l.text, l));
  for (const n of pack.notes) add(`note-${n.id}`, '纸条', n.text, n);
  return out;
}

function url(file: string | undefined): string | undefined {
  return file ? `${pathToFileURL(join(voicesDir(), file)).href}?t=${Date.now()}` : undefined;
}

function read(): ContentPack {
  return JSON.parse(readFileSync(contentFile(), 'utf8')) as ContentPack;
}

export function openRecorder(): void {
  const win = new BrowserWindow({
    width: 760,
    height: 860,
    title: '录音台',
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/recorder.js'), sandbox: true, contextIsolation: true },
  });
  win.removeMenu();
  lockNavigation(win);
  // 只给录音台这个窗口开麦克风
  session.defaultSession.setPermissionRequestHandler((wc, permission, done) => done(permission === 'media' && wc === win.webContents));
  win.loadFile(join(__dirname, '../renderer/recorder/recorder.html'));

  ipcMain.handle('rec:list', (e) => (e.sender === win.webContents ? collect(read()).map((x) => x.item) : []));
  // 先把新录音完整写成一个新文件，再改内容文件指向它，最后才删旧录音；中途出错旧的都还在
  ipcMain.handle('rec:save', (e, id: unknown, data: unknown) => {
    if (e.sender !== win.webContents || typeof id !== 'string' || !(data instanceof ArrayBuffer || ArrayBuffer.isView(data))) throw new Error('参数不对');
    const pack = read();
    const found = collect(pack).find((x) => x.item.id === id);
    if (!found) throw new Error(`找不到这一条：${id}`);
    mkdirSync(voicesDir(), { recursive: true });
    const old = found.target.voice;
    const file = `${id}-${Date.now()}.webm`;
    writeFileAtomic(join(voicesDir(), file), data instanceof ArrayBuffer ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    found.target.voice = file;
    writeFileAtomic(contentFile(), `${JSON.stringify(pack, null, 2)}\n`);
    // Windows 文件名不分大小写
    const stillUsed = collect(pack).some((x) => x.target.voice?.toLowerCase() === old?.toLowerCase());
    if (old && old !== file && !stillUsed && existsSync(join(voicesDir(), old))) rmSync(join(voicesDir(), old));
    return url(file);
  });
}
