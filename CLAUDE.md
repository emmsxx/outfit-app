# Outfit app

A personal outfit app: a simple web app in plain HTML, CSS and JavaScript (no frameworks,
no build step) that will be added to the owner's phone home screen. Photos are stored on the phone.

## Milestones (build in this order, one at a time, and stop after each)

1. **Closet**: add a photo; tag it as top/bottom/shoes, colour, casual/dressy; plus a backup button. (built)
2. **Mix and match**: swipe to combine pieces, save looks.
3. **Put it online for free.** Home screen icon and offline use fit here.
4. **AI tagging.**
5. **AI outfit ideas.**

## Rules

- Style: soft pastel, calm, uncluttered.
- **Never put API keys in the code.** This includes files the browser downloads and anything committed to git.
- Phone first; it should still work on a computer.

## How it works

- `index.html`: the page. `style.css`: the look (colours are variables at the top).
- `db.js`: storage in the browser's IndexedDB. `app.js`: everything on screen.
- An item is `{ id, photo, type, colour, style, addedAt }`. `photo` is a shrunken JPEG data URL,
  `type` is top/bottom/shoes, `style` is casual/dressy.
- A backup is one JSON file: `{ app: "outfit-app", version: 1, exportedAt, items }`.
  Restoring adds or updates items and never deletes any. Keep old backups restorable, and add
  saved looks to the backup in milestone 2.
- Browser storage belongs to one web address. Moving to a new address (milestone 3) means
  backing up at the old one and restoring at the new one.

## Run

`python -m http.server 8000`, then open http://localhost:8000
