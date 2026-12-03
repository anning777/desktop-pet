// 守卫测试：拦住"小人点不动"和"一次点击算成两次（误开纸条本）"。
// 按下认页面和读按键两路（谁先到算谁），松开只认页面；不比较两边的时间。
import { describe, expect, it } from 'vitest';
import type { Hover } from '../src/shared/ipc';
import { NOT_PRESSING, stepPress, type PressAction, type PressEvent, type PressState } from '../src/shared/press';

/** 依次喂消息（按主进程处理的先后），返回所有动作 */
function run(events: PressEvent[]): PressAction[] {
  let s: PressState = NOT_PRESSING;
  const out: PressAction[] = [];
  for (const e of events) {
    const r = stepPress(s, e);
    s = r.state;
    out.push(...r.actions);
  }
  return out;
}
/** 页面收到的按下 */
const down = (at: Hover = 'body'): PressEvent => ({ kind: 'down', at, fromPage: true });
/** 读按键看到的按下 */
const pollDown = (at: Hover = 'body'): PressEvent => ({ kind: 'down', at, fromPage: false });
const up = (at: Hover = 'body'): PressEvent => ({ kind: 'up', at });
const end: PressEvent = { kind: 'end' };

describe('点小人：按下认两路、松开只认页面', () => {
  it('平时页面和读按键都看到按下：只算一次点击（谁先到都一样）', () => {
    expect(run([down(), pollDown(), up()])).toEqual(['press', 'release']);
    expect(run([pollDown(), down(), up()])).toEqual(['press', 'release']);
  });

  it('读按键早就看到了按下和松开、页面的按下松开才迟到：只算一次（拦：轻点被当成双击，误开纸条本）', () => {
    // 读按键看到按下（再看到的松开不算数）；页面的按下迟到时还按着，被当成同一次；页面的松开才结算
    expect(run([pollDown(), down(), up()])).toEqual(['press', 'release']);
  });

  it('Windows 吞掉了页面的按下：读按键补上按下，照样算点到（拦：点过以后小人再也戳不动）', () => {
    expect(run([pollDown(), up()])).toEqual(['press', 'release']);
  });

  it('按下被吞、又快到读按键整次漏掉（触摸板轻点）：只收到页面的松开，也算一次完整点击', () => {
    expect(run([up()])).toEqual(['press', 'release']);
  });

  it('双击：两次都算；页面积压后一起送到也一样（拦：主进程、页面卡顿时双击只算一次或算三次）', () => {
    // 读按键看到第一次按下；第二次按下时还按着没收到页面松开，被当成同一次忽略；页面的四条随后到
    expect(run([pollDown(), pollDown(), down(), up(), down(), up()])).toEqual(['press', 'release', 'press', 'release']);
    // 按下都被吞：读按键看到第一次，第二次太快没看到，页面的两次松开
    expect(run([pollDown(), up(), up()])).toEqual(['press', 'release', 'press', 'release']);
  });

  it('点气泡：翻到下一句，不算点小人', () => {
    expect(run([pollDown('bubble'), up('bubble')])).toEqual(['bubble']);
    expect(run([up('bubble')])).toEqual(['bubble']);
  });

  it('在气泡上按下、挪到身上才松开：什么都不做', () => {
    expect(run([pollDown('bubble'), up('body')])).toEqual([]);
  });

  it('在透明处按下、挪到身上才松开：不算点小人', () => {
    expect(run([pollDown(null), up('body')])).toEqual([]);
  });

  it('按在小人身上、拖到别处松开：照样算松开（拖动结束）', () => {
    expect(run([pollDown(), up(null)])).toEqual(['press', 'release']);
  });

  it('页面的松开一直没来、按键早已松开：收尾一次；那条松开后来迟到了也不再算一次点击', () => {
    expect(run([down(), end, up(), down(), up()])).toEqual(['press', 'release', 'press', 'release']);
  });

  it('按下被吞、按着移出小人在外面松手（页面收不到松开）：收尾后，下一次点击照常（拦：下一次点击被吞掉）', () => {
    // 气泡上按下（被吞）→ 外面松手，主进程收尾 → 回来点身体（按下又被吞，读按键补上）
    expect(run([pollDown('bubble'), end, pollDown(), up()])).toEqual(['press', 'release']);
    // 身体上按下（被吞）→ 外面松手 → 回来再点（页面收到了按下）
    expect(run([pollDown(), end, down(), up()])).toEqual(['press', 'release', 'press', 'release']);
  });

  it('收尾之后开始了新的按下：等迟到松开的标记作废，新的点击照常结算', () => {
    expect(run([pollDown(), end, pollDown(), up(), up()])).toEqual(['press', 'release', 'press', 'release', 'press', 'release']);
  });
});
