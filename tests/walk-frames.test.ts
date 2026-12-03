// 守卫测试：拦住"走路时同一条腿一直在前、只是在抖"。
// 每套装扮的走路帧里，相隔半个循环的两帧（两次迈步）腿部必须明显不同。
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

const SPRITES = join(__dirname, '..', 'art', 'sprites');
/** 腿部（画布最下面 28%）不透明区域里，两帧不一样的比例至少要这么多；出过问题的那版只有约 11% */
const MIN_LEG_CHANGE = 0.3;

async function alpha(file: string): Promise<{ data: Buffer; w: number; h: number }> {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

function legChange(a: { data: Buffer; w: number; h: number }, b: { data: Buffer; w: number; h: number }): number {
  let changed = 0;
  let total = 0;
  for (let y = Math.floor(a.h * 0.72); y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const i = (y * a.w + x) * 4 + 3;
      const A = (a.data[i] ?? 0) > 40;
      const B = (b.data[i] ?? 0) > 40;
      if (A || B) {
        total++;
        if (A !== B) changed++;
      }
    }
  }
  return total === 0 ? 0 : changed / total;
}

const outfits = existsSync(SPRITES) ? readdirSync(SPRITES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];

describe('走路帧两条腿轮流迈步', () => {
  for (const outfit of outfits) {
    it(`${outfit}：两次迈步的腿部明显不同（拦：同一条腿一直在前抖动）`, async () => {
      const frames = readdirSync(join(SPRITES, outfit))
        .filter((f) => /^walk-\d+\.png$/.test(f))
        .sort((a, b) => Number(a.slice(5, -4)) - Number(b.slice(5, -4)));
      expect([2, 4], `${outfit} 的走路帧要 2 张（两次迈步）或 4 张（迈步、收拢、迈步、收拢），现在是 ${frames.length} 张`).toContain(frames.length);
      const first = await alpha(join(SPRITES, outfit, frames[0]!));
      const opposite = await alpha(join(SPRITES, outfit, frames[frames.length / 2]!));
      const change = legChange(first, opposite);
      expect(
        change,
        `${outfit} 的 ${frames[0]} 和 ${frames[frames.length / 2]} 腿部只有 ${(change * 100).toFixed(0)}% 不同：两次迈步应该是两条腿各在前一次，换一张另一条腿在前的图`,
      ).toBeGreaterThanOrEqual(MIN_LEG_CHANGE);
    });
  }
});
