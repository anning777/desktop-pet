// 小人页面：画姿势、程序动效、气泡、判断鼠标是不是在小人身上
import type { Effect, Hover, PetApi, PetInit, PetView, Pose, SpriteMask } from '../../shared/ipc';

declare global {
  interface Window {
    pet: PetApi;
  }
}

const api = window.pet;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sprite = $<HTMLImageElement>('sprite');
const body = $<HTMLDivElement>('body');
const fx = $<HTMLDivElement>('fx');
const stage = $<HTMLDivElement>('stage');
const bubble = $<HTMLDivElement>('bubble');
const bubbleText = $<HTMLSpanElement>('bubble-text');

const FPS: Partial<Record<Pose, number>> = { drag: 6 };

let init: PetInit | null = null;
let view: PetView = { pose: 'idle', facing: 'right', outfit: 'default' };
let frames: string[] = [];
let frameIdx = 0;
let frameTimer: number | undefined;
let blinkTimer: number | undefined;
let zTimer: number | undefined;
/** 上次告诉主进程的鼠标位置：在身体、气泡上，还是都不在；undefined 表示要重新报告 */
let hover: Hover | undefined;
let audio: HTMLAudioElement | null = null;
/** 窗口左、右、上各有多少露在屏幕外 */
let room = { left: 0, right: 0, top: 0 };

/** 气泡放进屏幕看得见的范围：左右挪回来，上面放不下就放到脚下；小尖角始终指着小人 */
function placeBubble(): void {
  if (bubble.hidden) return;
  const w = window.innerWidth;
  // 气泡最宽不超过窗口露在屏幕里的宽度，长台词换行而不是被截掉
  const visible = w - room.left - room.right;
  bubble.style.maxWidth = `${Math.max(120, Math.min(240, visible - 16))}px`;
  const bw = bubble.offsetWidth;
  const center = Math.min(Math.max(w / 2, room.left + 8 + bw / 2), w - room.right - 8 - bw / 2);
  bubble.style.left = `${center}px`;
  bubble.style.setProperty('--arrow-x', `${Math.min(Math.max(w / 2 - (center - bw / 2), 16), bw - 16)}px`);
  bubble.classList.toggle('below', room.top > (init?.bubbleSpace ?? 0) - bubble.offsetHeight - 10);
}

function framesFor(pose: Pose): string[] {
  const m = init?.manifest ?? {};
  const outfit = m[view.outfit] ?? {};
  const base = m['default'] ?? {};
  return outfit[pose] ?? base[pose] ?? outfit.idle ?? base.idle ?? [];
}

let posePopped = false;

function render(): void {
  body.classList.remove('fx-step');
  frames = framesFor(view.pose);
  frameIdx = 0;
  showFrame();
  clearInterval(frameTimer);
  // 走路：两张迈步图时每秒换 4 次（一秒两步），四帧时每秒 8 帧；每迈一步身子轻轻往上弹一下
  const fps = view.pose === 'walk' ? frames.length * 2 : (FPS[view.pose] ?? 6);
  if (frames.length > 1) frameTimer = window.setInterval(() => {
    frameIdx = (frameIdx + 1) % frames.length;
    showFrame();
    if (view.pose === 'walk' && frames.length === 2) bodyAnim('fx-step');
  }, 1000 / fps);

  sprite.classList.toggle('left', view.facing === 'left');
  body.classList.remove('breathe', 'breathe-slow', 'bob', 'drag');
  if (view.pose === 'idle' || view.pose === 'sit') body.classList.add('breathe');
  else if (view.pose === 'sleep') body.classList.add('breathe-slow');
  else if (view.pose === 'walk' && frames.length <= 1) body.classList.add('bob');
  else if (view.pose === 'drag') body.classList.add('drag');
  if (posePopped) pop();

  scheduleBlink();
  clearInterval(zTimer);
  if (view.pose === 'sleep') {
    spawnZ();
    zTimer = window.setInterval(spawnZ, 1400);
  }
}

function showFrame(): void {
  const url = frames[frameIdx];
  if (url && sprite.src !== url) {
    sprite.src = url;
    recheckPassthrough();
  }
}

/** 发呆时每 3–6 秒眨一次眼（有眨眼图才眨） */
function scheduleBlink(): void {
  clearTimeout(blinkTimer);
  if (view.pose !== 'idle') return;
  const blink = framesFor('blink');
  const idle = framesFor('idle');
  if (blink.length === 0 || blink[0] === idle[0]) return;
  blinkTimer = window.setTimeout(() => {
    if (view.pose !== 'idle') return;
    const b = blink[0];
    if (b) sprite.src = b;
    window.setTimeout(() => {
      if (view.pose === 'idle') showFrame();
      scheduleBlink();
    }, 140);
  }, 3000 + Math.random() * 3000);
}

function playEffect(effect: Effect): void {
  if (effect === 'confetti') return confetti();
  if (effect === 'hearts') return hearts();
  if (effect === 'dust') return dust();
  bodyAnim(`fx-${effect}`);
}

/** 身体上的一次性动效同一时间只放一个：新的会先清掉旧的，放完统一清掉，不会互相盖住或被别人的收尾删掉 */
const BODY_FX = ['fx-bounce', 'fx-squash', 'fx-shake', 'fx-pop', 'fx-step'];

function bodyAnim(cls: string): void {
  body.classList.remove(...BODY_FX);
  void body.offsetWidth; // 重新触发动画
  body.classList.add(cls);
}

body.addEventListener('animationend', (e) => {
  if (e.target === body && BODY_FX.some((c) => e.animationName && body.classList.contains(c))) body.classList.remove(...BODY_FX);
});

/** 换姿势时轻轻弹一下，不是硬切 */
function pop(): void {
  if ([...body.classList].some((c) => c.startsWith('fx-'))) return;
  bodyAnim('fx-pop');
}

function dust(): void {
  const rect = spriteBox();
  for (let i = 0; i < 8; i++) {
    const d = document.createElement('div');
    d.className = 'dust';
    const side = i % 2 === 0 ? -1 : 1;
    d.style.left = `${rect.left + rect.width / 2 + side * rect.width * 0.18}px`;
    d.style.top = `${rect.bottom - 8}px`;
    d.style.setProperty('--dx', `${side * (14 + Math.random() * 26)}px`);
    d.style.setProperty('--dy', `${-4 - Math.random() * 14}px`);
    d.style.animationDelay = `${Math.random() * 0.08}s`;
    fx.appendChild(d);
    window.setTimeout(() => d.remove(), 900);
  }
}

/** 小人在特效层（#fx）里的位置；特效层跟着 #stage 走，不能直接用整个窗口的坐标 */
function spriteBox(): { left: number; top: number; width: number; height: number; bottom: number } {
  const r = sprite.getBoundingClientRect();
  const f = fx.getBoundingClientRect();
  return { left: r.left - f.left, top: r.top - f.top, width: r.width, height: r.height, bottom: r.bottom - f.top };
}

function spawnZ(): void {
  const z = document.createElement('div');
  z.className = 'z';
  z.textContent = 'Z';
  const rect = spriteBox();
  z.style.left = `${rect.left + rect.width * 0.62}px`;
  z.style.top = `${rect.top + rect.height * 0.3}px`;
  z.style.fontSize = `${Math.round(rect.height * 0.11)}px`;
  fx.appendChild(z);
  window.setTimeout(() => z.remove(), 2500);
}

function confetti(): void {
  const colors = ['#ff8fab', '#ffd166', '#8ecae6', '#b5e48c', '#cdb4db', '#ffb703'];
  for (let i = 0; i < 36; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = colors[i % colors.length] ?? '#ffd166';
    c.style.setProperty('--dx', `${(Math.random() - 0.5) * 80}px`);
    c.style.setProperty('--rot', `${Math.random() * 720}deg`);
    c.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    c.style.animationDelay = `${Math.random() * 0.5}s`;
    fx.appendChild(c);
    window.setTimeout(() => c.remove(), 3600);
  }
}

function hearts(): void {
  const rect = spriteBox();
  for (let i = 0; i < 5; i++) {
    const h = document.createElement('div');
    h.className = 'heart';
    h.textContent = '♥';
    h.style.left = `${rect.left + rect.width * (0.3 + Math.random() * 0.4)}px`;
    h.style.top = `${rect.top + rect.height * 0.2}px`;
    h.style.fontSize = `${14 + Math.random() * 10}px`;
    h.style.setProperty('--dx', `${(Math.random() - 0.5) * 50}px`);
    h.style.animationDelay = `${i * 0.15}s`;
    fx.appendChild(h);
    window.setTimeout(() => h.remove(), 2600);
  }
}

// ───────── 鼠标：只有点在小人或气泡上才接住，其他地方穿透 ─────────

/** 小人站着时的位置：不算弹跳、抖动、压扁这些动效带来的位移 */
function restingBox(): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
  // #stage 不参与任何动画；小人在里面水平居中、贴底（见 pet.css）。不用 offsetParent：动画中的 #body 会变成它
  const s = stage.getBoundingClientRect();
  const width = sprite.offsetWidth;
  const height = sprite.offsetHeight;
  const left = s.left + (s.width - width) / 2;
  const top = s.bottom - height;
  return { left, top, right: left + width, bottom: top + height, width, height };
}

function maskAt(url: string, clientX: number, clientY: number): boolean {
  const mask: SpriteMask | undefined = init?.masks[url];
  const r = restingBox();
  if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) return false;
  if (!mask) return true;
  let u = (clientX - r.left) / r.width;
  if (view.facing === 'left') u = 1 - u;
  const v = (clientY - r.top) / r.height;
  const cx = Math.min(mask.w - 1, Math.floor(u * mask.w));
  const cy = Math.min(mask.h - 1, Math.floor(v * mask.h));
  return mask.data.charCodeAt(cy * mask.w + cx) === 49; // '1'
}

/** 最近一次点到小人的位置和时间：连点时小人在跳、在换动作，这个位置附近一小会儿内都算点在小人身上 */
let lastPress: { x: number; y: number; at: number } | null = null;
const PRESS_GRACE_MS = 700;
const PRESS_GRACE_PX = 14;

function nearLastPress(x: number, y: number): boolean {
  return lastPress !== null && Date.now() - lastPress.at < PRESS_GRACE_MS && Math.hypot(x - lastPress.x, y - lastPress.y) <= PRESS_GRACE_PX;
}

/** 这个位置在小人身上、在气泡上，还是都不在。穿透判断和主进程判断按在哪儿都只用这一个规则 */
function hoverAt(x: number, y: number): Hover {
  if (nearLastPress(x, y)) return 'body';
  if (!bubble.hidden) {
    const b = bubble.getBoundingClientRect();
    // 小尖角在气泡下面（平时）或上面（贴着屏幕顶时）
    const below = bubble.classList.contains('below');
    if (x >= b.left && x <= b.right && y >= b.top - (below ? 8 : 0) && y <= b.bottom + (below ? 0 : 8)) return 'bubble';
  }
  const url = frames[frameIdx];
  return url && maskAt(url, x, y) ? 'body' : null;
}

/** 告诉主进程鼠标在哪儿（主进程据此设穿透、判断按在小人还是气泡上）；没变就不发 */
function setHover(next: Hover): void {
  if (next === hover) return;
  hover = next;
  api.setHover(next);
}

/** 最近一次鼠标位置；还没移动过时为 null */
let lastMouse: { x: number; y: number } | null = null;

/** 小人或气泡变了（换帧、气泡消失）：按鼠标当前位置重新告诉主进程 */
function recheckPassthrough(): void {
  if (lastMouse) setHover(hoverAt(lastMouse.x, lastMouse.y));
}

/** 最近一次真实鼠标移动的时间：比主进程发来的位置快照新，就不用快照 */
let lastMoveAt = -Infinity;

document.addEventListener('mousemove', (e) => {
  lastMouse = { x: e.clientX, y: e.clientY };
  lastMoveAt = performance.now();
  setHover(hoverAt(e.clientX, e.clientY));
});
document.addEventListener('mouseleave', () => {
  lastMouse = null;
  setHover(null);
});
// 收到的按下、松开报给主进程，和主进程自己读的鼠标主键合起来判断（Windows 有时吞掉这里的按下）
for (const kind of ['down', 'up'] as const)
  document.addEventListener(kind === 'down' ? 'mousedown' : 'mouseup', (e) => {
    if (e.button === 0) api.pointer(kind, hoverAt(e.clientX, e.clientY));
  });
document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (hoverAt(e.clientX, e.clientY)) api.contextMenu();
});

// ───────── 主进程消息 ─────────

api.onInit((i) => {
  init = i;
  document.documentElement.style.setProperty('--sprite-h', `${i.spriteHeight}px`);
  document.documentElement.style.setProperty('--space', `${i.bubbleSpace}px`);
  view = i.view;
  render();
});
api.onView((v) => {
  const poseOrOutfitChanged = v.pose !== view.pose || v.outfit !== view.outfit;
  posePopped = v.pose !== view.pose && !['walk', 'drag', 'fall', 'idle'].includes(v.pose);
  view = v;
  if (poseOrOutfitChanged) render();
  else sprite.classList.toggle('left', view.facing === 'left');
});
api.onEffect(playEffect);
api.onRoom((r) => {
  room = r;
  placeBubble();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInterval(frameTimer);
    clearTimeout(blinkTimer);
    clearInterval(zTimer);
    body.classList.remove(...BODY_FX);
  } else if (init) {
    render();
  }
});
api.onPassthrough(() => {
  // 主进程自己改了穿透（拖动、放下、藏起来）：马上按鼠标当前位置重新报告。
  // 主进程只在自己改的时候发这条，不回应页面的报告，免得旧回应把页面记的位置冲掉
  hover = undefined;
  recheckPassthrough();
});
api.onMouseAt((p) => {
  // 快照是主进程发出时的位置；这期间已经收到过真实的鼠标移动，就以真实的为准
  if (performance.now() - lastMoveAt > 300) lastMouse = p;
  lastPress = null;
  hover = undefined;
  if (lastMouse) recheckPassthrough();
  else setHover(null);
});
api.onPressed(() => {
  if (!lastMouse) return;
  lastPress = { ...lastMouse, at: Date.now() };
  // 宽限期过了按当前姿势重新判断要不要穿透
  window.setTimeout(recheckPassthrough, PRESS_GRACE_MS + 20);
});
api.onTilt((deg) => {
  body.style.rotate = deg === 0 ? '' : `${deg}deg`;
});
api.onBubble((b) => {
  if (!b) {
    bubble.hidden = true;
    recheckPassthrough();
    return;
  }
  bubbleText.textContent = b.text;
  bubble.hidden = false;
  placeBubble();
  bubble.style.animation = 'none';
  void bubble.offsetWidth;
  bubble.style.animation = '';
});
api.onStopVoice(() => {
  audio?.pause();
  audio = null;
});
api.onPlay((url, volume) => {
  audio?.pause();
  audio = new Audio(url);
  audio.volume = volume;
  void audio.play().catch(() => undefined);
});

api.ready();
