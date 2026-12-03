// 点小人：按下、松开怎么算。
// 松开只认小人页面收到的：页面的松开和页面的按下严格按先后到达。
// 按下认两路，谁先到算谁：页面收到的按下，或主进程读鼠标主键看到的按下——
// 小人窗口不能获得焦点，Windows 有时会把点它的"按下"吞掉、只给页面"松开"，这时靠读按键补上按下，拖动才能开始。
// 页面收不到这次松开时（按下被吞、又在小人外面松的手；或者一直等不到），由主进程判断后收尾（end）。
// 不比较两边的时间：主进程、页面卡顿，系统校时，都不会让一次点击算成两次。
import type { Hover } from './ipc';

export type PressEvent =
  /** 按下：页面收到的（fromPage），或读按键看到的；正按着时再来的按下是另一路报的同一次 */
  | { kind: 'down'; at: Hover; fromPage: boolean }
  /** 页面收到的松开 */
  | { kind: 'up'; at: Hover }
  /** 页面收不到这次松开了：按松开收尾，之后迟到的那条页面松开不再算一次点击 */
  | { kind: 'end' };

export interface PressState {
  /** 正按着：按在哪儿（undefined 表示没按着） */
  held: Hover | undefined;
  /** 页面收到了这次按下：页面一定也会收到这次松开（按下时页面接管了鼠标） */
  pageSawDown: boolean;
  /** 上次是收尾结束的：页面那条迟到的松开来了也不再算一次点击（主进程 1 秒后作废这个标记） */
  lateUpExpected: boolean;
}

export const NOT_PRESSING: PressState = { held: undefined, pageSawDown: false, lateUpExpected: false };

/** press：按在小人身上；release：从小人身上松开；bubble：点了一下气泡（翻到下一句） */
export type PressAction = 'press' | 'release' | 'bubble';

export function stepPress(s: PressState, e: PressEvent): { state: PressState; actions: PressAction[] } {
  if (e.kind === 'down') {
    // 正按着：是另一路报来的同一次按下
    if (s.held !== undefined) return { state: e.fromPage ? { ...s, pageSawDown: true } : s, actions: [] };
    return { state: { held: e.at, pageSawDown: e.fromPage, lateUpExpected: false }, actions: e.at === 'body' ? ['press'] : [] };
  }
  if (e.kind === 'end') {
    if (s.held === undefined) return { state: s, actions: [] };
    return { state: { held: undefined, pageSawDown: false, lateUpExpected: true }, actions: s.held === 'body' ? ['release'] : [] };
  }
  const idle = NOT_PRESSING;
  if (s.held === 'body') return { state: idle, actions: ['release'] };
  if (s.held === 'bubble') return { state: idle, actions: e.at === 'bubble' ? ['bubble'] : [] };
  if (s.held === null) return { state: idle, actions: [] };
  if (s.lateUpExpected) return { state: idle, actions: [] };
  // 没看到按下就松开了：按下被吞、又快到读按键整次漏掉（比如触摸板轻点），当成一次完整的点击
  if (e.at === 'body') return { state: idle, actions: ['press', 'release'] };
  if (e.at === 'bubble') return { state: idle, actions: ['bubble'] };
  return { state: idle, actions: [] };
}
