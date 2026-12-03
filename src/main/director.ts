// 什么时候说什么：问候、特殊日子、新纸条、提醒、催睡、闲聊、对点击拖拽的回应
import {
  dateKey,
  dueReminders,
  fillTemplate,
  pickLine,
  specialsOn,
  timeSlot,
  unlockedNotes,
  type SpecialHit,
} from '../shared/content-engine';
import type { ContentPack, Line, LineKey, Note } from '../shared/content-types';
import { CONFIRM_MS } from '../shared/clicks';
import { addDays, daysBetween } from '../shared/dates';
import type { BookNote, Effect, Pose, SpriteManifest } from '../shared/ipc';
import { voiceUrl } from './assets';
import type { Pet } from './pet';
import type { Store } from './store';

const TICK_MS = 30_000;
const GREETING: Record<ReturnType<typeof timeSlot>, LineKey> = {
  morning: 'greetMorning',
  noon: 'greetNoon',
  afternoon: 'greetAfternoon',
  evening: 'greetEvening',
  lateNight: 'greetLateNight',
};
const REMINDER_POSE: Record<'drinkWater' | 'standUp', Pose> = { drinkWater: 'drink', standUp: 'stretch' };
const POSE_EFFECT: Partial<Record<Pose, Effect>> = { love: 'hearts', surprised: 'bounce', cheer: 'bounce', happy: 'bounce', pout: 'shake' };

export class Director {
  private timer: NodeJS.Timeout | null = null;
  private activeSince = Date.now();
  private nextChatterAt = Date.now() + minutes(rand(20, 45));
  private pendingClick: NodeJS.Timeout | null = null;

  constructor(
    private readonly pet: Pet,
    private readonly store: Store,
    private readonly pack: ContentPack,
    private readonly manifest: SpriteManifest,
    private readonly openBook: (tab: 'letter' | 'notes') => void,
  ) {
    pet.on('click', () => {
      this.clearPendingClick();
      this.pendingClick = setTimeout(() => {
        this.speak('click', { replace: true });
      }, CONFIRM_MS);
    });
    pet.on('clickCancelled', () => this.clearPendingClick());
    pet.on('dblclick', () => {
      this.clearPendingClick();
      this.openBook('notes');
    });
    pet.on('pokeTooMuch', () => {
      this.clearPendingClick();
      this.speak('pokeTooMuch', { replace: true, keepPose: true });
    });
    pet.on('dragged', () => Math.random() < 0.5 && this.speak('dragged'));
    pet.on('dropped', (h) => h > 150 && Math.random() < 0.6 && this.speak('dropped'));
    pet.on('userBack', (awayMs) => {
      this.activeSince = Date.now();
      if (awayMs >= minutes(5)) this.speak('wakeUp');
    });
    pet.on('landedFirstTime', () => {
      this.speak('firstRun', { force: true });
      setTimeout(() => this.openBook('letter'), 3500);
    });
  }

  start(): void {
    this.applyOutfit(new Date());
    setTimeout(() => this.tick(), 4000);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** 纸条本要的数据 */
  notesForBook(now = new Date()): { notes: BookNote[]; lockedCount: number; nextInDays: number | null } {
    const first = this.store.state.firstRunKey ?? dateKey(now);
    const unlocked = unlockedNotes(this.pack, first, now);
    const seen = new Set(this.store.state.seenNoteIds);
    const notes: BookNote[] = unlocked.map((n) => ({
      id: n.id,
      title: n.title,
      text: n.text,
      unlockedOn: unlockDate(n, first),
      isNew: !seen.has(n.id),
      voiceUrl: (n.voice && voiceUrl(n.voice)) || undefined,
    }));
    const unlockedIds = new Set(unlocked.map((n) => n.id));
    const today = dateKey(now);
    const waits = this.pack.notes
      .filter((n) => !unlockedIds.has(n.id))
      .map((n) => daysBetween(today, unlockDate(n, first)));
    return {
      notes,
      lockedCount: waits.length,
      nextInDays: waits.length > 0 ? Math.min(...waits) : null,
    };
  }

  private tick(): void {
    const now = new Date();
    const s = this.store.state;
    if (!s.firstRunKey) return;
    this.resetDailyIfNeeded(now);
    this.applyOutfit(now);
    if (!this.pet.canTalk) return;

    // 每次最多做一件事，免得一下子说太多
    if (!s.daily.greeted) {
      s.daily.greeted = true;
      this.store.save();
      this.speak(GREETING[timeSlot(now)]);
      return;
    }

    const special = specialsOn(this.pack, now).find((h) => !s.daily.celebrated.includes(h.id));
    if (special) {
      s.daily.celebrated.push(special.id);
      this.store.save();
      this.celebrate(special);
      return;
    }

    if (!s.daily.noteHint && this.notesForBook(now).notes.some((n) => n.isNew)) {
      s.daily.noteHint = true;
      this.store.save();
      this.pet.react('note', 5000);
      this.speak('newNote');
      return;
    }

    const due = dueReminders(s.settings, s.reminderLastFired, this.activeSince, now)[0];
    if (due) {
      s.reminderLastFired[due] = now.getTime();
      this.store.save();
      this.pet.react(REMINDER_POSE[due], 4000);
      this.speak(due);
      return;
    }

    const night = dateKey(new Date(now.getTime() - 5 * 3600_000));
    if (timeSlot(now) === 'lateNight' && s.lastSleepNagNight !== night) {
      s.lastSleepNagNight = night;
      this.store.save();
      this.pet.react('sleep', 3000);
      this.speak('goToSleep');
      return;
    }

    if (now.getTime() >= this.nextChatterAt) {
      this.nextChatterAt = now.getTime() + minutes(rand(20, 45));
      this.speak('idleChatter');
    }
  }

  private celebrate(hit: SpecialHit): void {
    const line = hit.lines[Math.floor(Math.random() * hit.lines.length)];
    this.pet.react(line?.pose ?? 'cheer', 4500, 'confetti');
    if (line) this.pet.say(line.text, { voiceUrl: line.voice ? voiceUrl(line.voice) : null });
  }

  private speak(key: LineKey, opts: { force?: boolean; replace?: boolean; keepPose?: boolean } = {}): void {
    const vars = { petName: this.pack.petName, recipientName: this.pack.recipientName };
    const line = pickLine(this.pack, key, { recent: this.store.state.recentLines, rng: Math.random, vars });
    if (!line) return;
    const raw = this.pack.lines[key].find((l) => fillTemplate(l.text, vars) === line.text)?.text ?? line.text;
    const recent = this.store.state.recentLines.filter((t) => t !== raw);
    recent.push(raw);
    this.store.state.recentLines = recent.slice(-30);
    this.store.save();
    this.say(line, opts);
  }

  /** 台词带了动作就做这个动作；没带就保持调用方已经做的动作 */
  private say(line: Line, opts: { force?: boolean; replace?: boolean; keepPose?: boolean } = {}): void {
    if (line.pose && !opts.keepPose) this.pet.react(line.pose, 3500, POSE_EFFECT[line.pose]);
    this.pet.say(line.text, { voiceUrl: line.voice ? voiceUrl(line.voice) : null, force: opts.force, replace: opts.replace });
  }

  private applyOutfit(now: Date): void {
    const fromSpecial = specialsOn(this.pack, now).find((h) => h.outfit && this.manifest[h.outfit])?.outfit;
    const month = now.getMonth() + 1;
    const seasonal = (month === 12 || month <= 2) && this.manifest['winter'] ? 'winter' : 'default';
    this.pet.setOutfit(fromSpecial ?? seasonal);
  }

  private resetDailyIfNeeded(now: Date): void {
    const key = dateKey(now);
    const s = this.store.state;
    if (s.daily.key === key) return;
    s.daily = { key, greeted: false, celebrated: [], noteHint: false };
    this.store.save();
  }

  private clearPendingClick(): void {
    if (this.pendingClick) clearTimeout(this.pendingClick);
    this.pendingClick = null;
  }
}

function unlockDate(note: Note, firstRunKey: string): string {
  return note.unlock.type === 'date' ? note.unlock.date : addDays(firstRunKey, note.unlock.day - 1);
}

function minutes(n: number): number {
  return n * 60_000;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
