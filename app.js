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
  document.querySelector("meta[name=theme-color]").content = page === "looks" ? "#e2f3ef" : "#4a2a1e";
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

let search = "";

function render() {
  const words = search.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
  const shown = items.filter((item) => (filter === "all" || item.type === filter) && matches(item, words));
  const niches = shown.map(createNiche);
  arrange(shown, niches);
  nearby.disconnect();
  $("grid").replaceChildren(...niches);
  for (const niche of niches) nearby.observe(niche);

  const count = `${shown.length} ${shown.length === 1 ? "piece" : "pieces"}`;
  drawDots($("closet-title"), "MY CLOSET");
  drawDots($("closet-count"), count.toUpperCase());
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = !items.length ? "Your closet is empty. Add your first piece to get started."
    : words.length ? "Nothing matches that. Try another word." : "Nothing here yet.";
  return count;
}

// Every word has to be found somewhere: "black dressy top" or "summer skirt".
function matches(item, words) {
  if (!words.length) return true;
  const text = [item.description, item.colour, TYPES[item.type], PLURALS[item.type], item.style, item.season ?? "all year"]
    .join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

/* The wall: two columns of arches with different heights. Everything is measured in hundredths of the
   wall's width, so the places are known before any picture has loaded. */
const ARCH_HEIGHTS = { top: 42, bottom: 66, shoes: 32 };
const ARCH_EXTRA = 14; // the shelf, the caption and the gap below them

function arrange(shown, niches) {
  const columns = [1, 5]; // the second column starts a little lower
  shown.forEach((item, i) => {
    // A small difference between pieces of the same type. It comes from the id, so a piece keeps its height.
    const height = ARCH_HEIGHTS[item.type] + [...item.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 3 * 4;
    const column = columns[1] < columns[0] ? 1 : 0;
    niches[i].style.gridArea = `${columns[column]} / ${column + 1} / span ${height + ARCH_EXTRA}`;
    niches[i].style.setProperty("--height", height);
    columns[column] += height + ARCH_EXTRA;
  });
}

// Pictures are added as their arch comes near, and taken away again when it is far off, so a big closet
// doesn't fill the phone's memory.
const nearby = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const arch = target.querySelector(".arch");
    if (!isIntersecting) arch.replaceChildren();
    else if (!arch.firstChild) {
      const item = items.find(({ id }) => id === target.dataset.id);
      if (!item) continue;
      const image = createPicture(item);
      image.alt = "";
      arch.append(image);
      fit(arch).finally(() => image.classList.add("ready"));
    }
  }
}, { root: $("wall"), rootMargin: "100% 0px" });

// The picture to show for a piece: its cut-out, unless they prefer the original.
function createPicture(item) {
  const image = document.createElement("img");
  const sticker = Boolean(item.cutout) && item.show !== "original";
  image.src = sticker ? item.cutout : item.photo;
  image.classList.toggle("sticker", sticker);
  image.draggable = false;
  return image;
}

function createNiche(item) {
  const arch = document.createElement("span");
  arch.className = "arch";
  const shelf = document.createElement("i");
  shelf.className = "shelf";
  const caption = document.createElement("span");
  caption.className = "caption";
  const name = `${item.colour} ${pieceName(item)}`;
  caption.textContent = capital(name);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "niche";
  button.setAttribute("aria-label", `Edit ${item.description || `${name}, ${item.style}`}`);
  button.append(arch, shelf, caption);
  button.addEventListener("click", () => openForm(item));

  const entry = document.createElement("li");
  entry.dataset.id = item.id;
  entry.append(button);
  return entry;
}

$("filters").addEventListener("click", (event) => {
  const chosen = event.target.dataset.filter;
  if (!chosen) return;
  filter = chosen;
  for (const button of $("filters").children) {
    button.setAttribute("aria-pressed", button.dataset.filter === filter);
  }
  showFromTop();
});

function showFromTop() {
  $("closet-status").textContent = render();
  $("wall").scrollTop = 0;
}

function openSearch(open) {
  $("search-bar").hidden = !open;
  $("open-search").setAttribute("aria-expanded", open);
  if (open) $("search").focus();
  else {
    $("search").value = "";
    if (search) {
      search = "";
      showFromTop();
    }
    $("open-search").focus();
  }
}
$("open-search").addEventListener("click", () => openSearch($("search-bar").hidden));
$("search-close").addEventListener("click", () => openSearch(false));
$("search").addEventListener("input", () => {
  search = $("search").value;
  showFromTop();
});
$("search").addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("search").blur(); // puts the phone's keyboard away
  if (event.key === "Escape") {
    event.preventDefault();
    openSearch(false);
  }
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
