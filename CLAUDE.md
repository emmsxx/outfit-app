# Outfit app

A personal outfit app: a simple web app in plain HTML, CSS and JavaScript (no frameworks,
no build step) that will be added to the owner's phone home screen. Photos are stored on the phone.

## Milestones (build in this order, one at a time, and stop after each)

1. **Closet**: add a photo; tag it as top/bottom/shoes, colour, casual/dressy; plus a backup button. (built)
2. **Mix and match**: swipe to combine pieces, save looks. (built)
3. **Put it online for free**, with a home screen icon and offline use. (built)
4. **AI tagging**, running on the laptop first. (**paused** on 2026-12-25: built, but switched off, not
   deployed, and not yet tried with a real key. Don't continue it until asked.)
5. **AI outfit ideas.**

## Rules

- Style: a glossy chocolate flip phone with rose-bronze trim, an aqua screen, teal and pale pink buttons, and glowing pink
  dot-matrix headings. **No hot pink or purple.** All drawn in code: original art, no brand names, logos or characters.
  - Colours are variables at the top of `style.css`; use nothing else. White text on teal, chocolate text on pale pink and aqua.
  - Two fonts, stored in `fonts/` (open licence): Anton (`--masthead`) for the name and numbers, Jost (`--sans`) for the rest.
    Dot-matrix text is drawn by `drawDots()` in `mix.js`.
  - Phone first. On a laptop, keep the phone shape centred (`--phone` wide). Fast, and works offline.
  - Text must be easy to read (contrast 4.5:1 or better). Respect the reduced motion setting. Never decorate on top of clothes.
  - `theme-color` follows the case (`CASE_TOPS`); the colours in `manifest.webmanifest` are chocolate.
  - Pages that look like the phone share `.phone-page`, `.display`, `.bezel`, `.hinge` and `.controls`. The dialogs have no mockup: they only borrow the palette.

## Redesign plan (branch `y2k-redesign`)

**Build ONE stage, explain how to test it, then stop. When the owner says "next": commit, push and start the next one.**
Skip anything already done. Keep all clothes and looks. Put new data in backups, keep old backups working, and test that.

Done earlier: Mix & match (outfit in an arched window, arrows on teal shutters, Shuffle, Undo, Save, locks), the Closet (a plaster
wall of lit arches; only the wall scrolls), the speed dial and All looks, "Wore this", and the closed phone that flips open
(once a day, no Skip button: the owner removed it).

- **A, new bars and Settings** (done): a top bar on every page: Messages envelope with a pink unread count, EMMA'S CLOSET, and
  Settings on the right. A bottom bar of three glossy phone keys with icons: Closet, Mix & match, Saved looks; the current page is lit
  teal. One Settings page (grouped cards on aqua: My phone, Messages, My clothes), not in the Closet. It shows only settings that
  already work; add the others as they are built. The whole phone fits on screen, clear of the notch and home bar.
- **B, daily messages** (done): one new message a day from a random piece, inside the app, also shown on the closed phone. No AI: about 100
  short, funny, flirty lines with gaps for the piece's name. Only say things the app really knows. Favour pieces not worn lately and
  avoid repeats. The envelope opens the Messages page: display MESSAGES and 1 NEW; on the aqua screen a list, newest first, each with
  the piece in a small bronze arch and a bubble with its name and day. The newest is a dark dot-matrix bubble, the others pale. Below
  the hinge: Wear it today (teal) and Not today (pale pink). Keep the last 30. Settings gets "Daily message, One from a random piece".
- **C, night window** (done): from 5pm to 6am by the phone's own clock: the view through the Mix & match window becomes a dusk sky (deep teal
  to rose) with a moon, small stars, hills, cypresses and a little lit house, and warm bulbs around the arch. Display: NIGHT OUT.
  Clothes stay easy to see. An on/off setting ("Night window, Every evening from 5pm") and a preview button.
- **D, cases and charms** (done): a page opened from "Case and charm, Change" in Settings. Display: MY PHONE and the case's name; the closed phone
  large on aqua with its charm; below the hinge CASE (Cocoa, Leopard, Blush, Lagoon, Cherry) and CHARM (Butterfly, Pearls, Cherries,
  Shell, None) as rounded swatches, the chosen one ringed teal. The case changes the closed phone and the phone body on every page
  (`--body`). The charm hangs off the closed phone on a string of pearls and swings when it opens. Text stays readable on every case.
- **E, cut-out eraser** (built): an Adjust button on every piece: crop, eraser, a brush that brings parts back, brush size, undo, zoom, and
  a tap that removes a leftover patch. It must work well with a finger. Never change the original photo; redraw the outline afterwards.
  Mix & match sizes pieces to each other like real clothes: the hem slightly wider than the waistband and over it, full-length jeans about
  twice as long as a normal top's body, shoes slightly narrower than the hips; then the whole outfit is scaled to the window. Sleeves
  don't count and may hang over the jeans. **Never cut off or stretch a piece.** A Fit button moves and resizes one piece by hand.
- **F, onto the phone** (next): get the app onto the owner's own phone.

## Other rules

- **Never put API keys in the code.** This includes files the browser downloads and anything committed to git.
- Phone first; it should still work on a computer.
- For small changes, run only the tests for what changed, do one quick visual check at phone size, then stop. Run the full test suite only for changes to saved data, or before going online.

## How it works

- `index.html`: the page. `style.css`: the look (colours are variables at the top).
- `db.js`: storage in the browser's IndexedDB. `app.js`: pages, closet and backup.
  `mix.js`: Mix & match. `outfit.js`: placing the pieces. `looks.js`: Saved looks (speed dial, All looks, categories, saving a look).
- The page never scrolls: `<body>` is exactly the screen (header, `<main>`, nav), and only lists inside the screens scroll. `<main>`
  scrolls only on a phone held sideways. The phone's colour is `--body` (see Cases).
- An item is `{ id, photo, cutout, mask, show, type, colours, seasons, occasions, name, description, worn, fit, addedAt }`. `photo` is a shrunken
  JPEG data URL, `type` is top/bottom/shoes. `colours` can be empty; the first is the main one. `seasons` always has at least one, and "all year" stands alone.
  `occasions` are category ids (or office/casual/going-out, which stay when their category is deleted): read them with `occasionsOf()`.
  Only photo and type are required. Older items have `colour`, `season` and `style`: `upgradeItem()` turns them into the new kind each time they are read
  (Casual to Casual, Dressy to Going out). Other fields can be missing in old items too. Without a name, `automaticName()` is shown.
- `safety.js`: protects the closet. Every failed change in `db.js` opens the "That wasn't saved" window (`saveFailed()`), so callers don't
  need their own message. Use `keepSetting()`, never `localStorage.setItem`. `askToKeep()` asks for permanent storage. The backup reminder (10 new
  pieces or 14 days, `backupReminder()`) is a strip above the closet wall and a dot on Settings; its cross hides it for 3 days.
- `tagging.js`: the "Tag it for me" button. It must never get in the way of adding by hand. It is
  switched off by `TAGGING_ON = false` at the top of the file. When on, the button shows only on
  localhost, until the helper is deployed (`HELPER_URL`). Season and description work without it.
- `colours.js`: `findColours()` suggests colours from a cut-out. A new colour needs an entry in `COLOURS` (app.js), samples here unless it can't be
  recognised, and a place in `worker/src/tags.js`. Suggestions never replace colours chosen by hand (`coloursByHand`).
- `several.js`: adding several photos. They wait in a second IndexedDB, `outfit-app-extra`, so the closet's own storage is untouched; they aren't in backups.
  A waiting photo's id becomes the piece's id, so nothing is added twice. Cut-outs are made one at a time by `runLine()`, also after a piece is saved;
  anything else that uses the cut-out maker must `pauseLine()` first and `resumeLine()` after. The strip above the closet wall offers to carry on.
  `findSamePhoto()` warns about a photo that is already there, but never stops it.
- `cutout.js`: background removal ("cut-out stickers"), on the device only. `cutout-worker.js` runs the model.
  Models are in `models/`, their engine in `vendor/`. Swap a model in `CUTOUT_MODELS`; new files need new names
  and exact `bytes`. Never download or load them until someone agrees, so keep them out of `FILES` in `sw.js`.
  If the big model fails or crashes the app, offer the small one. A piece can always be saved without a cut-out.
- `outfit.js`: `measure()` finds a cut-out's waist, hips and hem; `naturalSizes()` holds the proportions, in waists; `planOutfit()` scales the
  outfit to its window and is used at every size (`createOutfit()` too). `item.fit` is `{ x, y, size }` in waists, or null, set by the Fit
  button and kept in backups. In Mix & match each row covers the whole window and is swiped only by its `.grip`.
- `adjust.js`: the Adjust tool. It edits `kept`, a photo-sized canvas whose see-through parts are removed; the restore brush paints with
  the photo itself. `item.mask` is that shape as a PNG the size of the photo, or null. Cut-outs from before it have none:
  `findOnPhoto()` works out where the sticker came from. Anything that sets a new `cutout` must set its `mask` too (`cutOut()` returns both).
- `item.photo` is always the original. `item.cutout` is a transparent sticker or null, and `item.show` is
  cutout/original. Pieces from before cut-outs have neither. Show pieces with `createPicture()`.
- `worker/`: the tagging helper, a Cloudflare Worker that holds the API key and calls Claude Haiku 5.5.
  See `worker/README.md`. Allowed tags are listed in both `app.js` and `worker/src/tags.js`: change both.
- Secrets live only in `worker/.dev.vars`, which git ignores. Never print it, commit it or ask for the key.
- The scripts share one global scope, so two functions with the same name silently replace each other. Check first.
- `sw.js`: offline use. Each online open fetches the newest files first, falling back to the saved
  copy when offline or slow. **Add every new app file to `FILES` in `sw.js`.**
  (This also applies to uncommitted versions the owner has already opened on localhost. Since stage 1 a missing file in
  `art/`, `fonts/` or `icons/` no longer blocks an update, but copies saved before that still fail.)
  Never delete a file that was in `FILES` in the version people already have: their copy then fails to update and
  shows the old app once more. Take it out of `FILES` first and delete it in a later release
  (waiting for this: everything in `art/` except `glint.svg`, plus `fonts/bagel-fat-one-latin.woff2` and `fonts/OFL.txt`).
- `manifest.webmanifest` and `icons/`: the name and icon on the home screen. The icon is a glowing pink dot-matrix hanger on dark chocolate. The owner chose it:
  don't redesign it. The PNGs are drawn from `icons/icon.svg` (not in `FILES`), full square. In the maskable one the dots are at 80%, inside Android's safe circle, and the faint dots run on to the edges.
- Mix & match: `document.body.dataset.page` picks each page's look in `style.css`. Locked pieces ignore shuffle, undo, swipes and arrows.
  Rows loop: `renderMix()` adds a copy of the last piece before the first and of the first after the last, so a slide's place in the track
  isn't its piece's index: use `slideAt()` and `slidesOf()`. One piece: no copies, no arrows. Locks and undo steps aren't saved. `pieceName()` finds a word like jeans or heels in the description for labels.
  Looks are numbered from the oldest.
- Closet: `arrange()` in `app.js` puts each arch in the shorter column, in units of 1% of the wall's width. Pictures are added by
  an IntersectionObserver when an arch comes near and removed when it is far away, to keep phones quick.
- `flip.js`: the closed phone (`#cover`) lies over the app and is shown at most once a day, at the start or on coming back on a new day.
  It loads before `<main>`, so the app never flashes past; everything else it uses comes from later files. `<main>` and `<nav>` are inert
  under it. localStorage `outfit-app-flip` holds the last day it was opened, or "off" (Settings). A new message waits under the lid.
- `messages.js`: `worn` is a sorted list of days ("2026-12-25", the phone's own time). "Wore this" is in Mix & match (all three pieces),
  a saved look and a piece's form; tapping it again takes today off. The daily
  message comes from a random piece (longer unworn is likelier, recent writers rest) and a random true line from `lines.js`; no line
  returns while it is in the list. `factsAbout()` decides what is true: add a fact there before writing a line that needs it.
  The last 30 are in localStorage and in backups, as they were sent. "Wear it today" opens Mix & match with the piece locked; only
  "Wore this" records a day. The MISS ME? sign is on the newest writer when it is 21 days unworn.
  To try it: http://localhost:8000/?message writes a new one on every load (only works on a computer).
- `cases.js`: `data-case` and `data-charm` on `<html>` pick the case and charm; it loads before `flip.js`, so nothing flashes. A case sets
  `--body`, `--on-body` (text straight on the phone), `--plate` (behind that text, for busy cases) and `--vacant` in `style.css`. Give any
  new text on the phone body `--on-body` and `--plate`, and check it on all five cases. Both choices are in backups.
- `night.js`: `updateNight()` sets `data-night` on `<body>` from the phone's clock; the preview lasts until they leave Mix & match.
  The scene is `art/night-sky.svg` (top) and `art/night-hills.svg` (bottom). The file also holds every on/off switch in Settings
  (`SWITCHES`, stored as "off"): add new ones there and they are backed up too.
- A look is `{ id, top, bottom, shoes, name, categories, addedAt }`: top/bottom/shoes are item ids, `categories` are category ids,
  and `id` is the three item ids joined, so the same outfit can't be saved twice. Changing its pieces therefore changes its id:
  `saveLook(look, old)` swaps them in one step and keeps its keys. `name` can be empty (shown as Look 01). Deleting an item deletes its looks.
- A category is `{ id, name, order, keys }`, where `keys` is up to nine look ids or null. Always read keys with `lookOnKey()`: a key
  whose look is gone or has left the category counts as empty. With all nine taken, a look is in the category without a key.
  The three starting categories are made only when the storage is created or upgraded, so deleted ones stay deleted.
- `createOutfit(look)` draws a look at any size.
- A backup is one JSON file: `{ app: "outfit-app", version: 4, exportedAt, items, looks, categories, messages, settings }`.
  Version 1 had no looks; version 2 had no categories or look names; up to version 3 pieces had one colour, one season and a style. Restoring adds or updates and never deletes (`mergeBackup()`). Keep old backups restorable.
- Browser storage belongs to one web address. Moving to a new address (milestone 3) means
  backing up at the old one and restoring at the new one.

## Online

Meant for GitHub Pages, serving `main` at https://emmsxx.github.io/outfit-app/, so pushing publishes.
On a free GitHub account this needs a public repository, and the site itself is always public. The app lives in a subfolder: keep all paths relative
(`style.css`, never `/style.css`). `.nojekyll` makes Pages serve the files exactly as they are: keep it.

## Tests

`node --test` in the project folder checks that older pieces and backups keep working (`tests/`). It never touches a real closet.

## Run

`python -m http.server 8000 --bind 127.0.0.1`, then open http://localhost:8000

Always keep `--bind 127.0.0.1`: without it, anyone on the same Wi-Fi can open every file in this folder,
including `worker/.dev.vars`. The app doesn't need the helper. Only when
`TAGGING_ON` is true, also run `npm run dev` in `worker/`.
