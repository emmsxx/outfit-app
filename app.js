const TYPES = { top: "Top", bottom: "Bottom", shoes: "Shoes" };
const STYLES = { casual: "Casual", dressy: "Dressy" };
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
let filter = "all";
let editing = null; // the item being edited, or null when adding
let photo = null; // the photo shown in the form
let photoRequest = 0;

/* ---------- Closet ---------- */

async function refresh() {
  items = (await db.all()).sort((a, b) => b.addedAt - a.addedAt);
  render();
}

function render() {
  const shown = items.filter((item) => filter === "all" || item.type === filter);
  $("grid").replaceChildren(...shown.map(createCard));
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = items.length
    ? "Nothing here yet."
    : "Your closet is empty. Add your first piece to get started.";
}

function createCard(item) {
  const image = document.createElement("img");
  image.src = item.photo;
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
  $("item-title").textContent = item ? "Edit piece" : "Add a piece";
  $("delete-item").hidden = !item;
  $("save-item").disabled = false;
  $("form-error").textContent = "";
  showColourName();
  showPhoto(item?.photo ?? null);
  $("item-dialog").showModal();
  $("item-dialog").scrollTop = 0;
}

function showPhoto(dataUrl) {
  photo = dataUrl;
  $("photo-preview").hidden = !dataUrl;
  if (dataUrl) $("photo-preview").src = dataUrl;
  $("photo-hint").textContent = dataUrl ? "Change photo" : "Choose or take a photo";
}

function showColourName() {
  $("colour-name").textContent = form.elements.colour.value;
}
$("colours").addEventListener("change", showColourName);

// Shrinks the photo so the closet stays quick and backups stay small.
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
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
      showPhoto(photo);
      $("form-error").textContent = "That photo couldn't be opened. Please try a JPG or PNG.";
    }
  } finally {
    if (request === photoRequest) $("save-item").disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { type, colour, style } = Object.fromEntries(new FormData(form));
  const missing = [
    !photo && "a photo", !type && "a type", !colour && "a colour", !style && "a style",
  ].filter(Boolean);
  if (missing.length) {
    $("form-error").textContent = `Please add ${missing.join(", ")}.`;
    return;
  }

  const item = {
    id: editing?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    photo, type, colour, style,
    addedAt: editing?.addedAt ?? Date.now(),
  };
  $("save-item").disabled = true;
  try {
    await db.save([item]);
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
  if (!confirm("Delete this piece from your closet?")) return;
  try {
    await db.remove(editing.id);
    await refresh();
    $("item-dialog").close();
    toast("Deleted");
  } catch (error) {
    $("form-error").textContent = storageMessage(error);
  }
});

$("add").addEventListener("click", () => openForm());

/* ---------- Backup ---------- */

$("open-backup").addEventListener("click", () => {
  $("backup-message").textContent = "";
  showLastBackup();
  $("backup-dialog").showModal();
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
  const text = JSON.stringify({ app: "outfit-app", version: 1, exportedAt, items });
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
  $("backup-message").textContent = `Backup made: ${pieces(items.length)}. Check that the file is where you want it.`;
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
    $("backup-message").textContent = `Restored ${pieces(restored.length)}.`;
  } catch (error) {
    $("backup-message").textContent = storageMessage(error);
  }
});

function readBackup(text) {
  const backup = JSON.parse(text);
  if (backup.app !== "outfit-app" || backup.version !== 1 || !backup.items.every(isValidItem)) {
    throw new Error("Not a closet backup");
  }
  return backup.items.map(({ id, photo, type, colour, style, addedAt }) =>
    ({ id, photo, type, colour, style, addedAt }));
}

function isValidItem(item) {
  return typeof item.id === "string"
    && typeof item.photo === "string" && item.photo.startsWith("data:image/")
    && Object.hasOwn(TYPES, item.type)
    && Object.hasOwn(COLOURS, item.colour)
    && Object.hasOwn(STYLES, item.style)
    && Number.isFinite(item.addedAt);
}

/* ---------- Shared ---------- */

const pieces = (count) => `${count} ${count === 1 ? "piece" : "pieces"}`;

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

refresh().catch(() => {
  $("empty").hidden = false;
  $("empty").textContent = "Your closet couldn't be opened. Private browsing can block storage; try a normal window.";
});
