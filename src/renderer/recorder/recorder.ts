// 录音台：逐条录音，录完自动保存
import type { RecordItem, RecorderApi } from '../../shared/ipc';

declare global {
  interface Window {
    recorder: RecorderApi;
  }
}

const api = window.recorder;
const list = document.getElementById('list') as HTMLElement;
const progress = document.getElementById('progress') as HTMLElement;
const onlyTodo = document.getElementById('only-todo') as HTMLInputElement;
let items: RecordItem[] = [];
let active: { id: string; rec: MediaRecorder; stream: MediaStream; chunks: Blob[] } | null = null;
/** 一次点击的整个流程（停录、保存、开下一条的麦克风）没走完之前，所有按钮都不能点 */
let busy = false;
/** 出错时显示在进度后面的提示 */
let notice = '';

function render(): void {
  const done = items.filter((i) => i.voiceUrl).length;
  progress.textContent = `已录 ${done} / ${items.length} 条${notice ? `　${notice}` : ''}`;
  list.replaceChildren();
  let group = '';
  for (const item of items) {
    if (onlyTodo.checked && item.voiceUrl) continue;
    if (item.group !== group) {
      group = item.group;
      const h = document.createElement('h2');
      h.textContent = group;
      list.append(h);
    }
    const row = document.createElement('div');
    row.className = `item${item.voiceUrl ? ' done' : ''}`;
    const text = document.createElement('div');
    text.className = 'text';
    text.textContent = item.text;
    const rec = document.createElement('button');
    rec.className = `rec${active?.id === item.id ? ' on' : ''}`;
    rec.textContent = active?.id === item.id ? '停' : item.voiceUrl ? '重录' : '录';
    rec.disabled = busy;
    rec.onclick = () => void press(item.id);
    row.append(text, rec);
    if (item.voiceUrl) {
      const play = document.createElement('button');
      play.textContent = '听';
      play.disabled = busy || active !== null;
      const url = item.voiceUrl;
      play.onclick = () => void new Audio(url).play();
      row.append(play);
    }
    list.append(row);
  }
}

/** 点"录/停/重录"：正在录的先停下并存好；点的不是正在录的那条，再开始录它 */
async function press(id: string): Promise<void> {
  if (busy) return;
  busy = true;
  render();
  try {
    const wasRecording = active?.id;
    if (active) await stopAndSave();
    if (wasRecording !== id) await startRecording(id);
  } finally {
    busy = false;
    render();
  }
}

async function stopAndSave(): Promise<void> {
  const a = active;
  if (!a) return;
  active = null;
  if (a.rec.state !== 'inactive') {
    const stopped = new Promise<void>((resolve) => a.rec.addEventListener('stop', () => resolve(), { once: true }));
    a.rec.stop();
    await stopped;
  }
  a.stream.getTracks().forEach((t) => t.stop());
  try {
    const url = await api.save(a.id, await new Blob(a.chunks, { type: 'audio/webm' }).arrayBuffer());
    const item = items.find((i) => i.id === a.id);
    if (item) item.voiceUrl = url;
    notice = '';
  } catch {
    notice = '这一条没保存上，再录一次试试';
  }
}

async function startRecording(id: string): Promise<void> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    notice = '打不开麦克风，检查一下麦克风有没有插好、有没有被别的程序占用';
    return;
  }
  notice = '';
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start();
  active = { id, rec, stream, chunks };
}

onlyTodo.onchange = render;
void api.list().then((all) => {
  items = all;
  render();
});
