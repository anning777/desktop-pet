import { describe, expect, it } from 'vitest';
import { addDays, daysBetween } from '../src/shared/dates';

describe('addDays', () => {
  it('跨月、跨年、闰年', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-02', 0)).toBe('2026-12-02');
  });
});

describe('daysBetween', () => {
  it('前后和同一天', () => {
    expect(daysBetween('2026-12-02', '2026-12-03')).toBe(1);
    expect(daysBetween('2026-12-03', '2026-12-02')).toBe(-1);
    expect(daysBetween('2025-01-01', '2025-04-10')).toBe(99);
    expect(daysBetween('2026-12-02', '2026-12-02')).toBe(0);
  });
});
