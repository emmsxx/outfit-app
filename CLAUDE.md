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

- Style: grown-up, glossy early 2000s fashion, like a celebrity magazine or a lingerie shop's website from 2004.
  Flirty, sleek and expensive-looking. **Never childish**: no cartoon art, rainbow borders, thick outlines or big hearts.
  - Colours, as variables at the top of `style.css`: raspberry `#C21870`, bubblegum `#FF8AC6`, blush `#FBE0ED`,
    lilac `#E5D5F6`, plum `#541436`, silver `#DAD8E3`. White text on raspberry, plum text on bubblegum. Use nothing else,
    apart from white and shades of these for shine and metal, and `--pink` at the top of the background gradient.
  - Buttons: slim glossy pills, 1px border, soft shine (`--shine`), almost no shadow. Secondary ones are silver (`--metal`).
  - Cards: blush, 1px bubblegum outline, `--radius` corners, two per row on a phone. Cut-outs fill about 85% of a square
    picture area. Small label with the colour dot.
  - Details: a few tiny rhinestones scattered unevenly, thin metallic dividers (`--divider`), fine-line icons (`.icon`).
  - The logo is Bagel Fat One (`fonts/`, open licence) in raspberry with a small silver butterfly. Everything else uses
    the phone's own plain font.
  - Uncluttered: decorate edges and background, never on top of clothes photos.
  - Text must be easy to read (contrast 4.5:1 or better). Respect the reduced motion setting.
  - Decorations are original art in `art/`. No brand names, logos or characters. Fonts are stored in the project.
  - The top bar colour (`theme-color` in `index.html`, and `manifest.webmanifest`) matches `--pink` in `style.css`.
  - The Closet page and everything shared (header, tabs, buttons, cards, dialogs) have this look. **Still in the older look:**
    the Mix & match frame, heart arrows and heart burst, the Saved looks layout, and the home screen icon.
  - Backup, Restore and Cut-out stickers are in the Settings dialog, opened by the icon in the header.
- **Never put API keys in the code.** This includes files the browser downloads and anything committed to git.
- Phone first; it should still work on a computer.

## How it works

- `index.html`: the page. `style.css`: the look (colours are variables at the top).
- `db.js`: storage in the browser's IndexedDB. `app.js`: pages, closet and backup.
  `mix.js`: Mix & match and Saved looks.
- An item is `{ id, photo, cutout, show, type, colour, style, season, description, addedAt }`. `photo` is a shrunken
  JPEG data URL, `type` is top/bottom/shoes, `style` is casual/dressy. Items and backups from before
  milestone 4 have no `season` or `description`, so always allow for that.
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
  Never delete a file that was in `FILES` in the version people already have: their copy then fails to update and
  shows the old app once more. Take it out of `FILES` first and delete it in a later release
  (`art/sparkles.svg` is waiting for this).
- `manifest.webmanifest` and `icons/`: the name and icon on the home screen.
- A look is `{ id, top, bottom, shoes, addedAt }`, where top/bottom/shoes are item ids and `id` is
  those three joined, so the same outfit can't be saved twice. Deleting an item deletes its looks.
- A backup is one JSON file: `{ app: "outfit-app", version: 2, exportedAt, items, looks }`.
  Version 1 had no looks. Restoring adds or updates and never deletes. Keep old backups restorable.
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
