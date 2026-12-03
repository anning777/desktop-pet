// 生成占位用的小人姿势图和图标：一个简单的圆头小人，让仓库下载下来就能跑。
// 做自己的形象时，把画好的图放进 art/raw/<装扮>/<姿势>.png，再跑 node tools/process-sprites.js 覆盖这些占位图。
// 输出：art/sprites/default/<姿势>.png（400×480 透明底，脚底贴着画布底边）、build/icon.png（256×256）。
// 用法：node tools/make-placeholder-art.js
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const W = 400;
const H = 480;
const C = { skin: '#f6c9a8', hair: '#2a2420', shirt: '#4a7fc1', pants: '#e9e1c8', shoe: '#fbfbfb', line: '#3a2e28', blush: '#f29c9c', red: '#e8505b' };

// 肩膀位置；手臂角度：0 朝下，正数往外抬，180 举过头顶；举过头顶的手臂画长一些，手才能露出头外
const SHOULDER = { l: [148, 262], r: [252, 262] };

function arm(side, deg) {
  const [x, y] = SHOULDER[side];
  const sign = side === 'l' ? 1 : -1;
  const len = deg >= 120 ? 170 : 78;
  return `<g transform="rotate(${sign * deg} ${x} ${y})">
    <rect x="${x - 14}" y="${y - 6}" width="28" height="${len}" rx="14" fill="${C.shirt}"/>
    <circle cx="${x}" cy="${y + len + 2}" r="17" fill="${C.skin}"/></g>`;
}

function leg(x, deg) {
  return `<g transform="rotate(${deg} ${x} 392)">
    <rect x="${x - 17}" y="384" width="34" height="74" rx="12" fill="${C.pants}"/>
    <ellipse cx="${x}" cy="462" rx="26" ry="14" fill="${C.shoe}" stroke="#d9d9d9" stroke-width="2"/></g>`;
}

function eyes(kind) {
  if (kind === 'closed')
    return `<path d="M140 200 q16 10 32 0 M228 200 q16 10 32 0" stroke="${C.line}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  if (kind === 'happy')
    return `<path d="M140 206 q16 -16 32 0 M228 206 q16 -16 32 0" stroke="${C.line}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  return `<ellipse cx="156" cy="200" rx="11" ry="14" fill="${C.line}"/><ellipse cx="244" cy="200" rx="11" ry="14" fill="${C.line}"/>
    <circle cx="160" cy="195" r="4" fill="#fff"/><circle cx="248" cy="195" r="4" fill="#fff"/>`;
}

function mouth(kind) {
  if (kind === 'o') return `<ellipse cx="200" cy="246" rx="12" ry="15" fill="${C.line}"/>`;
  if (kind === 'pout') return `<path d="M184 252 q16 -14 32 0" stroke="${C.line}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  if (kind === 'big') return `<path d="M176 236 q24 34 48 0 z" fill="${C.line}"/>`;
  if (kind === 'flat') return `<path d="M188 246 h24" stroke="${C.line}" stroke-width="5" stroke-linecap="round"/>`;
  return `<path d="M180 240 q20 18 40 0" stroke="${C.line}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
}

const heart = (x, y, s) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 8 C0 -4 -18 -4 -18 8 C-18 18 0 26 0 32 C0 26 18 18 18 8 C18 -4 0 -4 0 8 z" fill="${C.red}"/>`;

/** 画一个姿势。legs: [左腿x, 左腿角度, 右腿x, 右腿角度]；dy 整体下移（坐下时） */
function figure({ armL = 12, armR = 12, eye = 'open', mo = 'smile', legs = [178, 0, 222, 0], dy = 0, extra = '', front = '' }) {
  const legSvg = legs ? leg(legs[0], legs[1]) + leg(legs[2], legs[3]) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${legSvg}
  <g transform="translate(0 ${dy})">
    ${extra}
    ${arm('l', armL)}${arm('r', armR)}
    <rect x="140" y="232" width="120" height="164" rx="40" fill="${C.shirt}"/>
    <g transform="translate(200 142) scale(0.85) translate(-200 -190)">
    <circle cx="200" cy="190" r="118" fill="${C.skin}"/>
    <path d="M82 182 C78 96 136 58 200 58 C268 58 324 98 318 182 C296 140 262 118 226 124 C206 102 160 104 140 132 C116 140 96 156 82 182 z" fill="${C.hair}"/>
    ${eyes(eye)}
    <ellipse cx="128" cy="232" rx="17" ry="10" fill="${C.blush}" opacity="0.7"/>
    <ellipse cx="272" cy="232" rx="17" ry="10" fill="${C.blush}" opacity="0.7"/>
    ${mouth(mo)}
    </g>
    ${front}
  </g></svg>`;
}

const SIT_LEGS = null; // 坐下：腿往前伸，画在身体前面
const sitFront = `<rect x="150" y="370" width="44" height="56" rx="16" fill="${C.pants}"/><rect x="206" y="370" width="44" height="56" rx="16" fill="${C.pants}"/>
  <ellipse cx="172" cy="426" rx="26" ry="14" fill="${C.shoe}" stroke="#d9d9d9" stroke-width="2"/><ellipse cx="228" cy="426" rx="26" ry="14" fill="${C.shoe}" stroke="#d9d9d9" stroke-width="2"/>`;

const POSES = {
  idle: {},
  blink: { eye: 'closed' },
  'walk-1': { legs: [184, 40, 216, -40], armL: -18, armR: 24 },
  'walk-2': { legs: [184, -40, 216, 40], armL: 24, armR: -18 },
  drag: { armL: 145, armR: 145, eye: 'closed', mo: 'o' },
  fall: { armL: 112, armR: 112, mo: 'o', legs: [168, 20, 232, -20] },
  sit: { legs: SIT_LEGS, dy: 44, front: sitFront, armL: 20, armR: 20 },
  sleep: { legs: SIT_LEGS, dy: 44, front: sitFront, eye: 'closed', mo: 'flat', armL: 8, armR: 8 },
  happy: { eye: 'happy', mo: 'big', armL: 40, armR: 40 },
  pout: { mo: 'pout', armL: 6, armR: 6 },
  wave: { armR: 140, eye: 'happy' },
  drink: { armR: 100, front: `<rect x="314" y="192" width="40" height="52" rx="8" fill="#ffffff" stroke="#9fb8d8" stroke-width="4"/>` },
  stretch: { armL: 150, armR: 150, eye: 'closed', mo: 'o' },
  note: { armL: 100, armR: 100, front: `<rect x="132" y="262" width="136" height="90" rx="6" fill="#ffffff" stroke="#c9c9c9" stroke-width="4"/><path d="M152 288 h96 M152 308 h96 M152 328 h60" stroke="#9aa5b5" stroke-width="5"/>` },
  flex: { armL: 95, armR: 95, mo: 'big' },
  cheer: { armL: 140, armR: 140, eye: 'happy', mo: 'big' },
  surprised: { mo: 'o' },
  love: { armL: 130, armR: 130, eye: 'happy', front: heart(318, 40, 1.6) },
};

(async () => {
  const root = path.resolve(__dirname, '..');
  const out = path.join(root, 'art', 'sprites', 'default');
  fs.mkdirSync(out, { recursive: true });
  for (const [name, opts] of Object.entries(POSES)) {
    await sharp(Buffer.from(figure(opts))).png().toFile(path.join(out, `${name}.png`));
    console.log('ok', `art/sprites/default/${name}.png`);
  }
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <circle cx="128" cy="128" r="124" fill="#fde6d2"/>
    <svg x="8" y="10" width="240" height="288" viewBox="0 0 400 480">${figure({ eye: 'happy', mo: 'big' }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></svg>`;
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  await sharp(Buffer.from(icon)).png().toFile(path.join(root, 'build', 'icon.png'));
  console.log('ok build/icon.png');
})();
