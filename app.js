const TYPES = { top: "Top", bottom: "Bottom", shoes: "Shoes" };
const STYLES = { casual: "Casual", dressy: "Dressy" };
const SEASONS = ["all year", "spring", "summer", "autumn", "winter"];
const DESCRIPTION_MAX = 120;
const COLOURS = {
  white: "#ffffff", cream: "#f6ecd6", beige: "#d9c3a5", brown: "#8a6248",
  grey: "#a9a9ae", black: "#2b2a2e", red: "#c94f55", pink: "#f0b3c4",
  orange: "#eda46c", yellow: "#f3d97c", green: "#8fb58c", blue: "#8db4dc",
  navy: "#34466b", purple: "#ab91cc",
  multicolour: "conic-gradient(#f0b3c4, #f3d97c, #8fb58c, #8db4dc, #ab91cc, #f0b3c4)",
};
const PHOTO_MAX_SIDE = 1000;
const LAST_BACKUP_KEY = "outfit-app-last-backup";

const $ = (id) => document.getElementById(id);
const form = $("item-form");

let items = [];
let looks = []; // saved outfits: { id, top, bottom, shoes, addedAt }, holding item ids
let filter = "all";
let editing = null; // the item being edited, or null when adding
let photo = null; // the original photo in the form
let cutout = null; // its cut-out sticker, if it has one
let photoRequest = 0;

/* ---------- Pages ---------- */

const PAGES = { closet: "Emma's closet", mix: "Mix & match", looks: "Saved looks" };
let page = "mix"; // the page that opens first

// The page is in the address (#mix), so the phone's back button works.
function showPage() {
  const asked = location.hash.slice(1);
  page = Object.hasOwn(PAGES, asked) ? asked : "mix";
  for (const name of Object.keys(PAGES)) $(`page-${name}`).hidden = name !== page;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === `#${page}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.body.dataset.page = page;
  $("page-title").textContent = document.title = PAGES[page];
  document.querySelector("meta[name=theme-color]").content = page === "mix" ? "#4a2a1e" : "#e2f3ef";
  scrollTo(0, 0);
  document.body.scrollTop = 0; // on a laptop the phone shape scrolls, not the window
}
addEventListener("hashchange", showPage);

/* ---------- Closet ---------- */

async function refresh() {
  const newestFirst = (a, b) => b.addedAt - a.addedAt;
  const saved = await db.load();
  items = saved.items.sort(newestFirst);
  looks = saved.looks.sort(newestFirst);
  render();
  renderMix();
  renderLooks();
}

function render() {
  const shown = items.filter((item) => filter === "all" || item.type === filter);
  $("grid").replaceChildren(...shown.map(createCard));
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = items.length
    ? "Nothing here yet."
    : "Your closet is empty. Add your first piece to get started.";
}

// The picture to show for a piece: its cut-out, unless they prefer the original.
function createPicture(item) {
  const image = document.createElement("img");
  const sticker = Boolean(item.cutout) && item.show !== "original";
  image.src = sticker ? item.cutout : item.photo;
  image.classList.toggle("sticker", sticker);
  image.draggable = false;
  return image;
}

function createCard(item) {
  const image = createPicture(item);
  image.alt = "";
  image.loading = "lazy";

  const dot = document.createElement("i");
  dot.className = "dot";
  dot.style.background = COLOURS[item.colour];

  const caption = document.createElement("span");
  caption.append(dot, `${TYPES[item.type]}, ${STYLES[item.style].toLowerCase()}`);

  const card = document.createElement("button");
  card.type = "button";
  card.className = "card";
  card.setAttribute("aria-label", `Edit ${item.colour} ${item.style} ${item.type}`);
  card.append(image, caption);
  card.addEventListener("click", () => openForm(item));

  const entry = document.createElement("li");
  entry.append(card);
  return entry;
}

$("filters").addEventListener("click", (event) => {
  const chosen = event.target.dataset.filter;
  if (!chosen) return;
  filter = chosen;
  for (const button of $("filters").children) {
    button.setAttribute("aria-pressed", button.dataset.filter === filter);
  }
  render();
});

/* ---------- Add and edit ---------- */

for (const [name, background] of Object.entries(COLOURS)) {
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "colour";
  input.value = name;
  input.setAttribute("aria-label", name);
  const swatch = document.createElement("span");
  swatch.style.background = background;
  const label = document.createElement("label");
  label.title = name;
  label.append(input, swatch);
  $("colours").append(label);
}

function openForm(item = null) {
  editing = item;
  photoRequest++; // ignore any photo still loading from last time
  form.reset();
  for (const name of ["type", "colour", "style"]) {
    if (item) form.elements[name].value = item[name];
  }
  // Pieces saved before milestone 4 have no season or description.
  form.elements.season.value = item?.season ?? "all year";
  form.elements.description.value = item?.description ?? "";
  $("item-title").textContent = item ? "Edit piece" : "Add a piece";
  $("delete-item").hidden = !item;
  $("save-item").disabled = false;
  $("form-error").textContent = "";
  showColourName();
  showPhoto(item?.photo ?? null, item?.cutout ?? null, item?.show);
  $("item-dialog").showModal();
  $("item-dialog").scrollTop = 0;
}

function showPhoto(dataUrl, sticker = null, show = "cutout") {
  photo = dataUrl;
  cutout = sticker;
  $("photo-preview").hidden = !dataUrl;
  $("cutout-tools").hidden = !dataUrl;
  $("show-choice").hidden = !sticker;
  $("make-cutout").textContent = sticker ? "Redo the cut-out" : "Make a cut-out";
  form.elements.show.value = sticker ? show : "original";
  showChosenPicture();
  $("photo-hint").textContent = dataUrl ? "Change photo" : "Choose or take a photo";
  resetTagging();
}

function showChosenPicture() {
  if (photo) $("photo-preview").src = form.elements.show.value === "cutout" ? cutout : photo;
}
$("show-choice").addEventListener("change", showChosenPicture);

function showColourName() {
  $("colour-name").textContent = form.elements.colour.value;
}
$("colours").addEventListener("change", showColourName);

// Shrinks the photo so the closet stays quick and backups stay small.
async function shrinkPhoto(file, maxSide = PHOTO_MAX_SIDE, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

$("photo-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = ""; // lets the same photo be picked again
  if (!file) return;
  const request = ++photoRequest;
  $("form-error").textContent = "";
  $("photo-hint").textContent = "Loading photo…";
  $("save-item").disabled = true;
  try {
    const dataUrl = await shrinkPhoto(file);
    if (request === photoRequest) showPhoto(dataUrl);
  } catch {
    if (request === photoRequest) {
      showPhoto(photo, cutout, form.elements.show.value);
      $("form-error").textContent = "That photo couldn't be opened. Please try a JPG or PNG.";
    }
  } finally {
    if (request === photoRequest) $("save-item").disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { type, colour, style, season, description, show } = Object.fromEntries(new FormData(form));
  const missing = [
    !photo && "a photo", !type && "a type", !colour && "a colour", !style && "a style",
  ].filter(Boolean);
  if (missing.length) {
    $("form-error").textContent = `Please add ${missing.join(", ")}.`;
    return;
  }
  if (editing && editing.type !== type && looksUsing(editing.id).length) {
    $("form-error").textContent = "This piece is in a saved look, so its type can't change. Remove the look first.";
    return;
  }

  const item = {
    id: editing?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    photo, cutout, show, type, colour, style, season,
    description: description.trim(),
    addedAt: editing?.addedAt ?? Date.now(),
  };
  $("save-item").disabled = true;
  try {
    await db.save({ items: [item] });
    navigator.storage?.persist?.(); // ask the browser not to clear the closet
    await refresh();
    $("item-dialog").close();
    toast("Saved");
  } catch (error) {
    $("form-error").textContent = storageMessage(error);
  } finally {
    $("save-item").disabled = false;
  }
});

$("delete-item").addEventListener("click", async () => {
  const used = looksUsing(editing.id);
  const warning = used.length ? ` This also removes ${count(used.length, "saved look")} using it.` : "";
  if (!confirm(`Delete this piece from your closet?${warning}`)) return;
  try {
    await db.remove({ items: [editing.id], looks: used.map((look) => look.id) });
    await refresh();
    $("item-dialog").close();
    toast("Deleted");
  } catch (error) {
    $("form-error").textContent = storageMessage(error);
  }
});

$("add").addEventListener("click", () => openForm());

/* ---------- Backup ---------- */

$("open-settings").addEventListener("click", () => {
  $("backup-message").textContent = "";
  showLastBackup();
  $("settings-dialog").showModal();
});

function showLastBackup() {
  const saved = localStorage.getItem(LAST_BACKUP_KEY);
  $("last-backup").textContent = saved
    ? `Last backup: ${new Date(saved).toLocaleDateString(undefined, { dateStyle: "long" })}`
    : "No backup yet.";
}

$("save-backup").addEventListener("click", async () => {
  if (!items.length) {
    $("backup-message").textContent = "There is nothing to back up yet.";
    return;
  }
  const exportedAt = new Date().toISOString();
  const text = JSON.stringify({ app: "outfit-app", version: 2, exportedAt, items, looks });
  const file = new File([text], `closet-backup-${exportedAt.slice(0, 10)}.json`, { type: "application/json" });
  try {
    // Phones that support it get the share sheet (Files, Drive…); everything else downloads.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      download(file);
    }
  } catch (error) {
    if (error.name === "AbortError") {
      $("backup-message").textContent = "Backup cancelled.";
      return;
    }
    download(file);
  }
  localStorage.setItem(LAST_BACKUP_KEY, exportedAt);
  showLastBackup();
  $("backup-message").textContent = `Backup made: ${contents({ items, looks })}. Check that the file is where you want it.`;
});

function download(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

$("restore-backup").addEventListener("click", () => $("restore-input").click());

$("restore-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;

  let restored;
  try {
    restored = readBackup(await file.text());
  } catch {
    $("backup-message").textContent = "That file isn't a complete closet backup. Nothing was changed.";
    return;
  }
  try {
    await db.save(restored);
    await refresh();
    $("backup-message").textContent = `Restored ${contents(restored)}.`;
  } catch (error) {
    $("backup-message").textContent = storageMessage(error);
  }
});

function readBackup(text) {
  const backup = JSON.parse(text);
  if (backup.app !== "outfit-app" || ![1, 2].includes(backup.version) || !backup.items.every(isValidItem)) {
    throw new Error("Not a closet backup");
  }
  const backupLooks = backup.version === 1 ? [] : backup.looks; // version 1 had no looks
  const ids = new Set(backup.items.map((item) => item.id));
  if (!backupLooks.every((look) => isValidLook(look, ids))) throw new Error("Broken look");
  return {
    items: backup.items.map(({ id, photo, type, colour, style, addedAt, season = "all year", description = "", cutout = null, show = "original" }) =>
      ({ id, photo, cutout, show, type, colour, style, season, description: description.slice(0, DESCRIPTION_MAX), addedAt })),
    looks: backupLooks.map(({ top, bottom, shoes, addedAt }) =>
      ({ id: lookId({ top, bottom, shoes }), top, bottom, shoes, addedAt })),
  };
}

function isValidLook(look, ids) {
  return Object.keys(TYPES).every((type) => ids.has(look[type])) && Number.isFinite(look.addedAt);
}

function isValidItem(item) {
  return typeof item.id === "string"
    && typeof item.photo === "string" && item.photo.startsWith("data:image/")
    && Object.hasOwn(TYPES, item.type)
    && Object.hasOwn(COLOURS, item.colour)
    && Object.hasOwn(STYLES, item.style)
    && (!item.cutout || (typeof item.cutout === "string" && item.cutout.startsWith("data:image/")))
    && (item.show === undefined || ["cutout", "original"].includes(item.show))
    && (item.season === undefined || SEASONS.includes(item.season)) // added in milestone 4
    && (item.description === undefined || typeof item.description === "string")
    && Number.isFinite(item.addedAt);
}

/* ---------- Shared ---------- */

const count = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const contents = (saved) => `${count(saved.items.length, "piece")} and ${count(saved.looks.length, "saved look")}`;

function storageMessage(error) {
  return error?.name === "QuotaExceededError"
    ? "Your phone is out of space for this app, so nothing was saved."
    : "Something went wrong and nothing was changed. Please try again.";
}

let toastTimer;
function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2000);
}

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}

// Makes the app open offline. Browsers only allow this on https and localhost.
navigator.serviceWorker?.register("sw.js").catch((error) => console.warn("Offline use is unavailable", error));

// Starts once every script has loaded.
document.addEventListener("DOMContentLoaded", () => {
  showPage();
  refresh().catch(() => {
    location.hash = "closet";
    $("empty").hidden = false;
    $("empty").textContent = "Your closet couldn't be opened. Close any other tabs showing this app and reload. Private browsing can also block storage.";
  });
});
