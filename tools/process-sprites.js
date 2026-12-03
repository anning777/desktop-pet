// 把 art/raw/<装扮>/<姿势>.png（1024×1024 白底，人物比例统一）处理成程序用的透明底姿势图：
// art/sprites/<装扮>/<姿势>.png，统一 400×480 画布，脚底贴着画布底边。
// 走路：有 walk-1..4.png 就直接用；否则有两张侧身迈步图 walk.png、walk-b.png（两条腿各在前一次）就轮流播放；都没有就用正面站姿拼（make-walk.js）。
// 画好的走路图会按站姿图校色（match-colors.js），免得走路时脸和衣服一闪一闪变色。
// 用法：node process-sprites.js
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { matchColors } = require('./match-colors');

const RAW = path.resolve(__dirname, '../art/raw');
const OUT = path.resolve(__dirname, '../art/sprites');
const CROP = { left: 112, top: 0, width: 800, height: 960 }; // 1024 画布里保留的区域
const SIZE = { width: 400, height: 480 };

/** 从四边把连着的近白色像素变透明，返回 raw RGBA */
async function cutout(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const near = (p) => data[p * 4] > 232 && data[p * 4 + 1] > 232 && data[p * 4 + 2] > 232;
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const p = stack.pop();
    if (seen[p]) continue;
    seen[p] = 1;
    if (!near(p)) continue;
    data[p * 4 + 3] = 0;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  // 贴着透明区的近白像素做半透明，去白边
  for (let p = 0; p < w * h; p++) {
    if (data[p * 4 + 3] === 0 || !near(p)) continue;
    const x = p % w;
    const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w].filter((q) => q >= 0 && q < w * h);
    if (nb.some((q) => data[q * 4 + 3] === 0)) data[p * 4 + 3] = 90;
  }
  return { data, w, h };
}

function bbox({ data, w, h }) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 40) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return { x0, y0, x1, y1 };
}

const toPng = (img) => sharp(img.data, { raw: { width: img.w, height: img.h, channels: 4 } });

async function processPose(file, outFile) {
  // 出图工具偶尔给出不是 1024 的正方形图，先等比缩到 1024
  const meta = await sharp(file).metadata();
  const input = meta.width === 1024 && meta.height === 1024 ? file : await sharp(file).resize(1024, 1024, { fit: 'contain', background: '#ffffff' }).png().toBuffer();
  const img = await cutout(input);
  const b = bbox(img);
  if (b.x0 < CROP.left || b.x1 >= CROP.left + CROP.width || b.y0 < CROP.top) {
    console.warn(`  注意：${path.basename(file)} 人物超出保留区域 ${JSON.stringify(b)}`);
  }
  // 脚底对齐到保留区域底边
  const shift = CROP.top + CROP.height - 1 - b.y1;
  const buf = await toPng(img).png().toBuffer();
  const canvas = await sharp({ create: { width: img.w, height: img.h + Math.max(0, shift), channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: buf, left: 0, top: Math.max(0, shift) }])
    .png()
    .toBuffer();
  await sharp(canvas).extract(CROP).resize(SIZE).png().toFile(outFile);
  return { b, shift };
}

/**
 * 走路的几张图是单独生成的，色调常和其他姿势不一样；走路时几张图每秒来回切好几次，
 * 色调不一样就会看到脸和衣服一闪一闪变色。这里把它们都对齐到站姿图。
 */
async function matchWalkColors(outDir) {
  const ref = path.join(outDir, 'idle.png');
  if (!fs.existsSync(ref)) return;
  for (const f of fs.readdirSync(outDir).filter((n) => /^walk-\d\.png$/.test(n))) await matchColors(path.join(outDir, f), ref);
}

(async () => {
  for (const outfit of fs.readdirSync(RAW)) {
    const dir = path.join(RAW, outfit);
    if (!fs.statSync(dir).isDirectory()) continue;
    const outDir = path.join(OUT, outfit);
    fs.mkdirSync(outDir, { recursive: true });
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png'));
    const hasWalk = [1, 2, 3, 4].every((i) => files.includes(`walk-${i}.png`));
    for (const f of files) {
      if ((/^walk-\d\.png$/.test(f) && !hasWalk) || f === 'walk.png' || f === 'walk-b.png') continue;
      await processPose(path.join(dir, f), path.join(outDir, f));
      console.log(`ok ${outfit}/${f}`);
    }
    if (hasWalk) {
      await matchWalkColors(outDir);
      continue;
    }
    if (files.includes('walk.png') && files.includes('walk-b.png')) {
      // 两张画好的侧身迈步图：walk.png 一条腿在前，walk-b.png 另一条腿在前，轮流播放
      for (const old of fs.readdirSync(outDir).filter((n) => /^walk-\d\.png$/.test(n))) fs.rmSync(path.join(outDir, old));
      await processPose(path.join(dir, 'walk.png'), path.join(outDir, 'walk-1.png'));
      await processPose(path.join(dir, 'walk-b.png'), path.join(outDir, 'walk-2.png'));
      await matchWalkColors(outDir);
      console.log(`ok ${outfit}/walk-1..2（画好的两步，已按站姿校色）`);
    } else if (files.includes('idle.png')) {
      // 没有两张侧身迈步图：用正面站姿拼出左右脚轮流抬起的走路
      execFileSync(process.execPath, [path.join(__dirname, 'make-walk.js'), outDir], { stdio: 'inherit' });
    }
  }
})();
