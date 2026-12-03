// 页面传来的设置改动只收认识的字段、合法的值，其他一律丢掉
import type { Settings } from './ipc';

const SIZES: readonly Settings['size'][] = ['small', 'medium', 'large'];
const isClock = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isReminder = (v: unknown): v is Settings['drinkWater'] =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as Settings['drinkWater']).enabled === 'boolean' &&
  Number.isInteger((v as Settings['drinkWater']).intervalMin) &&
  (v as Settings['drinkWater']).intervalMin >= 1 &&
  (v as Settings['drinkWater']).intervalMin <= 24 * 60;

export function sanitizeSettingsPatch(raw: unknown): Partial<Settings> {
  if (typeof raw !== 'object' || raw === null) return {};
  const p = raw as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (SIZES.includes(p['size'] as Settings['size'])) out.size = p['size'] as Settings['size'];
  if (typeof p['voice'] === 'boolean') out.voice = p['voice'];
  if (typeof p['volume'] === 'number' && p['volume'] >= 0 && p['volume'] <= 1) out.volume = p['volume'];
  if (isReminder(p['drinkWater'])) out.drinkWater = { enabled: p['drinkWater'].enabled, intervalMin: p['drinkWater'].intervalMin };
  if (isReminder(p['standUp'])) out.standUp = { enabled: p['standUp'].enabled, intervalMin: p['standUp'].intervalMin };
  const hours = p['activeHours'] as { start?: unknown; end?: unknown } | undefined;
  if (hours && isClock(hours.start) && isClock(hours.end) && hours.start !== hours.end) out.activeHours = { start: hours.start, end: hours.end };
  if (typeof p['hideOnFullscreen'] === 'boolean') out.hideOnFullscreen = p['hideOnFullscreen'];
  if (typeof p['gravity'] === 'boolean') out.gravity = p['gravity'];
  return out;
}
