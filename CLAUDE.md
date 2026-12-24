# Outfit app

A personal outfit app: a simple web app in plain HTML, CSS and JavaScript (no frameworks,
no build step) that will be added to the owner's phone home screen. Photos are stored on the phone.

## Milestones (build in this order, one at a time, and stop after each)

1. **Closet**: add a photo; tag it as top/bottom/shoes, colour, casual/dressy; plus a backup button. (built)
2. **Mix and match**: swipe to combine pieces, save looks. (built)
3. **Put it online for free**, with a home screen icon and offline use. (built)
4. **AI tagging.**
5. **AI outfit ideas.**

## Rules

- Style: soft pastel, calm, uncluttered.
- **Never put API keys in the code.** This includes files the browser downloads and anything committed to git.
- Phone first; it should still work on a computer.

## How it works

- `index.html`: the page. `style.css`: the look (colours are variables at the top).
- `db.js`: storage in the browser's IndexedDB. `app.js`: pages, closet and backup.
  `mix.js`: Mix & match and Saved looks.
- An item is `{ id, photo, type, colour, style, addedAt }`. `photo` is a shrunken JPEG data URL,
  `type` is top/bottom/shoes, `style` is casual/dressy.
- `sw.js`: offline use. Each online open fetches the newest files first, falling back to the saved
  copy when offline or slow. **Add every new app file to `FILES` in `sw.js`.**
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

`python -m http.server 8000`, then open http://localhost:8000
