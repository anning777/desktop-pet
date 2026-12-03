// 守卫测试：拦住"录音太小声，要把电脑音量开很大才听得清"。
// 每条用到的录音都要经过 npm run voices 处理（记录在 content/voices/normalized.json，文件大小对得上），而且平均音量够响。
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const VOICES = join(ROOT, 'content', 'voices');
/** 处理后平均音量至少这么响（分贝） */
const MIN_MEAN_DB = -24;

function referencedVoices(): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === 'voice' && typeof x === 'string') out.add(x);
        else walk(x);
      }
    }
  };
  walk(JSON.parse(readFileSync(join(ROOT, 'content', 'content.json'), 'utf8')));
  return [...out].sort();
}

describe('录音够响', () => {
  const manifestFile = join(VOICES, 'normalized.json');
  const manifest: Record<string, { size: number; mean: number; max: number }> = existsSync(manifestFile)
    ? JSON.parse(readFileSync(manifestFile, 'utf8'))
    : {};

  it('每条用到的录音都处理过、而且平均音量够响（拦：录音太小声）', () => {
    const problems: string[] = [];
    for (const name of referencedVoices()) {
      const file = join(VOICES, name);
      if (!existsSync(file)) {
        problems.push(`${name}：文件不存在`);
        continue;
      }
      const rec = manifest[name];
      if (!rec || rec.size !== statSync(file).size) problems.push(`${name}：还没处理过（新录或重录的），运行 npm run voices`);
      else if (!Number.isFinite(rec.mean) || rec.mean < MIN_MEAN_DB) problems.push(`${name}：平均音量 ${rec.mean} dB，太小声，重录或检查 npm run voices`);
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
