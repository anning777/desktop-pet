// 守卫测试：拦住"照着文档做却失败"——文档里提到的命令、脚本、链接和图片必须真实存在。
// 失败时按报错改文档（或补上缺的脚本 / 文件）。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const docs = [
  ...readdirSync(root).filter((f) => /^README.*\.md$/.test(f)),
  ...readdirSync(join(root, 'docs'))
    .filter((f) => f.endsWith('.md'))
    .map((f) => `docs/${f}`),
];
const scripts = Object.keys(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts as Record<string, string>);

describe('文档里提到的东西都存在', () => {
  for (const doc of docs) {
    const text = readFileSync(join(root, doc), 'utf8');

    it(`${doc}：npm run 命令都在 package.json 的 scripts 里`, () => {
      const missing = [...text.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]!).filter((s) => !scripts.includes(s));
      expect(missing, `${doc} 提到了 package.json 里没有的命令，改文档或补上 scripts`).toEqual([]);
    });

    it(`${doc}：node tools/… 脚本都存在`, () => {
      const missing = [...text.matchAll(/node (tools\/[\w.-]+\.js)/g)].map((m) => m[1]!).filter((p) => !existsSync(join(root, p)));
      expect(missing, `${doc} 提到了不存在的脚本`).toEqual([]);
    });

    it(`${doc}：相对链接和图片都指向存在的文件`, () => {
      const targets = [
        ...[...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!),
        ...[...text.matchAll(/src="([^"]+)"/g)].map((m) => m[1]!),
      ]
        .filter((t) => !/^(https?:|mailto:|#)/.test(t))
        .map((t) => t.split('#')[0]!);
      const missing = targets.filter((t) => !existsSync(join(root, dirname(doc), t)));
      expect(missing, `${doc} 里这些链接或图片指向的文件不存在`).toEqual([]);
    });
  }

  it('每份英文文档都有对应的中文版，反过来也一样', () => {
    const unpaired = docs.filter((d) => {
      const pair = d.endsWith('.zh-CN.md') ? d.replace('.zh-CN.md', '.md') : d.replace(/\.md$/, '.zh-CN.md');
      return !docs.includes(pair);
    });
    expect(unpaired, '中英文档要成对：xxx.md 配 xxx.zh-CN.md').toEqual([]);
  });
});
