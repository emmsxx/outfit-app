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
  - `theme-color` in `index.html` and the colours in `manifest.webmanifest` are chocolate, like the top of every page.
  - Pages that look like the phone share `.phone-page`, `.display`, `.bezel`, `.hinge` and `.controls`. The dialogs have no mockup: they only borrow the palette.

## Redesign plan (branch `y2k-redesign`)

Mockups by letter: D (Mix & match), I (Closet), H (speed dial), J (all looks), G (new message), F (closed phone).
**Build one number at a time, then explain how to test it and stop. When the owner says "next": commit, push and build the
next one.** Skip anything already done. Keep all clothes and looks. Put new data in backups, keep old backups working, and test that.

- **D, Mix & match** (done): the outfit fills an arched window in a terracotta wall, pieces overlapping, arrows on the teal
  shutters, then Shuffle, Undo, Save and locks. Display: WHAT TO WEAR? and LOOK 01.

1. **I, Closet** (done): a plaster wall with each piece in its own lit arch on a bronze shelf, two columns, different heights, no
   cards. Display: MY CLOSET and the number of pieces. Only the wall scrolls. Below the hinge: type tabs, then Search, Add
   piece and Settings (backup, restore and cut-out options). Pictures load while scrolling.
2. **H, Speed dial** (done, with J): the first thing in Saved looks. Unlimited looks, each in one or more categories: Office, Casual, Going
   out, plus their own. Layout: the chosen look on an aqua screen with See all (top left) and Edit (top right); below the
   hinge, category tabs with +; then keys 1 to 9 per category (number in Anton, name like Dinner, small outfit; the chosen
   key is teal; empty keys are dashed outlines saying Add look). Display: GOING OUT and 1 DINNER. Edit opens the look in
   Mix & match. Deleting a category never deletes looks. **J** is the page See all opens: every look as a tilted instant
   photo with its name and the date it was saved.
3. **G, New message** (done): a "Wore this" button that saves the date. At most one message a day, inside the app, from a piece not worn
   in 3 weeks. Layout: the piece large on the aqua screen, a dark dot-matrix panel over the lower part (FROM: YOUR HEELS in
   aqua; MISS ME? YOU HAVEN'T WORN ME IN 3 WEEKS. I'D LOOK SO GOOD WITH YOUR JEANS. XOXO in pink), then "Style them now"
   (teal; opens Mix & match with that piece locked) and "Not today" (pale pink). Display: 1 NEW MESSAGE and the time.
   That piece also gets a small MISS ME? sign in the Closet.
4. **F, Flip open** (built): the closed phone when the app starts. A chocolate lid with a teal camera lens; an outer display with the
   time, day and date, a saved look on aqua, and an envelope with 1 NEW MESSAGE; EMMA'S CLOSET below it, a teal "Flip open"
   button, the hinge, and a peek of the pink keypad. Flips open with a smooth animation, once a day, and can be
   turned off. No Skip button: the owner removed it.
5. **Tidy cut-outs**: an Adjust button with crop, an eraser, a restore brush, undo and zoom. Never change the original photo.

## Other rules

- **Never put API keys in the code.** This includes files the browser downloads and anything committed to git.
- Phone first; it should still work on a computer.

## How it works

- `index.html`: the page. `style.css`: the look (colours are variables at the top).
- `db.js`: storage in the browser's IndexedDB. `app.js`: pages, closet and backup.
  `mix.js`: Mix & match. `looks.js`: Saved looks (speed dial, All looks, categories, saving a look).
- An item is `{ id, photo, cutout, show, type, colour, style, season, name, description, worn, addedAt }`. `photo` is a shrunken
  JPEG data URL, `type` is top/bottom/shoes, `style` is casual/dressy. Items and backups from before
  milestone 4 have no `season` or `description`, and older ones have no `name` or `worn`, so always allow for that. Without a name, `automaticName()` is shown.
- `tagging.js`: the "Tag it for me" button. It must never get in the way of adding by hand. It is
  switched off by `TAGGING_ON = false` at the top of the file. When on, the button shows only on
  localhost, until the helper is deployed (`HELPER_URL`). Season and description work without it.
- `cutout.js`: background removal ("cut-out stickers"), on the device only. `cutout-worker.js` runs the model.
  Models are in `models/`, their engine in `vendor/`. Swap a model in `CUTOUT_MODELS`; new files need new names
  and exact `bytes`. Never download or load them until someone agrees, so keep them out of `FILES` in `sw.js`.
  If the big model fails or crashes the app, offer the small one. A piece can always be saved without a cut-out.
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
- `manifest.webmanifest` and `icons/`: the name and icon on the home screen.
- Mix & match: `document.body.dataset.page` picks each page's look in `style.css`. `fit()` in `mix.js` measures where a cut-out
  really starts and ends, so the pieces overlap like a real outfit. Locked pieces ignore shuffle, undo, swipes and arrows.
  Locks and undo steps aren't saved. `pieceName()` finds a word like jeans or heels in the description for labels.
  Looks are numbered from the oldest.
- Closet: `arrange()` in `app.js` puts each arch in the shorter column, in units of 1% of the wall's width. Pictures are added by
  an IntersectionObserver when an arch comes near and removed when it is far away, to keep phones quick.
- `flip.js`: the closed phone (`#cover`) lies over the app and is shown at most once a day, at the start or on coming back on a new day.
  It loads before `<main>`, so the app never flashes past; everything else it uses comes from later files. `<main>` and `<nav>` are inert
  under it. localStorage `outfit-app-flip` holds the last day it was opened, or "off" (Settings). A new message waits under the lid.
- `messages.js`: `worn` is a sorted list of days ("2026-12-25", the phone's own time). "Wore this" is in Mix & match (all three pieces),
  a saved look and a piece's form; tapping it again takes today off. A piece writes after 21 days unworn (counted from the day it was
  added if never worn), then rests for 7. Today's message is in localStorage, not in backups. The MISS ME? sign belongs to the piece that
  wrote last, until it is worn. To try it: http://localhost:8000/?message shows a message straight away (only works on a computer).
- A look is `{ id, top, bottom, shoes, name, categories, addedAt }`: top/bottom/shoes are item ids, `categories` are category ids,
  and `id` is the three item ids joined, so the same outfit can't be saved twice. Changing its pieces therefore changes its id:
  `saveLook(look, old)` swaps them in one step and keeps its keys. `name` can be empty (shown as Look 01). Deleting an item deletes its looks.
- A category is `{ id, name, order, keys }`, where `keys` is up to nine look ids or null. Always read keys with `lookOnKey()`: a key
  whose look is gone or has left the category counts as empty. With all nine taken, a look is in the category without a key.
  The three starting categories are made only when the storage is created or upgraded, so deleted ones stay deleted.
- `createOutfit(look)` draws a look at any size. `--hem` is the room under the top, smaller in small outfits.
- A backup is one JSON file: `{ app: "outfit-app", version: 3, exportedAt, items, looks, categories }`.
  Version 1 had no looks; version 2 had no categories or look names. Restoring adds or updates and never deletes (`mergeBackup()`). Keep old backups restorable.
- Browser storage belongs to one web address. Moving to a new address (milestone 3) means
  backing up at the old one and restoring at the new one.

## Online

Meant for GitHub Pages, serving `main` at https://emmsxx.github.io/outfit-app/, so pushing publishes.
On a free GitHub account this needs a public repository, and the site itself is always public. The app lives in a subfolder: keep all paths relative
(`style.css`, never `/style.css`).

## Run

`python -m http.server 8000 --bind 127.0.0.1`, then open http://localhost:8000

Always keep `--bind 127.0.0.1`: without it, anyone on the same Wi-Fi can open every file in this folder,
including `worker/.dev.vars`. The app doesn't need the helper. Only when
`TAGGING_ON` is true, also run `npm run dev` in `worker/`.
