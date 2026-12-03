// 用 art/sprites/default 里的姿势图生成 README 用的两张图：
//   docs/images/hero.gif   小人做一串动作的动图
//   docs/images/poses.png  几个姿势排成一张
// 换了自己的形象后重新运行一次即可。
// 用法：node tools/make-readme-images.js
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sprites = path.join(root, 'art', 'sprites', 'default');
const out = path.join(root, 'docs', 'images');
const BG = '#fdf6ee';

/** [姿势, 停留毫秒] */
const HERO = [
  ['idle', 600], ['blink', 150], ['idle', 500], ['wave', 800], ['happy', 500],
  ['walk-1', 220], ['walk-2', 220], ['walk-1', 220], ['walk-2', 220],
  ['surprised', 450], ['love', 700], ['cheer', 600], ['sit', 500], ['sleep', 900],
];
const GRID = ['idle', 'wave', 'happy', 'walk-1', 'walk-2', 'sit', 'sleep', 'drink', 'note', 'love', 'cheer', 'pout'];

const sprite = (pose, w, h) => sharp(path.join(sprites, `${pose}.png`)).resize(w, h).toBuffer();

(async () => {
  fs.mkdirSync(out, { recursive: true });

  const frames = await Promise.all(
    HERO.map(async ([pose]) =>
      sharp({ create: { width: 320, height: 260, channels: 4, background: BG } })
        .composite([{ input: await sprite(pose, 200, 240), left: 60, top: 14 }])
        .png()
        .toBuffer(),
    ),
  );
  await sharp(frames, { join: { animated: true } })
    .gif({ delay: HERO.map(([, ms]) => ms), loop: 0 })
    .toFile(path.join(out, 'hero.gif'));
  console.log('ok docs/images/hero.gif');

  const cells = await Promise.all(
    GRID.map(async (pose, i) => ({ input: await sprite(pose, 150, 180), left: 20 + (i % 6) * 150, top: 10 + Math.floor(i / 6) * 190 })),
  );
  await sharp({ create: { width: 940, height: 390, channels: 4, background: BG } })
    .composite(cells)
    .png({ compressionLevel: 9 })
    .toFile(path.join(out, 'poses.png'));
  console.log('ok docs/images/poses.png');
})();
