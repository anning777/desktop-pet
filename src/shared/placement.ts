// 小人能放到哪儿：用人物身体的大小算，而不是整个窗口（窗口两边、上下还留着放气泡的透明位置）。
// 这样身体能贴到屏幕左右边和顶边；窗口多出来的透明部分露到屏幕外没关系。

/** 姿势图里人物身体左右各占画布高度的比例（画布 400×480，人物约在 101–299 列） */
export const BODY_HALF_W = 0.21;
/** 人物头顶到画布底的高度占画布高度的比例（头顶约在第 33 行） */
export const BODY_TOP = 0.93;

/** 小人显示高度（逻辑像素） */
export const SPRITE_H = { small: 120, medium: 160, large: 200 } as const;
/** 小人上方、下方各留这么高放气泡（贴着屏幕顶时气泡改到脚下） */
export const BUBBLE_SPACE = 150;
/** 气泡最宽（和 pet.css 的 #bubble max-width 一致） */
export const BUBBLE_MAX_W = 240;
/** 窗口宽度：小人贴着屏幕边时，窗口露在屏幕里的那一半也要放得下最宽的气泡加两边各 8 的边距 */
export const WIN_W = 470;

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 脚底中心点 x 的范围：身体左右边正好贴到屏幕边 */
export function xLimits(area: Area, spriteH: number): [number, number] {
  const half = spriteH * BODY_HALF_W;
  return [area.x + half, area.x + area.width - half];
}

/** 把脚底中心点放回屏幕：左右贴边为止，头顶不出屏幕顶，脚不低于地面（屏幕可用区域的底边） */
export function clampFoot(p: { x: number; y: number }, area: Area, spriteH: number): { x: number; y: number } {
  const [minX, maxX] = xLimits(area, spriteH);
  return {
    x: Math.min(maxX, Math.max(minX, p.x)),
    y: Math.min(area.y + area.height, Math.max(area.y + spriteH * BODY_TOP, p.y)),
  };
}

/**
 * 左右相邻的几块屏幕连成的一片，返回这一片的左右边。
 * 走路（不给 atHeight）：只连地面（可用区域底边）一样高的，走过去脚下还是地面；
 * 被扔出去在空中飞（atHeight = 脚底所在高度）：只连在这个高度上有画面的屏幕。
 * 两块屏幕高低不齐时，在矮的那块底边以下就飞不过去，免得落到两块屏幕都看不到的地方。
 */
export function walkSpan(areas: readonly Area[], current: Area, atHeight?: number): { left: number; right: number } {
  const floor = current.y + current.height;
  const joins = (a: Area) =>
    atHeight === undefined ? Math.abs(a.y + a.height - floor) <= 2 : atHeight >= a.y && atHeight < a.y + a.height;
  let left = current.x;
  let right = current.x + current.width;
  for (let grown = true; grown; ) {
    grown = false;
    for (const a of areas) {
      if (!joins(a)) continue;
      if (Math.abs(a.x + a.width - left) <= 2 && a.x < left) {
        left = a.x;
        grown = true;
      }
      if (Math.abs(a.x - right) <= 2 && a.x + a.width > right) {
        right = a.x + a.width;
        grown = true;
      }
    }
  }
  return { left, right };
}

/** 在空中飞时用来判断能不能过接缝的高度：脚底高度，限制在当前屏幕的上下范围里（扔到屏幕顶上方时按顶边算） */
export function flightHeight(current: Area, footY: number): number {
  return Math.min(current.y + current.height - 1, Math.max(current.y, footY - 1));
}

/** 这个点在不在某一块屏幕的可用区域里 */
export function onAnyScreen(areas: readonly Area[], x: number, y: number): boolean {
  return areas.some((a) => x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height);
}

/** 一个窗口是不是盖满了整块屏幕（全屏看视频、打游戏、放映） */
export function coversWhole(win: { left: number; top: number; right: number; bottom: number }, screenRect: Area): boolean {
  return win.left <= screenRect.x && win.top <= screenRect.y && win.right >= screenRect.x + screenRect.width && win.bottom >= screenRect.y + screenRect.height;
}
