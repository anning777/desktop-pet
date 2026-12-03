// 守卫测试：拦住"走路时脸和裤子一闪一闪变色"。
// 走路的几张图每秒来回切好几次，色调要和站姿、彼此之间都对得上；
// 其他姿势只在换动作时切一次，脸和裤子的颜色也不能偏太多。
// 走路图偏了：重新跑 node tools/process-sprites.js（会按站姿图校色，见 tools/match-colors.js）。
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Lab = [number, number, number];
type Zone = Record<string, Lab | null>;
type ClassColors = { upper: Zone; lower: Zone; all: Zone };
const { classColors } = createRequire(import.meta.url)('../tools/match-colors.js') as {
  classColors: (file: string) => Promise<ClassColors>;
};

const SPRITES = join(__dirname, '..', 'art', 'sprites');
/** 走路图之间、走路图和站姿之间，每类颜色最多差这么多（校色前最差的一张脸差 7、裤子差 8） */
const WALK_MAX = 3;
/** 其他姿势和站姿比，脸、裤子最多差这么多 */
const POSE_MAX = 4.5;

const diff = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ZONE_NAME = { upper: '上身', lower: '下身' } as const;
const CLASS_NAME: Record<string, string> = { skin: '皮肤', cream: '浅色衣物', white: '白鞋', hair: '头发', blue: '蓝 T 恤', green: '绿围巾' };

/** 两张图每段每类颜色的差，只比两张都有的 */
function gaps(a: ClassColors, b: ClassColors, only?: readonly [keyof typeof ZONE_NAME, string][]): { what: string; gap: number }[] {
  const out: { what: string; gap: number }[] = [];
  for (const zone of ['upper', 'lower'] as const)
    for (const k of Object.keys(a[zone])) {
      if (only && !only.some(([z, c]) => z === zone && c === k)) continue;
      const x = a[zone][k];
      const y = b[zone][k];
      if (x && y) out.push({ what: `${ZONE_NAME[zone]}${CLASS_NAME[k] ?? k}`, gap: diff(x, y) });
    }
  return out;
}

for (const outfit of readdirSync(SPRITES)) {
  const dir = join(SPRITES, outfit);
  const walks = readdirSync(dir).filter((f) => /^walk-\d\.png$/.test(f));
  const poses = readdirSync(dir).filter((f) => f.endsWith('.png') && f !== 'idle.png' && !walks.includes(f));

  describe(`${outfit}：姿势图颜色一致`, () => {
    it('走路的每张图和站姿、和彼此颜色都对得上', async () => {
      const idle = await classColors(join(dir, 'idle.png'));
      const frames = await Promise.all(walks.map((f) => classColors(join(dir, f))));
      const pairs: [string, ClassColors, ClassColors][] = [];
      frames.forEach((f, i) => pairs.push([`${walks[i]} 和站姿`, f, idle]));
      for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) pairs.push([`${walks[i]} 和 ${walks[j]}`, frames[i]!, frames[j]!]);
      for (const [name, a, b] of pairs)
        for (const { what, gap } of gaps(a, b))
          expect(gap, `${outfit} ${name}：${what}颜色差 ${gap.toFixed(1)}，走路时会一闪一闪变色；重新跑 node tools/process-sprites.js 校色`).toBeLessThanOrEqual(WALK_MAX);
    });

    it('其他姿势的脸和裤子颜色和站姿差得不多', async () => {
      const idle = await classColors(join(dir, 'idle.png'));
      for (const f of poses) {
        const pose = await classColors(join(dir, f));
        for (const { what, gap } of gaps(pose, idle, [
          ['upper', 'skin'],
          ['lower', 'cream'],
        ]))
          expect(gap, `${outfit}/${f}：${what}颜色和站姿差 ${gap.toFixed(1)}，换动作时会突然变色；用 tools/match-colors.js 按站姿校色或重画`).toBeLessThanOrEqual(POSE_MAX);
      }
    });
  });
}
