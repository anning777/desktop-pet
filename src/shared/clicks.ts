// 点小人这一下算什么：单击、双击、开始连戳、连戳中。纯函数，方便测试。
// 规则和平常的鼠标双击、三击一样：两下之间不超过 RAPID_MS 算"连着点"。
// 连着点 1 下是单击，2 下是双击，3 下及以上是连戳。双击要等 RAPID_MS 没有第三下才算数。

export const RAPID_MS = 400;
/** 单击的回应、双击打开纸条本，都要等这么久确认后面没有紧跟着的一下 */
// 比 RAPID_MS 多一点：恰好在 RAPID_MS 边上到来的那一下先被归类成连戳，再轮到确认，不会先开纸条本再判连戳
export const CONFIRM_MS = RAPID_MS + 60;
/** 停手这么久，连戳就算结束（由调用方计时，结束时把状态换回 NO_CLICKS） */
export const POKE_CALM_MS = 1500;

export interface ClickState {
  /** 上一下的时间 */
  lastAt: number;
  /** 连着点了几下（含这一下之前） */
  run: number;
  poking: boolean;
}

/**
 * single：单击（等 CONFIRM_MS 没有下一下再回应）；double：双击（等 CONFIRM_MS 没有第三下再打开纸条本）；
 * pokeStart：刚开始连戳，委屈一次、说一句，并取消前面等着的单击 / 双击；poke：连戳中，只抖一下、不说话。
 */
export type ClickKind = 'single' | 'double' | 'pokeStart' | 'poke';

export const NO_CLICKS: ClickState = { lastAt: -Infinity, run: 0, poking: false };

export function classifyClick(s: ClickState, now: number): { kind: ClickKind; state: ClickState } {
  if (s.poking) return { kind: 'poke', state: { lastAt: now, run: s.run + 1, poking: true } };
  const run = now - s.lastAt <= RAPID_MS ? s.run + 1 : 1;
  const state = { lastAt: now, run, poking: run >= 3 };
  return { kind: run >= 3 ? 'pokeStart' : run === 2 ? 'double' : 'single', state };
}
