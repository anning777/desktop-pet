// Windows 接口：某块屏幕上是不是有全屏的视频 / 游戏 / 演示；鼠标左键是不是按着
import koffi from 'koffi';
import { coversWhole, type Area } from '../shared/placement';

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
type Handle = unknown;

// Windows 的 BOOL 是 4 字节整数，按 int 声明，非 0 就是"是"
interface Native {
  GetTopWindow(h: Handle): Handle;
  GetWindow(h: Handle, cmd: number): Handle;
  IsWindowVisible(h: Handle): number;
  IsIconic(h: Handle): number;
  IsZoomed(h: Handle): number;
  GetWindowLongW(h: Handle, index: number): number;
  GetWindowRect(h: Handle, out: Rect): number;
  GetWindowThreadProcessId(h: Handle, out: number[]): number;
  GetClassNameW(h: Handle, buf: Buffer, max: number): number;
  MonitorFromPoint(pt: { x: number; y: number }, flags: number): Handle;
  GetMonitorInfoW(m: Handle, info: { cbSize: number; rcMonitor: Rect; rcWork: Rect; dwFlags: number }): number;
  dwmCloaked(h: Handle, attr: number, out: number[], size: number): number;
  dwmBounds(h: Handle, attr: number, out: Rect, size: number): number;
  notificationState(out: number[]): number;
}

let buttons: { keyState: (vk: number) => number; metric: (index: number) => number } | null = null;
let native: Native | null = null;

const VK_LBUTTON = 0x01;
const VK_RBUTTON = 0x02;
const SM_SWAPBUTTON = 23;

/**
 * 鼠标主键（平时点东西的那个键）现在是否按着：点小人、拖小人、松手都靠它判断。
 * 读的是物理按键，左撇子在系统里交换了左右键时主键是右键。和全屏检测分开加载，互不影响。
 */
export function isPrimaryButtonDown(): boolean {
  if (!buttons) {
    const user32 = koffi.load('user32.dll');
    buttons = {
      keyState: user32.func('short __stdcall GetAsyncKeyState(int vKey)') as (vk: number) => number,
      metric: user32.func('int __stdcall GetSystemMetrics(int nIndex)') as (index: number) => number,
    };
  }
  const vk = buttons.metric(SM_SWAPBUTTON) ? VK_RBUTTON : VK_LBUTTON;
  return (buttons.keyState(vk) & 0x8000) !== 0;
}

let typesReady = false;

function load(): Native {
  if (native) return native;
  // 类型只登记一次：后面加载失败时下次还能重试，不会因为类型重名一直出错
  if (!typesReady) {
    koffi.pointer('HANDLE', koffi.opaque());
    koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    koffi.struct('POINT', { x: 'long', y: 'long' });
    koffi.struct('MONITORINFO', { cbSize: 'uint32', rcMonitor: 'RECT', rcWork: 'RECT', dwFlags: 'uint32' });
    typesReady = true;
  }
  const user32 = koffi.load('user32.dll');
  const dwm = koffi.load('dwmapi.dll');
  native = {
    GetTopWindow: user32.func('HANDLE __stdcall GetTopWindow(HANDLE hWnd)'),
    GetWindow: user32.func('HANDLE __stdcall GetWindow(HANDLE hWnd, uint32 uCmd)'),
    IsWindowVisible: user32.func('int __stdcall IsWindowVisible(HANDLE hWnd)'),
    IsIconic: user32.func('int __stdcall IsIconic(HANDLE hWnd)'),
    IsZoomed: user32.func('int __stdcall IsZoomed(HANDLE hWnd)'),
    GetWindowLongW: user32.func('long __stdcall GetWindowLongW(HANDLE hWnd, int nIndex)'),
    GetWindowRect: user32.func('int __stdcall GetWindowRect(HANDLE hWnd, _Out_ RECT *lpRect)'),
    GetWindowThreadProcessId: user32.func('uint32 __stdcall GetWindowThreadProcessId(HANDLE hWnd, _Out_ uint32 *lpdwProcessId)'),
    GetClassNameW: user32.func('int __stdcall GetClassNameW(HANDLE hWnd, _Out_ uint16 *lpClassName, int nMaxCount)'),
    MonitorFromPoint: user32.func('HANDLE __stdcall MonitorFromPoint(POINT pt, uint32 dwFlags)'),
    GetMonitorInfoW: user32.func('int __stdcall GetMonitorInfoW(HANDLE hMonitor, _Inout_ MONITORINFO *lpmi)'),
    dwmCloaked: dwm.func('long __stdcall DwmGetWindowAttribute(HANDLE hwnd, uint32 dwAttribute, _Out_ int *pvAttribute, uint32 cbAttribute)'),
    dwmBounds: dwm.func('long __stdcall DwmGetWindowAttribute(HANDLE hwnd, uint32 dwAttribute, _Out_ RECT *pvAttribute, uint32 cbAttribute)'),
    notificationState: koffi.load('shell32.dll').func('long __stdcall SHQueryUserNotificationState(_Out_ int *pquns)'),
  };
  return native;
}

const GW_HWNDNEXT = 2;
const GWL_EXSTYLE = -20;
const WS_EX_TOPMOST = 0x8;
const WS_EX_TRANSPARENT = 0x20;
const WS_EX_TOOLWINDOW = 0x80;
const WS_EX_NOACTIVATE = 0x08000000;
const DWMWA_EXTENDED_FRAME_BOUNDS = 9;
const DWMWA_CLOAKED = 14;
const MONITOR_DEFAULTTONEAREST = 2;
const QUNS_PRESENTATION_MODE = 4;
/** 桌面、任务栏：盖满屏幕也不算全屏 */
const SHELL_CLASSES = new Set(['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd']);

/**
 * 这个点（物理像素）所在的那块屏幕，最上面是不是一个全屏窗口：全屏看视频、打游戏、放映。
 * 双屏时只看小人所在的那一块：另一块在全屏放视频，这一块照常。
 * 查不出来（接口出错）就当不是全屏，小人照常显示。
 */
export function isFullscreenOn(point: { x: number; y: number }): boolean {
  try {
    return scan(load(), point);
  } catch {
    return false;
  }
}

function scan(n: Native, point: { x: number; y: number }): boolean {
  const state = [0];
  if (n.notificationState(state) === 0 && state[0] === QUNS_PRESENTATION_MODE) return true;

  // 屏幕范围直接问系统要（物理像素），不从逻辑像素换算：150% 缩放时换算会差 1 像素
  const info = { cbSize: 40, rcMonitor: { left: 0, top: 0, right: 0, bottom: 0 }, rcWork: { left: 0, top: 0, right: 0, bottom: 0 }, dwFlags: 0 };
  if (!n.GetMonitorInfoW(n.MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST), info)) return false;
  const m = info.rcMonitor;
  const screenRect: Area = { x: m.left, y: m.top, width: m.right - m.left, height: m.bottom - m.top };

  // 从最上层往下看：跳过看不见的、最小化的、自己的、穿透的浮层和桌面任务栏；
  // 碰到盖满这块屏幕的就是全屏；碰到压在这块屏幕上的普通窗口就说明对方在用别的，不算全屏
  const rect: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
  const pid = [0];
  const cloaked = [0];
  const cls = Buffer.alloc(128);
  let h = n.GetTopWindow(null);
  for (let i = 0; h && i < 3000; i++, h = n.GetWindow(h, GW_HWNDNEXT)) {
    if (!n.IsWindowVisible(h) || n.IsIconic(h)) continue;
    const ex = n.GetWindowLongW(h, GWL_EXSTYLE);
    if (ex & (WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)) continue;
    n.GetWindowThreadProcessId(h, pid);
    if (pid[0] === process.pid) continue;
    // 看得见的边框：最大化窗口四周各有几像素看不见的边，会伸到隔壁屏幕上，不能算压着隔壁
    if (n.dwmBounds(h, DWMWA_EXTENDED_FRAME_BOUNDS, rect, 16) !== 0 && !n.GetWindowRect(h, rect)) continue;
    if (rect.right <= rect.left || rect.bottom <= rect.top) continue;
    const overlaps = rect.left < screenRect.x + screenRect.width && rect.right > screenRect.x && rect.top < screenRect.y + screenRect.height && rect.bottom > screenRect.y;
    if (!overlaps) continue;
    if (n.dwmCloaked(h, DWMWA_CLOAKED, cloaked, 4) === 0 && cloaked[0] !== 0) continue;
    const len = n.GetClassNameW(h, cls, 64);
    if (SHELL_CLASSES.has(cls.toString('utf16le', 0, len * 2))) continue;
    if (!n.IsZoomed(h) && coversWhole(rect, screenRect)) return true;
    if (!(ex & WS_EX_TOPMOST)) return false;
  }
  return false;
}
