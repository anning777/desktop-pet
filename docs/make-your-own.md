# Make your own desktop pet

English | [中文](make-your-own.zh-CN.md)

The gift comes together in five steps: design the character → produce every pose → write the content → record your voice → build the installer. Each step has its own script and checks; changing the content never requires changing the code.

Before you start, make your own copy of the repo, work there, and run the [Quick start](../README.md#quick-start) once (at least `npm install`): every script below needs the installed dependencies. Your art, recordings and words are personal; keep them out of any public repo.

## 1. Design the character

1. Pick a few photos of yourself: front face, smiling, full body, clothes you often wear. They are only references for the image model on your machine; `art/refs/` is already in `.gitignore` if you want to keep them there.
2. Ask an image model for a few style samples from the same photos (a soft chibi, pixel art, a vinyl toy...) and pick one.
3. Using **that one final character image** as the reference, generate each pose:

   | File | Pose | File | Pose |
   | --- | --- | --- | --- |
   | `idle` | standing | `wave` | waving |
   | `blink` | blinking | `drink` | drinking |
   | `drag` | being picked up | `stretch` | stretching |
   | `fall` | falling | `note` | holding up a note |
   | `sit` | sitting | `flex` | flexing |
   | `sleep` | sleeping | `cheer` | cheering |
   | `happy` | happy | `surprised` | surprised |
   | `pout` | pouting | `love` | finger heart |
   | `walk`, `walk-b` | two side-view steps, each with the other leg in front | | |

   Every image: 1024×1024, plain white background, the same body proportions and the same foot position. Keep the whole character inside the central 800×960 area, i.e. between x = 112 and x = 912 and with the feet above y = 960: the processing step crops everything outside it.
4. For a seasonal outfit (say, winter clothes), generate the same poses again into another outfit folder.

Two things go wrong most often. If the reference image does not reach the model, it draws somebody else, so check every image by eye. Images from different batches also come out in slightly different tones: the next step evens out the walk frames automatically, and the checks flag any other pose that drifts too far.

## 2. Turn the images into sprites

Put the images in `art/raw/<outfit>/<pose>.png` (`default` for everyday clothes, `winter` for the winter outfit), then run:

```bash
node tools/process-sprites.js
```

The script:

- removes the white background;
- crops everything to a 400×480 canvas with the feet on the bottom edge;
- builds the walk cycle: it uses `walk-1` to `walk-4` if you drew them, alternates the two step images if you have those, and otherwise builds one from the standing pose;
- matches the walk frames' colors to the standing pose, so the face and clothes don't flicker while walking.

The results go to `art/sprites/<outfit>/`. A pose missing from an outfit falls back to the same pose from `default`.

If `npm run check` reports that another pose's face or trousers differ too much from the standing pose, match it to the standing pose (or regenerate it). For example, when the report names `default/blink.png`:

```bash
node tools/match-colors.js art/sprites/default/blink.png art/sprites/default/idle.png
```

Replace `default` and `blink` with the outfit and pose named in the report.

After switching to your own character, run `npm run check`. If the body proportions no longer match `BODY_HALF_W` and `BODY_TOP` in `src/shared/placement.ts`, the test prints the measured values to copy in. Finally, run `node tools/make-readme-images.js` to regenerate the README images from your character.

## 3. Write the content

All text lives in `content/content.json`; the schema is in `src/shared/content-types.ts`.

| Section | What goes in it |
| --- | --- |
| `petName`, `recipientName` | the pet's name and what it calls the recipient; use `{petName}` and `{recipientName}` inside lines |
| `letter` | the letter shown on first launch |
| `lines` | lines for 16 occasions: greetings by time of day, clicked, poked too much, picked up, dropped, waking up, idle chatter, water and stand-up reminders, bedtime, new note. Each line can set a pose and a recording |
| `notes` | notes that unlock on day N (the first launch is day 1) or on a fixed date |
| `dates` | yearly dates such as birthdays and anniversaries, lunar calendar supported |
| `milestones` | "day N together", e.g. day 100, 520, 1000, 1314 |
| `festivals` | on/off and special lines for 10 holidays |

Any entry in `dates`, `milestones` or `festivals` can also set `outfit` to the name of a folder in `art/sprites/` to dress the pet up for that day.

If something is wrong, `npm run check` and the app itself name the field and how to fix it.

## 4. Record your voice (optional)

Quit the running pet first (right-click it or use the tray menu): only one copy of the app runs at a time, so the recording booth would not open next to it.

```bash
npm run recorder   # recording booth: record line by line; file names are written back into content.json
npm run voices     # bring every recording to a normal loudness
```

The tests check that every referenced recording has been processed and is loud enough.

## 5. Build the installer

```bash
npm run dist
```

You get a one-click installer in `release/`. It starts the pet after installing and adds a desktop shortcut; starting with Windows can be switched on and off in the settings; uninstalling removes the autostart entry. Rename the app and the installer with `productName` and the `build` section of `package.json`.

Before you give it away, run through install, launch, autostart and uninstall once on a clean Windows machine.
