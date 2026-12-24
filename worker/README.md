# Tagging helper

A small Cloudflare Worker that gives the app its "Tag it for me" button. It holds the API key, so the
app never does. It runs only on this laptop for now, and doesn't store photos.

## Set up (once)

1. Install Node.js LTS (version 22.19 or newer) from https://nodejs.org, then open a new terminal.
2. In this folder, run `npm install`.
3. If there is no `.dev.vars` file here, copy `.dev.vars.example` to `.dev.vars`.
4. In `.dev.vars`, change `APP_PASSCODE` to your own passcode (at least 8 characters).

## Run

- Helper: `npm run dev` in this folder. Leave it running, and restart it after changing `.dev.vars`.
- App: `python -m http.server 8000 --bind 127.0.0.1` in the main folder, then open http://localhost:8000
  Keep the `--bind` part. Without it, anyone on your Wi-Fi could open `.dev.vars` and read your key.

## Fake mode and real tags

`FAKE_MODE="true"` gives made-up tags without a key, and sends nothing to Claude.

For real tags, put your key from https://platform.claude.com in `.dev.vars` and set `FAKE_MODE="false"`.
Real mode refuses to start tagging with the placeholder key or passcode. Set a monthly spending limit in
the Claude Console too.

## Score the tags

1. Put about 10 JPG, PNG or WebP photos in `worker/photos`. Git ignores that folder.
2. With the helper running, run `npm run score` in a second terminal. It creates `photos/labels.json`.
3. Fill in the right answers. If two are fair, use a list: `"colour": ["navy", "blue"]`.
4. Run `npm run score` again.

## Limits

15 photos a minute, 30 attempts a minute from one address, 1 MB a photo. Change the first two in
`wrangler.jsonc` and the last in `src/index.js`.
