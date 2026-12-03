// 把纯白底的角色图抠成透明底：从四边开始把连着的近白色像素变透明，再裁掉空白边
// 用法：node cutout.js <输入.png> <输出.png> [left,top,width,height]
const sharp = require('sharp');
const [, , input, output, box] = process.argv;
(async () => {
  let img = sharp(input).ensureAlpha();
  if (box) {
    const [left, top, width, height] = box.split(',').map(Number);
    img = img.extract({ left, top, width, height });
  }
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const near = (i) => data[i] > 232 && data[i + 1] > 232 && data[i + 2] > 232;
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const p = stack.pop();
    if (seen[p]) continue;
    seen[p] = 1;
    if (!near(p * 4)) continue;
    data[p * 4 + 3] = 0;
    const x = p % w, y = (p - x) / w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - w);
    if (y < h - 1) stack.push(p + w);
  }
  // 边缘一圈半透明，减少白边
  for (let p = 0; p < w * h; p++) {
    if (data[p * 4 + 3] === 0) continue;
    const x = p % w, y = (p - x) / w;
    const nb = [p - 1, p + 1, p - w, p + w].filter((q) => q >= 0 && q < w * h && Math.abs((q % w) - x) <= 1);
    if (nb.some((q) => data[q * 4 + 3] === 0) && near(p * 4)) data[p * 4 + 3] = 90;
  }
  await sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim({ threshold: 1 }).png().toFile(output);
  const m = await sharp(output).metadata();
  console.log('ok', output, m.width, m.height);
})();
