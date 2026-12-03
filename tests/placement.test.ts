// 守卫测试：拦住"小人放不到屏幕边上"。按人物身体的大小（而不是整个窗口）限制位置。
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { BODY_HALF_W, BODY_TOP, BUBBLE_MAX_W, BUBBLE_SPACE, clampFoot, coversWhole, flightHeight, onAnyScreen, SPRITE_H, walkSpan, WIN_W, xLimits, type Area } from '../src/shared/placement';

const SPRITES = join(__dirname, '..', 'art', 'sprites');
const area = { x: 0, y: 0, width: 1920, height: 1040 };

/** 站姿图里身体的左右范围、头顶位置，换算成"占画布高度的比例" */
async function idleBody(outfit: string): Promise<{ halfW: number; top: number }> {
  const { data, info } = await sharp(join(SPRITES, outfit, 'idle.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width;
  let x1 = 0;
  let y0 = info.height;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if ((data[(y * info.width + x) * 4 + 3] ?? 0) > 40) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
      }
  return { halfW: Math.max(info.width / 2 - x0, x1 - info.width / 2) / info.height, top: (info.height - y0) / info.height };
}

describe('小人能放到屏幕边上（拦：被整个窗口宽度挡住、离边还差一截）', () => {
  it('站在最左、最右时身体贴着屏幕边（差不到 3 像素）', () => {
    const h = 160;
    const [minX, maxX] = xLimits(area, h);
    expect(Math.abs(minX - h * BODY_HALF_W - area.x)).toBeLessThan(3);
    expect(Math.abs(area.x + area.width - (maxX + h * BODY_HALF_W))).toBeLessThan(3);
  });

  it('放到最上面时头顶贴着屏幕顶，脚不会低于地面', () => {
    const h = 160;
    expect(clampFoot({ x: 500, y: -999 }, area, h).y - h * BODY_TOP).toBeCloseTo(area.y);
    expect(clampFoot({ x: 500, y: 99999 }, area, h).y).toBe(area.y + area.height);
    expect(clampFoot({ x: -999, y: 500 }, area, h).x).toBeCloseTo(h * BODY_HALF_W);
  });

  it('贴着屏幕边时，窗口露在屏幕里的部分放得下最宽的气泡（拦：贴边时长台词被截断）', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'renderer', 'pet', 'pet.css'), 'utf8');
    expect(css.includes(`max-width: ${BUBBLE_MAX_W}px;`), 'pet.css 的气泡最宽要和 BUBBLE_MAX_W 一致').toBe(true);
    for (const h of Object.values(SPRITE_H)) {
      const visible = WIN_W / 2 + h * BODY_HALF_W;
      expect(visible, `小人高 ${h} 贴边时窗口只露出 ${visible}，放不下 ${BUBBLE_MAX_W} 宽的气泡；加大 WIN_W`).toBeGreaterThanOrEqual(BUBBLE_MAX_W + 16);
    }
  });

  it('气泡位置放得下最长的台词（三行以内）', () => {
    expect(BUBBLE_SPACE, '上下给气泡留的高度至少要放下三行字的气泡').toBeGreaterThanOrEqual(110);
  });

  for (const outfit of readdirSync(SPRITES)) {
    it(`${outfit}：身体比例和姿势图对得上（换了美术图要同步改 placement.ts）`, async () => {
      const body = await idleBody(outfit);
      expect(Math.abs(body.halfW - BODY_HALF_W), `站姿身体半宽是画布高度的 ${body.halfW.toFixed(3)}，BODY_HALF_W 是 ${BODY_HALF_W}`).toBeLessThan(0.03);
      expect(Math.abs(body.top - BODY_TOP), `站姿头顶高度是画布高度的 ${body.top.toFixed(3)}，BODY_TOP 是 ${BODY_TOP}`).toBeLessThan(0.03);
    });
  }
});

describe('左右双屏', () => {
  const left = { x: -2048, y: 0, width: 2048, height: 1104 };
  const right = { x: 0, y: 0, width: 2048, height: 1104 };
  const shortRight = { x: 0, y: 0, width: 1536, height: 816 };

  it('两块屏幕地面一样高：可以从一块走到另一块', () => {
    expect(walkSpan([left, right], right)).toEqual({ left: -2048, right: 2048 });
    expect(walkSpan([left, right], left)).toEqual({ left: -2048, right: 2048 });
  });

  it('地面不一样高（分辨率或任务栏不同）：只在自己这块屏幕上走；扔出去时只在两块屏幕都有画面的高度上能飞过去', () => {
    expect(walkSpan([left, shortRight], shortRight)).toEqual({ left: 0, right: 1536 });
    expect(walkSpan([left, shortRight], shortRight, 500)).toEqual({ left: -2048, right: 1536 });
    expect(walkSpan([left, shortRight], left, 500)).toEqual({ left: -2048, right: 1536 });
    // 矮的那块屏幕底边以下：飞不过去
    expect(walkSpan([left, shortRight], left, 900)).toEqual({ left: -2048, right: 0 });
  });

  it('不挨着的屏幕连不上', () => {
    const far = { x: 2100, y: 0, width: 1920, height: 1104 };
    expect(walkSpan([right, far], right)).toEqual({ left: 0, right: 2048 });
  });

  it('只有盖满整块屏幕的窗口才算全屏；最大化的窗口（露出任务栏）不算', () => {
    const screen = { x: 0, y: 0, width: 2560, height: 1440 };
    expect(coversWhole({ left: 0, top: 0, right: 2560, bottom: 1440 }, screen)).toBe(true);
    expect(coversWhole({ left: -8, top: -8, right: 2568, bottom: 1388 }, screen)).toBe(false);
    expect(coversWhole({ left: -2560, top: 0, right: 0, bottom: 1440 }, screen)).toBe(false);
  });
});

// 照着小人窗口里"被扔出去"的那段物理（src/main/pet.ts 的 fall，不含落地兜底）模拟，屏幕找法照 Electron 的"离这个点最近的屏幕"
describe('左右双屏：被扔出去以后总能落在看得见的地方（拦：高低不齐的两块屏幕，从接缝下方飞过去落到屏幕外）', () => {
  interface Display {
    bounds: Area;
    workArea: Area;
  }
  const display = (x: number, y: number, width: number, height: number): Display => ({
    bounds: { x, y, width, height },
    workArea: { x, y, width, height: height - 40 },
  });
  const nearest = (ds: Display[], x: number, y: number): Display => {
    let best = ds[0]!;
    let bestD = Infinity;
    for (const d of ds) {
      const b = d.bounds;
      const dx = Math.max(b.x - x, 0, x - (b.x + b.width - 1));
      const dy = Math.max(b.y - y, 0, y - (b.y + b.height - 1));
      if (dx * dx + dy * dy < bestD) {
        bestD = dx * dx + dy * dy;
        best = d;
      }
    }
    return best;
  };

  function throwPet(ds: Display[], start: { x: number; y: number }, v: { x: number; y: number }, h: number): { x: number; y: number } {
    const areas = ds.map((d) => d.workArea);
    let { x, y } = start;
    let vx = v.x;
    let vy = v.y;
    const dt = 0.033;
    for (let i = 0; i < 2000; i++) {
      vy += 2600 * dt;
      x += vx * dt;
      y += vy * dt;
      let area = nearest(ds, Math.round(x), Math.round(y - 1)).workArea;
      const span = walkSpan(areas, area, flightHeight(area, y));
      const [minX, maxX] = [span.left + h * BODY_HALF_W, span.right - h * BODY_HALF_W];
      if (x < minX || x > maxX) {
        x = Math.min(maxX, Math.max(minX, x));
        vx = -vx * 0.4;
      }
      area = nearest(ds, Math.round(x), Math.round(y - 1)).workArea;
      const floor = area.y + area.height;
      if (y >= floor) {
        y = floor;
        if (vy > 900) {
          vy = -vy * 0.28;
          vx *= 0.6;
        } else {
          // 屏幕布局没变时不该靠落地兜底（pet.ts 落地时的 clampToScreen）才回到屏幕上
          return { x, y };
        }
      }
    }
    throw new Error('一直没落地');
  }

  const layouts: Record<string, Display[]> = {
    '左大右小、顶边对齐': [display(0, 0, 1920, 1080), display(1920, 0, 1280, 720)],
    '左大右小、底边对齐': [display(0, 0, 1920, 1080), display(1920, 360, 1280, 720)],
    '左小右大、顶边对齐': [display(-1280, 0, 1280, 720), display(0, 0, 1920, 1080)],
    '一样大': [display(-2048, 0, 2048, 1152), display(0, 0, 2048, 1152)],
    '右边往下错开': [display(0, 0, 1920, 1080), display(1920, 300, 1920, 1080)],
  };

  for (const [name, ds] of Object.entries(layouts)) {
    it(name, () => {
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const areas = ds.map((d) => d.workArea);
      for (let n = 0; n < 400; n++) {
        const h = 160;
        const a = ds[n % ds.length]!.workArea;
        const start = { x: a.x + h * BODY_HALF_W + rnd() * (a.width - 2 * h * BODY_HALF_W), y: a.y + h * BODY_TOP + rnd() * (a.height - h * BODY_TOP) };
        const v = { x: (rnd() * 2 - 1) * 2500, y: (rnd() * 2 - 1) * 2500 };
        const end = throwPet(ds, start, v, h);
        expect(onAnyScreen(areas, end.x, end.y - 1), `${name}：从 ${JSON.stringify(start)} 以速度 ${JSON.stringify(v)} 扔出去，落在 ${JSON.stringify(end)}，不在任何一块屏幕上`).toBe(true);
      }
    });
  }
});
