import { describe, expect, it } from 'vitest';
import { sanitizeSettingsPatch } from '../src/shared/settings';

describe('页面传来的设置改动只收合法的字段', () => {
  it('合法的都留下', () => {
    const patch = {
      size: 'large',
      voice: false,
      volume: 0.3,
      drinkWater: { enabled: true, intervalMin: 30 },
      standUp: { enabled: false, intervalMin: 120 },
      activeHours: { start: '08:30', end: '23:00' },
      hideOnFullscreen: false,
      gravity: false,
    };
    expect(sanitizeSettingsPatch(patch)).toEqual(patch);
  });

  it('不认识的字段和不合法的值都丢掉', () => {
    expect(
      sanitizeSettingsPatch({
        size: 'huge',
        volume: 3,
        drinkWater: { enabled: true, intervalMin: 0 },
        activeHours: { start: '25:00', end: '23:00' },
        autostart: true,
        __proto__: { polluted: true },
        extra: 1,
      }),
    ).toEqual({});
    expect(sanitizeSettingsPatch(null)).toEqual({});
    expect(sanitizeSettingsPatch('size')).toEqual({});
    expect(sanitizeSettingsPatch({ activeHours: { start: '09:00', end: '09:00' } })).toEqual({});
  });
});
