import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Store } from '../src/main/store';

function dir(): string {
  return mkdtempSync(join(tmpdir(), 'pet-store-'));
}

describe('状态文件：读不出来时不丢数据', () => {
  it('没有文件就从头开始', () => {
    const d = dir();
    const s = new Store(join(d, 'state.json'));
    expect(s.loadedFrom).toBe('new');
    expect(s.state.firstRunKey).toBeUndefined();
  });

  it('保存后主文件和备份都有，内容一样', () => {
    const d = dir();
    const f = join(d, 'state.json');
    const s = new Store(f);
    s.state.firstRunKey = '2026-12-24';
    expect(s.flush()).toBe(true);
    expect(JSON.parse(readFileSync(f, 'utf8')).firstRunKey).toBe('2026-12-24');
    expect(readFileSync(`${f}.bak`, 'utf8')).toBe(readFileSync(f, 'utf8'));
    expect(new Store(f).loadedFrom).toBe('main');
  });

  it('主文件坏了用备份，坏的那份改名留着', () => {
    const d = dir();
    const f = join(d, 'state.json');
    const s = new Store(f);
    s.state.firstRunKey = '2026-12-24';
    s.state.seenNoteIds = ['d01'];
    s.flush();
    writeFileSync(f, '{"firstRunKey": "2026-1');
    const again = new Store(f);
    expect(again.loadedFrom).toBe('backup');
    expect(again.state.firstRunKey).toBe('2026-12-24');
    expect(again.state.seenNoteIds).toEqual(['d01']);
    expect(readdirSync(d).some((n) => n.startsWith('state.json.unreadable-'))).toBe(true);
  });

  it('两份都坏了：从头开始，但读不出来的那份不会被接下来的保存覆盖', () => {
    const d = dir();
    const f = join(d, 'state.json');
    writeFileSync(f, 'not json');
    writeFileSync(`${f}.bak`, '[1,2');
    const s = new Store(f);
    expect(s.loadedFrom).toBe('new');
    s.flush();
    const kept = readdirSync(d).find((n) => n.startsWith('state.json.unreadable-'));
    expect(kept).toBeDefined();
    expect(readFileSync(join(d, kept!), 'utf8')).toBe('not json');
  });

  it('主文件在但一直读不了（这里用同名文件夹模拟）、没有备份：等不到才从头开始，且先把原文件改名留存', async () => {
    const d = dir();
    const f = join(d, 'state.json');
    mkdirSync(f);
    writeFileSync(join(f, 'inside.txt'), '原来的东西');
    const s = new Store(f);
    expect(s.loadedFrom).toBe('new');
    await s.waitForMain(60, 10);
    expect(s.flush()).toBe(true);
    const kept = readdirSync(d).find((n) => n.startsWith('state.json.unreadable-'));
    expect(kept).toBeDefined();
    expect(readFileSync(join(d, kept!, 'inside.txt'), 'utf8')).toBe('原来的东西');
  });

  it('主文件启动时暂时读不了、过一会儿能读了：用主文件，不当成第一次打开', async () => {
    const d = dir();
    const f = join(d, 'state.json');
    mkdirSync(f);
    const s = new Store(f);
    expect(s.loadedFrom).toBe('new');
    setTimeout(() => {
      rmSync(f, { recursive: true });
      writeFileSync(f, JSON.stringify({ firstRunKey: '2026-12-24', seenNoteIds: ['d01'] }));
    }, 30);
    await s.waitForMain(2000, 10);
    expect(s.loadedFrom).toBe('main');
    expect(s.state.firstRunKey).toBe('2026-12-24');
    expect(s.state.seenNoteIds).toEqual(['d01']);
  });

  it('等主文件期间不保存，免得覆盖它', () => {
    const d = dir();
    const f = join(d, 'state.json');
    const first = new Store(f);
    first.state.firstRunKey = '2026-12-24';
    first.flush();
    rmSync(f);
    mkdirSync(f);
    const s = new Store(f);
    expect(s.loadedFrom).toBe('backup');
    expect(s.flush()).toBe(false);
  });

  it('主文件一直读不了但备份能用：等完用备份', async () => {
    const d = dir();
    const f = join(d, 'state.json');
    const s = new Store(f);
    s.state.firstRunKey = '2026-12-24';
    s.flush();
    rmSync(f);
    mkdirSync(f);
    const again = new Store(f);
    await again.waitForMain(40, 10);
    expect(again.loadedFrom).toBe('backup');
    expect(again.state.firstRunKey).toBe('2026-12-24');
  });

  it('写不进去（目录不存在）时不抛错，返回 false', () => {
    const d = dir();
    const s = new Store(join(d, 'missing-dir', 'state.json'));
    expect(s.flush()).toBe(false);
    expect(existsSync(join(d, 'missing-dir'))).toBe(false);
  });

  it('旧版本存下的设置字段会和默认值合并', () => {
    const d = dir();
    const f = join(d, 'state.json');
    writeFileSync(f, JSON.stringify({ firstRunKey: '2026-12-24', settings: { size: 'large' } }));
    const s = new Store(f);
    expect(s.state.settings.size).toBe('large');
    expect(s.state.settings.drinkWater.intervalMin).toBe(60);
  });
});
