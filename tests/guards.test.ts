// 守卫测试：拦住审查退回过的几类写法。报错信息写清该怎么改。
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const mainFiles = readdirSync(join(root, 'src/main'))
  .filter((f) => f.endsWith('.ts'))
  .map((f) => ({ name: f, text: read(`src/main/${f}`) }));
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe('守卫', () => {
  it('主进程写文件只能用 fsutil.ts 的 writeFileAtomic（拦：直接写文件，写到一半断电会留下半个文件）', () => {
    const bad = mainFiles.filter((f) => f.name !== 'fsutil.ts' && /\b(writeFileSync|writeFile|appendFileSync)\s*\(/.test(f.text));
    expect(bad.map((f) => f.name), '改用 src/main/fsutil.ts 里的 writeFileAtomic').toEqual([]);
  });

  it('开机自启只能在 autostart.ts 里改（拦：改普通设置时把对方在 Windows 里关掉的自启又打开）', () => {
    const bad = mainFiles.filter((f) => f.name !== 'autostart.ts' && f.text.includes('setLoginItemSettings'));
    expect(bad.map((f) => f.name), '调用 src/main/autostart.ts 的 setAutostart，只在对方明确打开或关闭这一项时调用').toEqual([]);
  });

  it('卸载程序删除的自启注册表项名字和程序里写的一致（拦：卸载后留下开机自启的残留）', () => {
    const name = /AUTOSTART_NAME = '([^']+)'/.exec(read('src/main/autostart.ts'))?.[1];
    expect(name).toBeTruthy();
    const nsh = read('build/installer.nsh');
    expect(count(nsh, `"${name}"`), 'build/installer.nsh 的 DeleteRegValue 要用和 AUTOSTART_NAME 一样的名字').toBe(2);
    const nsis = JSON.parse(read('package.json')).build.nsis;
    expect(nsis.include, 'package.json 的 build.nsis.include 要指向 build/installer.nsh').toBe('build/installer.nsh');
  });

  it('安装包不让人选安装目录（拦：卸载时把选中的已有目录整个删掉）', () => {
    const nsis = JSON.parse(read('package.json')).build.nsis;
    expect(nsis.oneClick, 'build.nsis.oneClick 保持 true，装到每个用户自己的程序目录').toBe(true);
    expect(nsis.allowToChangeInstallationDirectory, '不要打开 allowToChangeInstallationDirectory').not.toBe(true);
  });

  it('点击穿透只在 Pet.setPassthrough 里设置（拦：主进程和页面记的穿透状态不一致，透明处点不穿）', () => {
    const bad = mainFiles.filter((f) => f.text.includes('setIgnoreMouseEvents') && !(f.name === 'pet.ts' && count(f.text, 'setIgnoreMouseEvents(') === 1));
    expect(bad.map((f) => f.name), '改用 pet.ts 里的 setPassthrough，它会把实际状态告诉页面').toEqual([]);
  });

  it('点小人的按下、松开由读鼠标主键和页面消息两路合起来判断（拦：Windows 吞掉页面的"按下"后小人戳不动、拖不动）', () => {
    const pet = read('src/main/pet.ts');
    const preload = read('src/preload/pet.ts');
    expect(pet.includes('isPrimaryButtonDown()'), '主进程要自己读鼠标主键（checkButton）').toBe(true);
    expect(count(pet, 'stepPress('), '两路的按下、松开都交给 feedPress → stepPress（src/shared/press.ts）').toBe(1);
    expect([count(pet, 'this.pointerDown()'), count(pet, 'this.pointerUp()')], '小人只在 feedPress 里对按下、松开做反应，不要从别处直接调用').toEqual([1, 1]);
    expect(/pet:(down|up|bubble-click)['"`]/.test(preload), '页面的按下、松开走 pet:pointer，交给 feedPress 合并').toBe(false);
  });

  it('小人建好后马上开始行为循环（拦：不是第一次打开时，重启后小人一直站着不动）', () => {
    const pet = read('src/main/pet.ts');
    const ctor = pet.slice(pet.indexOf('  constructor('), pet.indexOf('  // ───────── 对外'));
    expect(ctor.includes('this.toIdle();'), 'Pet 的构造函数最后要调用 this.toIdle()').toBe(true);
  });

  it('小人身上的一次性动效只通过 bodyAnim 加（拦：走路上弹盖住点击弹跳、收尾时互相删掉）', () => {
    const page = read('src/renderer/pet/pet.ts');
    expect(/classList\.add\(\s*['"`]fx-/.test(page), '用 bodyAnim("fx-…")，它会先清掉正在放的其他动效').toBe(false);
    expect(page.includes("bodyAnim('fx-step')"), '走路上弹也要走 bodyAnim').toBe(true);
  });

  it('给小人页面发消息只走 Pet.send（拦：窗口关掉后还在发消息，主进程报错弹窗）', () => {
    const pet = read('src/main/pet.ts');
    expect(count(pet, 'this.win.webContents.send('), '用 this.send(频道, ...)，它会先看窗口还在不在').toBe(1);
    expect(read('src/main/main.ts').includes("pet.win.on('closed'"), '小人窗口关掉时整个程序要退出').toBe(true);
  });

  it('每个窗口都调用 lockNavigation（拦：页面被带到别的地址或弹出新窗口）', () => {
    for (const f of mainFiles) {
      const windows = count(f.text, 'new BrowserWindow(');
      expect(count(f.text, 'lockNavigation('), `${f.name} 每 new 一个 BrowserWindow 都要调用一次 lockNavigation(窗口)`).toBeGreaterThanOrEqual(windows);
    }
  });
});
