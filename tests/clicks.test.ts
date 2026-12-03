import { describe, expect, it } from 'vitest';
import { classifyClick, NO_CLICKS, type ClickKind, type ClickState } from '../src/shared/clicks';

/** 按给定的时间依次点，返回每一下算什么 */
function run(times: number[], start: ClickState = NO_CLICKS): ClickKind[] {
  let s = start;
  return times.map((t) => {
    const r = classifyClick(s, t);
    s = r.state;
    return r.kind;
  });
}

describe('点小人这一下算什么（拦：连戳时一下冒一个气泡、连戳打开纸条本）', () => {
  it('慢慢点：每下都是单击，都会回应一句', () => {
    expect(run([0, 1500, 3000])).toEqual(['single', 'single', 'single']);
    expect(run([0, 500, 1000])).toEqual(['single', 'single', 'single']);
  });

  it('快速点两下是双击', () => {
    expect(run([0, 200])).toEqual(['single', 'double']);
  });

  it('双击之后隔一会儿再点，是新的单击，不算连戳', () => {
    expect(run([0, 200, 650])).toEqual(['single', 'double', 'single']);
  });

  it('连着戳：第三下开始算连戳，只有开始那一下会说话，之后都只是抖', () => {
    const kinds = run([0, 150, 300, 450, 600, 750, 900, 1050, 1200, 1350]);
    expect(kinds.slice(0, 3)).toEqual(['single', 'double', 'pokeStart']);
    expect(kinds.slice(3).every((k) => k === 'poke')).toBe(true);
    expect(kinds.filter((k) => k === 'pokeStart')).toHaveLength(1);
  });

  it('连戳中稍微停顿一下（还没到停手结束）仍算连戳', () => {
    expect(run([0, 150, 300, 1000, 1700])).toEqual(['single', 'double', 'pokeStart', 'poke', 'poke']);
  });

  it('连戳结束（调用方停手计时到点后换回 NO_CLICKS）后，再点又是单击', () => {
    expect(run([5000], NO_CLICKS)).toEqual(['single']);
  });
});
