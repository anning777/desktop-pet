# Design notes

English | [中文](design.zh-CN.md)

A Windows desktop pet given as a gift; the character is a chibi version of the giver. It runs offline and collects no data.

## What the recipient sees

- **First launch**: the pet drops from the top of the screen, lands, waves and opens the giver's letter; after the letter it asks whether it should start with Windows.
- **Day to day**: it stands above the taskbar, walks around, idles, sits, stretches and talks to itself now and then, turning toward the mouse.
- **One click**: a happy bounce and a line (optionally in the giver's recorded voice).
- **Many clicks in a short time**: a pout and something like "stop poking me!".
- **Picked up**: it struggles; let go and it flies off with the throw, falls back under gravity, squashes on landing and bounces back.
- **Gravity** (a switch in the settings and the right-click menu, on by default): when off, the pet stays wherever it is put, stops walking around and never sits in mid-air; switching it back on drops a floating pet to the ground. Its position is kept across restarts.
- **Against the screen edges**: the body can touch the left, right and top edges; at the top edge the speech bubble moves below the feet, at the side edges it moves back onto the screen.
- **Double-click**: opens the notebook with the unlocked notes and the letter.
- **Notes unlock over time**: each note unlocks on its configured day; when an unlocked note is still unread, the pet holds it up on its first appearance of the day: "there's a new note today".
- **Greetings by time of day**: morning, noon, afternoon, evening or late night on the first appearance of the day; late at night it suggests going to bed, at most once a night.
- **Reminders**: drink water and stand up, at set intervals, only during active hours (9:00–22:30 by default) and only while the computer is in use; each can be switched off or retimed in the settings.
- **Five minutes away from the computer**: the pet falls asleep (with Zs) and wakes up to say hi when you come back.
- **Special days**: the recipient's birthday, the giver's birthday, the anniversary (lunar calendar supported), day N together, and New Year's Day, Valentine's Day, 520, Chinese New Year's Eve, Chinese New Year, the Lantern Festival, Qixi, Mid-Autumn, Christmas Eve and Christmas: special lines and confetti, plus a change of outfit when the day sets `outfit` and that outfit's images exist.
- **Not in the way**: hides while something is full screen (video, games, presentations) and comes back afterwards; with two monitors only the pet's own screen counts. "Quiet for an hour" in the tray and right-click menu: no talking, no walking, no sound, just sleeping in place.
- **Right-click and tray menus**: notebook, the letter, quiet for an hour, back to the bottom of the screen, size (small / medium / large), voice, gravity, settings, quit.
- **Multiple monitors**: the pet stands above the taskbar of whichever screen it is on; dragged to another screen, it lands on that screen's floor (or stays put with gravity off). With side-by-side screens it can walk across when both floors are level and can be thrown across; "back to the bottom of the screen" uses the screen under the mouse; the speech bubble stays whole on the pet's screen instead of being cut by the bezel.

## Components

- **Main process** (`src/main`): pet window, notebook window, tray, behavior state machine and physics, reminder and special-day scheduling, saved state, full-screen detection and mouse-button reading (Windows API).
- **Pet page** (`src/renderer/pet`): draws the sprites, procedural effects (breathing, bounce, squash, shake, Zs, confetti), the speech bubble, decides click-through on transparent pixels and forwards mouse events to the main process.
- **Notebook page** (`src/renderer/book`): letter, notes list, settings.
- **Content engine** (`src/shared/content-engine.ts`, pure functions): validates the content file, works out unlocked notes, decides whether today is a special day, picks lines, decides when to remind. See `src/shared/content-types.ts` and the signatures in `content-engine.ts`.
- **Content** (`content/content.json`): letter, notes, lines, dates; recordings live in `content/voices/`.
- **Art** (`art/sprites/<outfit>/<pose>.png`): transparent PNGs. A pose missing from an outfit falls back to the same pose in `default`.

## Poses

`idle`, `blink`, `walk-1`…`walk-4` (facing right, mirrored for left), `drag-1`, `drag-2`, `fall`, `sit`, `sleep`, `happy`, `pout`, `wave`, `drink`, `stretch`, `note`, `flex`, `cheer`, `surprised`, `love`. A pose with a single image is just `<pose>.png`.

## Saved state (`%APPDATA%\<app name>\state.json`)

The first-launch date, whether the autostart question was asked, notes already read, when each reminder last fired, today's greeted / bedtime / celebrated flags, recently spoken lines (to avoid repeats), settings (size, voice, volume, reminder switches and intervals, active hours, gravity, hide on full screen) and the last window position. Starting with Windows is kept by Windows itself, not in this file.

## Quality bar

- `npm run check` (type check + unit tests) passes.
- The installer installs, launches, starts with Windows and uninstalls cleanly on a clean Windows 10/11.
- Correct placement at 100% / 125% / 150% scaling and on two monitors; clicks pass through transparent pixels; the pet hides during full-screen video.
- At idle: under 2% CPU on average and under 250 MB of memory.
