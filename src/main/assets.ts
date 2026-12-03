// 读取姿势图、内容文件和录音的位置
import { app, nativeImage } from 'electron';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateContent } from '../shared/content-engine';
import type { ContentPack } from '../shared/content-types';
import { POSES, type Pose, type SpriteManifest, type SpriteMask } from '../shared/ipc';

const root = () => app.getAppPath();
export const spritesDir = () => join(root(), 'art', 'sprites');
export const contentFile = () => join(root(), 'content', 'content.json');
// 录音放在安装包里不压进 app.asar 的那部分（package.json 的 asarUnpack），声音按普通文件播放
export const voicesDir = () => (app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked', 'content', 'voices') : join(root(), 'content', 'voices'));
export const iconFile = () => join(root(), 'build', 'icon.png');

/** art/sprites/<装扮>/<姿势>.png 或 <姿势>-<帧号>.png */
export function loadManifest(): SpriteManifest {
  const manifest: SpriteManifest = {};
  const dir = spritesDir();
  if (!existsSync(dir)) return manifest;
  for (const outfit of readdirSync(dir, { withFileTypes: true })) {
    if (!outfit.isDirectory()) continue;
    const poses: Partial<Record<Pose, string[]>> = {};
    const files = readdirSync(join(dir, outfit.name)).filter((f) => f.endsWith('.png'));
    for (const pose of POSES) {
      const single = files.find((f) => f === `${pose}.png`);
      const frames = files
        .map((f) => ({ f, m: new RegExp(`^${pose}-(\\d+)\\.png$`).exec(f) }))
        .filter((x): x is { f: string; m: RegExpExecArray } => x.m !== null)
        .sort((a, b) => Number(a.m[1]) - Number(b.m[1]))
        .map((x) => x.f);
      const list = frames.length > 0 ? frames : single ? [single] : [];
      if (list.length > 0) poses[pose] = list.map((f) => pathToFileURL(join(dir, outfit.name, f)).href);
    }
    manifest[outfit.name] = poses;
  }
  return manifest;
}

export function loadContent(): ContentPack {
  const raw: unknown = JSON.parse(readFileSync(contentFile(), 'utf8'));
  const result = validateContent(raw);
  if (!result.ok) throw new Error(`内容文件有问题：\n${result.errors.join('\n')}`);
  return result.pack;
}

export function voiceUrl(file: string): string | null {
  const p = join(voicesDir(), file);
  return existsSync(p) ? pathToFileURL(p).href : null;
}

const MASK_ROWS = 128;

/** 每张姿势图缩成约 128 行的格子，格子里有任何一个像素不透明（alpha > 40）就算点得到 */
export function buildMasks(manifest: SpriteManifest): Record<string, SpriteMask> {
  const masks: Record<string, SpriteMask> = {};
  for (const poses of Object.values(manifest)) {
    for (const urls of Object.values(poses)) {
      for (const url of urls ?? []) {
        if (masks[url]) continue;
        const img = nativeImage.createFromPath(fileURLToPath(url));
        const { width, height } = img.getSize();
        if (width === 0 || height === 0) continue;
        const bmp = img.toBitmap(); // BGRA
        const cell = Math.max(1, Math.ceil(height / MASK_ROWS));
        const w = Math.ceil(width / cell);
        const h = Math.ceil(height / cell);
        let data = '';
        for (let cy = 0; cy < h; cy++) {
          for (let cx = 0; cx < w; cx++) {
            let hit = '0';
            for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell) && hit === '0'; y++) {
              for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x++) {
                if ((bmp[(y * width + x) * 4 + 3] ?? 0) > 40) {
                  hit = '1';
                  break;
                }
              }
            }
            data += hit;
          }
        }
        masks[url] = { w, h, data };
      }
    }
  }
  return masks;
}
