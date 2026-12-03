// 把 content/voices 里的录音统一调到正常说话的响度（录音台录下来的普遍偏小）：
// 去低频杂音和底噪 → 响度标准化到 -16 LUFS、峰值不超过 -1.5 dB → 剪掉开头结尾的空白。
// 处理过的文件记在 content/voices/normalized.json（文件大小 + 处理后的平均/峰值音量），已经处理过的不再处理。
// tests/voices.test.ts 会核对每条用到的录音都在这份记录里、而且够响。
// 用法：npm run voices
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ffmpeg = require('ffmpeg-static');

const DIR = path.resolve(__dirname, '../content/voices');
const MANIFEST = path.join(DIR, 'normalized.json');
const FILTER = [
  'highpass=f=80',
  'afftdn=nf=-45',
  'loudnorm=I=-16:TP=-1.5:LRA=11',
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15',
  'areverse',
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.3',
  'areverse',
].join(',');
/** 处理后平均音量至少要这么响（分贝），和 tests/voices.test.ts 一致 */
const MIN_MEAN_DB = -24;

/** 能解码、有声音才返回音量；解不出来或时长太短返回 null */
function volume(file) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  const mean = Number(/mean_volume: ([-\d.]+) dB/.exec(r.stderr)?.[1]);
  const max = Number(/max_volume: ([-\d.]+) dB/.exec(r.stderr)?.[1]);
  const t = /time=(\d+):(\d+):([\d.]+)/g;
  let seconds = 0;
  for (let m; (m = t.exec(r.stderr)); ) seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return r.status === 0 && Number.isFinite(mean) && Number.isFinite(max) && seconds >= 0.3 ? { mean, max } : null;
}

const saveManifest = (m) => {
  const tmp = `${MANIFEST}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(m, null, 2)}\n`);
  fs.renameSync(tmp, MANIFEST);
};

const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};
// 处理中的临时文件放在录音目录外的专用目录（同一个磁盘，改名不跨盘）；上次中途失败的残留只清这个目录
const WORK = path.resolve(__dirname, '../content/.voices-work');
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
const processed = (rec, size) => rec && rec.size === size && Number.isFinite(rec.mean) && rec.mean >= MIN_MEAN_DB;
let done = 0;
const failed = [];
for (const name of fs.readdirSync(DIR).filter((f) => f.endsWith('.webm')).sort()) {
  const file = path.join(DIR, name);
  const size = fs.statSync(file).size;
  if (processed(manifest[name], size)) continue;
  const tmp = path.join(WORK, name);
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-af', FILTER, '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', tmp], { encoding: 'utf8' });
  const vol = r.status === 0 && fs.existsSync(tmp) ? volume(tmp) : null;
  // 处理结果解不出来、太短或还是太小声：不替换，原录音留着，报出来让人重录
  if (!vol || vol.mean < MIN_MEAN_DB) {
    if (fs.existsSync(tmp)) fs.rmSync(tmp);
    failed.push(`${name}${vol ? `（处理后平均 ${vol.mean} dB 仍太小声）` : '（处理后的文件不能播放）'}`);
    continue;
  }
  fs.renameSync(tmp, file);
  manifest[name] = { size: fs.statSync(file).size, ...vol };
  saveManifest(manifest);
  done++;
  console.log(`ok ${name} 平均 ${vol.mean} dB，峰值 ${vol.max} dB`);
}
for (const name of Object.keys(manifest)) if (!fs.existsSync(path.join(DIR, name))) delete manifest[name];
saveManifest(manifest);
fs.rmSync(WORK, { recursive: true, force: true });
console.log(`处理了 ${done} 条，共记录 ${Object.keys(manifest).length} 条`);
if (failed.length) {
  console.error(`下面这些没处理成功，原录音没动，建议重录：\n${failed.join('\n')}`);
  process.exitCode = 1;
}
