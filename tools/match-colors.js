// 把一张姿势图的色调对齐到参考图（站姿）：按颜色分几类（皮肤、浅色衣物、白鞋、头发、蓝 T 恤、绿围巾），
// 每类算出和参考图的颜色差，每个像素按它离哪一类近来挪；离哪类都远的（轮廓线、手表等）基本不动。
// 走路的两张图是后来单独生成的，整张偏暗偏暖；不校色的话走路时两张图来回切，脸和衣服会一闪一闪变色。
// tests/sprite-colors.test.ts 检查各姿势图的这几类颜色和站姿差得不多。
// 用法：node match-colors.js <要校色的图> <参考图> [输出图，默认覆盖原图]
const sharp = require('sharp');

function toLab(r, g, b) {
  const f = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const R = f(r);
  const G = f(g);
  const B = f(b);
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const X = t((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const Y = t(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const Z = t((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}

function toRgb(L, a, b) {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inv = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047;
  const Y = inv(fy);
  const Z = inv(fz) * 1.08883;
  const g = (c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  };
  return [g(3.2406 * X - 1.5372 * Y - 0.4986 * Z), g(-0.9689 * X + 1.8758 * Y + 0.0415 * Z), g(0.0557 * X - 0.204 * Y + 1.057 * Z)];
}

/** 颜色类别：用来对齐色调，也用来检查各姿势图颜色一致 */
const CLASSES = {
  skin: ([L, a, b]) => L > 50 && L < 93 && a > 7 && a < 30 && b > 10,
  cream: ([L, a, b]) => L > 72 && Math.abs(a) < 4 && b > 3 && b < 28,
  white: ([L, a, b]) => L > 90 && Math.hypot(a, b) < 3,
  hair: ([L]) => L < 22,
  blue: ([, , b]) => b < -12,
  green: ([, a]) => a < -8,
};

const median = (arr) => {
  const v = Float64Array.from(arr).sort();
  return v[Math.floor(v.length / 2)];
};

/** 上身、下身分界（占画布高度的比例，外套下摆一带）；两边各留一段渐变，免得出现分界线 */
const WAIST = 0.74;
const BLEND = 0.04;
const lowerShare = (y, h) => Math.min(1, Math.max(0, (y / h - (WAIST - BLEND)) / (2 * BLEND)));

/**
 * 每类颜色的中位数（只看不透明像素；少于 200 个像素就算没有）。
 * 上身、下身分开算：同一类浅色，外套和裤子在不同的图里可能一个偏黄一个不偏。
 */
async function classColors(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const zones = { upper: {}, lower: {}, all: {} };
  for (const z of Object.values(zones)) for (const k of Object.keys(CLASSES)) z[k] = [[], [], []];
  for (let p = 0; p < info.width * info.height; p++) {
    if (data[p * 4 + 3] < 230) continue;
    const c = toLab(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
    const zone = Math.floor(p / info.width) < info.height * WAIST ? zones.upper : zones.lower;
    for (const [k, test] of Object.entries(CLASSES))
      if (test(c)) {
        for (let i = 0; i < 3; i++) {
          zone[k][i].push(c[i]);
          zones.all[k][i].push(c[i]);
        }
        break;
      }
  }
  const out = {};
  for (const [z, classes] of Object.entries(zones)) {
    out[z] = {};
    for (const [k, v] of Object.entries(classes)) out[z][k] = v[0].length >= 200 ? v.map(median) : null;
  }
  return out;
}

const SIGMA = 10;
/** 离所有类别都这么远的像素几乎不挪 */
const KEEP = Math.exp(-(25 * 25) / (2 * SIGMA * SIGMA));

/** 某一段（上身或下身）每类颜色要挪多少；这一段里某类太少就用整张图的 */
function shiftsFor(src, ref, zone) {
  const out = [];
  for (const k of Object.keys(CLASSES)) {
    const [s, r] = src[zone][k] && ref[zone][k] ? [src[zone][k], ref[zone][k]] : [src.all[k], ref.all[k]];
    if (s && r) out.push({ at: s, by: [0, 1, 2].map((i) => r[i] - s[i]) });
  }
  return out;
}

function moveFor(c, shifts) {
  let total = KEEP;
  const move = [0, 0, 0];
  for (const s of shifts) {
    const d2 = (c[0] - s.at[0]) ** 2 + (c[1] - s.at[1]) ** 2 + (c[2] - s.at[2]) ** 2;
    const w = Math.exp(-d2 / (2 * SIGMA * SIGMA));
    total += w;
    for (let i = 0; i < 3; i++) move[i] += w * s.by[i];
  }
  return move.map((v) => v / total);
}

async function matchColors(file, refFile, outFile = file) {
  const src = await classColors(file);
  const ref = await classColors(refFile);
  const upper = shiftsFor(src, ref, 'upper');
  const lower = shiftsFor(src, ref, 'lower');
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let p = 0; p < info.width * info.height; p++) {
    if (data[p * 4 + 3] === 0) continue;
    const c = toLab(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
    const t = lowerShare(Math.floor(p / info.width), info.height);
    const mu = t < 1 ? moveFor(c, upper) : [0, 0, 0];
    const ml = t > 0 ? moveFor(c, lower) : [0, 0, 0];
    const rgb = toRgb(...[0, 1, 2].map((i) => c[i] + mu[i] * (1 - t) + ml[i] * t));
    data[p * 4] = rgb[0];
    data[p * 4 + 1] = rgb[1];
    data[p * 4 + 2] = rgb[2];
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toFile(outFile);
}

module.exports = { matchColors, classColors };

if (require.main === module) {
  const [file, ref, out] = process.argv.slice(2);
  matchColors(file, ref, out).then(() => console.log('ok'));
}
