// 没有画好的走路图时，用站姿 idle.png 拼出 4 帧"左右脚交替抬起、身子轻轻摇摆"的走路动画。
// 把站姿切成上半身和左右两条腿，腿绕胯部转一点并抬起，上半身绕胯部晃一点。
// 用法：node make-walk.js <装扮目录>   例如 node make-walk.js ../art/sprites/default
const sharp = require('sharp');
const path = require('path');

const HIP_Y = 380; // 上半身和腿的分界（衣摆、手都在这行以上）
const MID_X = 198; // 两腿之间的缝
const PAD = 120;
const LEG_TOP = HIP_Y - 26; // 腿往上多留一截裤子，上半身抬起或倾斜时不露缝
const PANTS = [149, 249]; // 这一截只取裤子宽度，避开两边的手

const FRAMES = [
  // 左腿抬起、身子往右倾
  { left: { angle: 7, lift: 12 }, right: { angle: 0, lift: 0 }, body: { angle: 2.5, lift: 2 } },
  { left: { angle: 0, lift: 0 }, right: { angle: 0, lift: 0 }, body: { angle: 0, lift: 5 } },
  // 右腿抬起、身子往左倾
  { left: { angle: 0, lift: 0 }, right: { angle: -7, lift: 12 }, body: { angle: -2.5, lift: 2 } },
  { left: { angle: 0, lift: 0 }, right: { angle: 0, lift: 0 }, body: { angle: 0, lift: 5 } },
];

async function layer(raw, w, h, keep) {
  const data = Buffer.from(raw);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!keep(x, y)) data[(y * w + x) * 4 + 3] = 0;
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** 绕 (px, py) 顺时针转 angle 度，再整体上移 lift，返回放到大画布上的位置 */
async function place(buf, w, h, angle, px, py, lift) {
  if (angle === 0) return { input: buf, left: PAD, top: PAD - lift };
  const rotated = await sharp(buf).rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const meta = await sharp(rotated).metadata();
  const t = (angle * Math.PI) / 180;
  const cx = w / 2, cy = h / 2;
  const dx = px - cx, dy = py - cy;
  // 屏幕坐标（y 朝下）里的顺时针旋转
  const rx = dx * Math.cos(t) - dy * Math.sin(t);
  const ry = dx * Math.sin(t) + dy * Math.cos(t);
  const left = Math.round(px - (meta.width / 2 + rx)) + PAD;
  const top = Math.round(py - (meta.height / 2 + ry)) + PAD - lift;
  return { input: rotated, left, top };
}

(async () => {
  const dir = path.resolve(process.argv[2]);
  const { data, info } = await sharp(path.join(dir, 'idle.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const upper = await layer(data, w, h, (x, y) => y < HIP_Y);
  const inLeg = (x, y) => y >= HIP_Y || (y >= LEG_TOP && x >= PANTS[0] && x <= PANTS[1]);
  const legL = await layer(data, w, h, (x, y) => inLeg(x, y) && x < MID_X);
  const legR = await layer(data, w, h, (x, y) => inLeg(x, y) && x >= MID_X);

  for (const [i, f] of FRAMES.entries()) {
    const parts = [
      await place(legL, w, h, f.left.angle, MID_X - 22, HIP_Y, f.left.lift),
      await place(legR, w, h, f.right.angle, MID_X + 22, HIP_Y, f.right.lift),
      await place(upper, w, h, f.body.angle, MID_X, HIP_Y + 20, f.body.lift),
    ];
    const big = await sharp({ create: { width: w + PAD * 2, height: h + PAD * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(parts)
      .png()
      .toBuffer();
    await sharp(big).extract({ left: PAD, top: PAD, width: w, height: h }).png().toFile(path.join(dir, `walk-${i + 1}.png`));
  }
  console.log('ok walk-1..4', dir);
})();
