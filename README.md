<p align="center">
  <img src="build/icon.png" width="120" alt="desktop-pet icon">
</p>

<div align="center">
  <h1>desktop-pet</h1>
  <p><b>Turn yourself into a little desktop character and give it to someone you care about.</b></p>
  <p>English | <a href="README.zh-CN.md">中文</a></p>
  <a href="https://github.com/anning777/desktop-pet/actions/workflows/check.yml"><img src="https://github.com/anning777/desktop-pet/actions/workflows/check.yml/badge.svg" alt="check"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-blue?style=flat-square" alt="Platform">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License"></a>
</div>

<p align="center">
  <img src="docs/images/hero.gif" alt="The placeholder pet blinks, waves, walks, shows a heart, cheers, sits down and falls asleep">
</p>

A Windows desktop pet you build as a gift. The character is a chibi version of you; it lives above the recipient's taskbar, walks around, answers when clicked, struggles when picked up, and unlocks the notes you wrote in advance, day by day. On birthdays, anniversaries and holidays it says something special and throws confetti. It runs fully offline and collects no data.

This repo contains the complete app, the art pipeline and step-by-step instructions. The character in the repo is a generated placeholder and all text is sample content: swap in your own art, words and voice recordings, and you have a one-of-a-kind gift.

## Features

- **A first meeting**: on first launch the pet drops from the top of the screen, lands, waves and opens a letter from you, then asks whether it should start with Windows.
- **Lives on the taskbar**: walks, idles, sits, stretches, talks to itself now and then, and turns toward the mouse.
- **Reacts to people**: a click gets a bounce and a line (optionally in your recorded voice); a rapid string of pokes gets a pout.
- **Real physics**: pick it up and it struggles; let go and it flies off with your throw, falls, squashes and bounces back. Turn gravity off and it stays wherever you put it, even against the screen edges.
- **Notes that unlock over time**: double-click to open the notebook. Each note unlocks on the day you choose (day N, where the first launch is day 1, or a fixed date), and the pet holds up a note when an unlocked one is still unread.
- **Knows the time and the date**: greetings for morning, noon, afternoon, evening and late night; a nudge to go to bed; birthdays, anniversaries (lunar calendar supported), "day N together" milestones and 10 holidays, each optionally with its own outfit; an optional winter outfit for December to February.
- **Gentle reminders**: drink water and stand up, at set intervals, only during active hours and only while the computer is in use.
- **Stays out of the way**: hides during full-screen video, games and presentations; "quiet for an hour" from the tray; falls asleep when nobody is at the computer and wakes up to say hi.
- **Multi-monitor aware**: stands on the taskbar of whichever screen it is on, and walks or flies across side-by-side screens.

## Quick start

You need Windows 10 or 11 and [Node.js](https://nodejs.org) 24 LTS.

```bash
git clone https://github.com/anning777/desktop-pet.git
cd desktop-pet
npm install
npm start          # run the pet (Electron is downloaded on first run)
npm run check      # type check + all tests
npm run dist       # build a one-click installer into release/
```

`npm start` runs a development copy. Starting with Windows only takes effect in the installed build from `npm run dist`.

The app's menus and the sample content are in Chinese. Everything the pet says lives in `content/content.json`, so your own version can be in any language; the menu labels are in `src/main/main.ts` and `src/renderer/book/book.html`.

## Make it yours

Five steps, each with its own script and checks, and no code changes needed:

1. **Design the character**: generate a chibi style from a few of your photos with an image model, then one image per pose on a white background.
2. **Process the art**: `node tools/process-sprites.js` removes the background, aligns the feet, builds the walk cycle and matches the walk frames to the standing pose.
3. **Write the content**: the letter, daily notes, lines for 16 occasions, birthdays, anniversaries and holidays, all in `content/content.json`.
4. **Record your voice** (optional): quit the running pet, then `npm run recorder` opens a recording booth; `npm run voices` evens out the volume.
5. **Build the installer**: `npm run dist`.

The full guide, including the pose list and the image requirements, is in **[docs/make-your-own.md](docs/make-your-own.md)**. Do this in your own copy and keep it private: your photos, voice and letters belong in your gift, not in a public repo.

<p align="center">
  <img src="docs/images/poses.png" alt="Twelve of the placeholder pet's poses">
</p>

## How it works

```
src/main/       main process: pet window, notebook window, tray, behavior state machine and physics,
                reminders and special-day scheduling, saved state, full-screen detection
src/renderer/   pages: the pet (sprites, effects, speech bubble, click-through on transparent pixels),
                the notebook (letter, notes, settings) and the recording booth
src/shared/     pure logic: content engine (validation, note unlocking, special days incl. lunar dates,
                line picking, reminder timing), click classification, screen placement
tools/          art processing, walk frames, color matching, voice normalization, placeholder art
tests/          unit tests and guard tests
content/        letter, notes, lines and dates; recordings go in content/voices/
art/sprites/    transparent pose images used by the app
```

Built with Electron and TypeScript, bundled by esbuild, tested with Vitest and packaged by electron-builder. Lunar dates come from `lunar-typescript`; full-screen detection calls the Windows API through `koffi`. The design notes are in [docs/design.md](docs/design.md).

## Tests

A gift is hard to fix once it is on someone else's computer, so every bug that was found became an automatic check. `npm run check` covers:

- **Content**: every field of `content.json` is validated, with errors that name the field and the fix; note unlocking, lunar dates and holidays are tested.
- **Art**: the two walk frames must swap legs; face and clothing colors must match the standing pose; body proportions must match the placement constants.
- **Voice**: every referenced recording must be normalized and loud enough.
- **Behavior**: a burst of pokes reacts once; double-click and pokes are told apart; speech bubbles fit at the screen edges; the pet cannot be thrown off uneven monitors.
- **Code guards**: files are written atomically; autostart is changed in one place only; every window blocks navigation; the uninstaller removes the same autostart entry the app creates.
- **Docs**: every `npm run` command and `tools/` script mentioned in the docs exists, and every relative link and image points to an existing file.

Run `git config core.hooksPath .githooks` to run the checks before every commit. CI runs them on every push to `main` and on every pull request.

## FAQ

**Does it work on macOS or Linux?** Not yet. Full-screen detection and the mouse-button reading use the Windows API.

**Does it send anything over the network?** No. Content, recordings and saved state all stay on the computer; saved state lives in `%APPDATA%\<app name>\state.json`.

**How do I rename the app or the installer?** Change `productName` and the `build` section in `package.json`, and `petName` in `content/content.json`.

## Contributing

Bug reports and ideas are welcome in [issues](https://github.com/anning777/desktop-pet/issues), and so are pull requests. Please run `npm run check` before opening one.

## License

[MIT](LICENSE)
