// Lets the app open offline. Each time the app opens online, it first fetches the newest
// version, so a push shows up without any version number to change here.
// Photos and looks are not touched: they live in IndexedDB (db.js).

const CACHE = "outfit-app"; // other sites on the same github.io address share the cache list
const UPDATE_TIMEOUT = 4000;

// Every file the app needs. Add new files here, or they won't work offline.
// Not the models or their engine: cutout.js downloads those only when someone agrees.
const FILES = [
  "./",
  "style.css",
  "cases.js",
  "flip.js",
  "db.js",
  "app.js",
  "safety.js",
  "mix.js",
  "outfit.js",
  "looks.js",
  "lines.js",
  "messages.js",
  "night.js",
  "tagging.js",
  "cutout.js",
  "adjust.js",
  "colours.js",
  "several.js",
  "cutout-worker.js",
  "manifest.webmanifest",
  "fonts/anton-latin.woff2",
  "fonts/jost-latin.woff2",
  "art/glint.svg",
  "art/leopard.svg",
  "art/charm-string.svg",
  "art/charm-butterfly.svg",
  "art/charm-pearls.svg",
  "art/charm-cherries.svg",
  "art/charm-shell.svg",
  "art/night-sky.svg",
  "art/night-hills.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
].map((path) => new URL(path, self.registration.scope).href);

const HOME = FILES[0];

// Fetches all the files before storing any, so old and new files never get mixed.
async function update(signal) {
  const responses = await Promise.all(FILES.map(async (url) => {
    // "no-cache" asks the server for changes instead of trusting the browser's saved copy.
    const response = await fetch(url, { cache: "no-cache", signal });
    // A picture or font that a newer version no longer has must not block the whole update.
    if (response.status === 404 && /\/(art|fonts|icons)\//.test(url)) return null;
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    // GitHub Pages marks files as fresh for 10 minutes. Without replacing that, the browser may
    // keep running a copy from memory after an update has been stored here.
    const headers = { "Content-Type": response.headers.get("Content-Type"), "Cache-Control": "no-cache" };
    return [url, new Response(await response.arrayBuffer(), { headers })];
  }));
  const cache = await caches.open(CACHE);
  await Promise.all(responses.filter(Boolean).map(([url, response]) => cache.put(url, response)));
}

async function openApp(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPDATE_TIMEOUT);
  try {
    await update(controller.signal);
  } catch {
    // Offline or too slow: use the version already on this device.
  } finally {
    clearTimeout(timer);
  }
  return fromCache(HOME, request);
}

async function fromCache(url, request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(url)) ?? fetch(request);
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(update());
});

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = request.url.split(/[?#]/)[0];
  if (request.mode === "navigate") {
    if (url === HOME || url === `${HOME}index.html`) event.respondWith(openApp(request));
  } else if (FILES.includes(url)) {
    event.respondWith(fromCache(url, request));
  }
});
