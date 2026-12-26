const TYPES = { top: "Top", bottom: "Bottom", shoes: "Shoes" };
const OCCASIONS = { office: "Office", casual: "Casual", "going-out": "Going out" }; // plus the categories in Saved looks
const OLD_STYLES = { casual: "casual", dressy: "going-out" }; // what Style became
const SEASONS = ["all year", "spring", "summer", "autumn", "winter"];
const DESCRIPTION_MAX = 120;
const PIECE_NAME_MAX = 40;
const NAME_MAX = 24; // names of looks and categories
const COLOURS = {
  white: "#ffffff", cream: "#f6ecd6", beige: "#d9c3a5", brown: "#8a6248",
  grey: "#a9a9ae", black: "#2b2a2e", red: "#c94f55", burgundy: "#74223a", pink: "#f0b3c4",
  orange: "#eda46c", yellow: "#f3d97c", green: "#8fb58c", blue: "#8db4dc",
  navy: "#34466b", purple: "#ab91cc",
  teal: "#2f8584", khaki: "#8a8455", "hot pink": "#e5408f",
  gold: "linear-gradient(135deg, #a87b22, #f6e3a1 45%, #c79a3a 60%, #a87b22)",
  silver: "linear-gradient(135deg, #8d9097, #f7f8fa 45%, #b4b7be 60%, #8d9097)",
  multicolour: "conic-gradient(#f0b3c4, #f3d97c, #8fb58c, #8db4dc, #ab91cc, #f0b3c4)",
};
const PHOTO_MAX_SIDE = 1000;
const LAST_BACKUP_KEY = "outfit-app-last-backup";

const $ = (id) => document.getElementById(id);
const form = $("item-form");

let items = [];
let looks = []; // saved outfits: { id, top, bottom, shoes, name, categories, addedAt }, holding item and category ids
let filter = "all";
let editing = null; // the item being edited, or null when adding
let photo = null; // the original photo in the form
let cutout = null; // its cut-out sticker, if it has one
let draft = null; // the waiting photo in the form when adding several (several.js): { id, photo, number, total }
let cutoutMask = null; // which parts of the photo the cut-out keeps (adjust.js)
let photoRequest = 0;

/* ---------- Pages ---------- */

const PAGES = { closet: "Emma's closet", mix: "Mix & match", looks: "Saved looks", "all-looks": "All looks", message: "Messages", settings: "Settings", "my-phone": "My phone" };
let page = "mix"; // the page that opens first

// The page is in the address (#mix), so the phone's back button works.
function showPage() {
  endFit();
  const asked = location.hash.slice(1);
  page = Object.hasOwn(PAGES, asked) ? asked : "mix";
  if (page === "message") renderMessages();
  if (page === "my-phone") renderMyPhone();
  if (page === "settings") {
    $("backup-message").textContent = "";
    drawDots($("settings-title"), "SETTINGS");
    showLastBackup();
    showStorage();
  }
  for (const name of Object.keys(PAGES)) $(`page-${name}`).hidden = name !== page;
  for (const link of document.querySelectorAll("nav a, header a")) {
    if (link.hash === `#${{ "all-looks": "looks", "my-phone": "settings" }[page] ?? page}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.body.dataset.page = page;
  document.title = PAGES[page];
  document.querySelector("main").scrollTop = 0; // it only scrolls on a phone held sideways
}
addEventListener("hashchange", showPage);

/* ---------- Closet ---------- */

async function refresh() {
  const newestFirst = (a, b) => b.addedAt - a.addedAt;
  const saved = await db.load();
  items = saved.items.map(upgradeItem).sort(newestFirst);
  looks = saved.looks.map((look) => ({ name: "", categories: [], ...look })).sort(newestFirst); // older looks had neither
  categories = saved.categories.sort((a, b) => a.order - b.order);
  render();
  renderMix();
  renderLooks();
  showUnread();
  showCarryOn();
  showReminder();
}

// Pieces from before had one colour, one season and a style. They are read as the new kind here, and stored that way
// the next time they are saved.
function upgradeItem({ colour, style, season, ...item }) {
  return {
    ...item,
    colours: item.colours ?? (colour ? [colour] : []),
    seasons: item.seasons ?? [season ?? "all year"],
    occasions: item.occasions ?? (style ? [OLD_STYLES[style]] : []),
  };
}

/* Occasions are the three above and the categories in Saved looks, by id. A category can be renamed, or deleted and
   made again with the same name, so always go through these. */
function occasionList() {
  const own = categories.map(({ id, name }) => ({ id, name }));
  const missing = Object.entries(OCCASIONS).map(([id, name]) => ({ id, name }))
    .filter(({ id, name }) => !own.some((other) => other.id === id || other.name.toLowerCase() === name.toLowerCase()));
  return [...missing, ...own];
}
function occasionsOf(item) {
  const list = occasionList();
  return list.filter(({ id, name }) => item.occasions.some((chosen) =>
    chosen === id || (!list.some((other) => other.id === chosen) && OCCASIONS[chosen]?.toLowerCase() === name.toLowerCase())));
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

// Every word has to be found somewhere: "black office top" or "summer skirt".
function matches(item, words) {
  if (!words.length) return true;
  const text = [item.name, automaticName(item), item.description, ...item.colours, TYPES[item.type], PLURALS[item.type], ...item.seasons, ...occasionsOf(item).map(({ name }) => name)]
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

// Pictures are added as their place comes near, and taken away again when it is far off, so a big closet
// doesn't fill the phone's memory. `fill` puts the picture in the [data-picture] inside each watched entry.
function watchPictures(root, fill) {
  return new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const holder = target.querySelector("[data-picture]");
      if (!isIntersecting) holder.replaceChildren();
      else if (!holder.firstChild) fill(holder, target.dataset.id);
    }
  }, { root, rootMargin: "100% 0px" });
}

const nearby = watchPictures($("wall"), (arch, id) => {
  const item = items.find((other) => other.id === id);
  if (!item) return;
  const image = createPicture(item);
  image.alt = "";
  arch.append(image);
  fit(arch).finally(() => image.classList.add("ready"));
});

// The picture to show for a piece: its cut-out, unless they prefer the original.
function createPicture(item) {
  const image = document.createElement("img");
  const sticker = Boolean(item.cutout) && item.show !== "original";
  image.src = sticker ? item.cutout : item.photo;
  image.classList.toggle("sticker", sticker);
  image.draggable = false;
  return image;
}

// Small dots with a piece's colours, the main one first.
function createTints(colours) {
  const tints = document.createElement("span");
  tints.className = "tints";
  for (const colour of colours) {
    const dot = document.createElement("i");
    dot.style.background = COLOURS[colour];
    tints.append(dot);
  }
  return tints;
}

function createNiche(item) {
  const arch = document.createElement("span");
  arch.className = "arch";
  arch.dataset.picture = "";
  const shelf = document.createElement("i");
  shelf.className = "shelf";
  const caption = document.createElement("span");
  caption.className = "caption";
  caption.append(createTints(item.colours), item.name || automaticName(item));

  const button = document.createElement("button");
  button.type = "button";
  button.className = "niche";
  button.setAttribute("aria-label", `Edit ${item.name || item.description || automaticName(item)}, ${item.colours.join(" and ") || "no colour yet"}`);
  button.append(arch, shelf, caption);
  if (missesYou(item)) {
    const sign = document.createElement("span");
    sign.className = "miss-me";
    const dots = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawDots(dots, "MISS ME?");
    sign.append(dots);
    button.append(sign);
    button.setAttribute("aria-label", `${button.getAttribute("aria-label")}. Misses you`);
  }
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
  input.type = "checkbox";
  input.value = name;
  input.setAttribute("aria-label", name);
  const swatch = document.createElement("span");
  swatch.style.background = background;
  const label = document.createElement("label");
  label.title = name;
  label.append(input, swatch);
  $("colours").append(label);
}

let pickedColours = []; // in the order they were picked: the first is the main colour
let coloursByHand = false; // suggestions never replace colours someone chose

function setColours(colours, byHand) {
  pickedColours = [...colours];
  coloursByHand = byHand;
  $("colour-note").textContent = "";
  showColours();
}

function showColours() {
  for (const input of $("colours").querySelectorAll("input")) input.checked = pickedColours.includes(input.value);
  $("colour-name").textContent = pickedColours.join(", ");
  $("main-colour").hidden = pickedColours.length < 2;
  $("main-colours").replaceChildren(...pickedColours.map((colour, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.append(createTints([colour]), colour);
    button.setAttribute("aria-pressed", index === 0);
    button.addEventListener("click", () => {
      setColours([colour, ...pickedColours.filter((other) => other !== colour)], true);
      $("main-colours").firstChild.focus();
    });
    return button;
  }));
}

$("colours").addEventListener("change", ({ target }) => {
  setColours(target.checked ? [...pickedColours, target.value] : pickedColours.filter((colour) => colour !== target.value), true);
});

async function suggestColours() {
  const piece = { photo, cutout, mask: cutoutMask };
  let colours = [];
  try {
    colours = await findColours(piece);
  } catch (error) {
    console.warn("No colours found", error);
  }
  if (piece.cutout !== cutout || piece.photo !== photo || coloursByHand) return;
  setColours(colours, false);
  $("colour-note").textContent = colours.length ? "Suggested from the cut-out. Tap to change them." : "";
}
$("suggest-colours").addEventListener("click", () => {
  coloursByHand = false;
  suggestColours();
});

/* All year clears the other seasons, and a season clears All year. */
const seasonInputs = [...document.getElementsByName("season")];
function setSeasons(seasons) {
  for (const input of seasonInputs) input.checked = seasons.includes(input.value);
  if (!seasonInputs.some((input) => input.checked)) seasonInputs[0].checked = true; // all year
}
const pickedSeasons = () => seasonInputs.filter((input) => input.checked).map((input) => input.value);
$("seasons").addEventListener("change", ({ target }) => {
  setSeasons(target.value === "all year" ? ["all year"] : pickedSeasons().filter((season) => season !== "all year"));
});

function setOccasions(ids) {
  $("occasions").replaceChildren(...occasionList().map(({ id, name }) => {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "occasion";
    input.value = id;
    input.checked = ids.includes(id);
    const text = document.createElement("span");
    text.textContent = name;
    const label = document.createElement("label");
    label.append(input, text);
    return label;
  }));
}
const pickedOccasions = () => [...$("occasions").querySelectorAll("input:checked")].map((input) => input.value);

// What is chosen under More details, so it can stay closed.
function showDetails() {
  const names = occasionList().filter(({ id }) => pickedOccasions().includes(id)).map(({ name }) => name);
  $("more-summary").textContent = [form.elements.name.value.trim(), ...pickedSeasons().map(capital), ...names].filter(Boolean).join(", ");
}
$("more-details").addEventListener("input", showDetails);
$("more-details").addEventListener("change", showDetails);

// waiting: the photo to add when going through several.
function openForm(item = null, waiting = null) {
  editing = item;
  draft = waiting;
  photoRequest++; // ignore any photo still loading from last time
  form.reset();
  if (item) form.elements.type.value = item.type;
  setColours(item?.colours ?? [], Boolean(item?.colours.length));
  setSeasons(item?.seasons ?? ["all year"]);
  setOccasions(item ? occasionsOf(item).map(({ id }) => id) : []);
  form.elements.name.value = item?.name ?? ""; // older pieces have no name or description
  form.elements.description.value = item?.description ?? "";
  $("more-details").open = false;
  showDetails();
  $("item-title").textContent = item ? "Edit piece" : "Add a piece";
  $("photo-count").textContent = waiting ? `${waiting.number} of ${waiting.total}` : "";
  $("save-item").textContent = waiting && waiting.number < waiting.total ? "Save and next" : "Save";
  $("skip-photo").hidden = !waiting;
  $("cancel-item").textContent = waiting ? "Later" : "Cancel";
  $("photo-input").multiple = !item && !waiting;
  $("delete-item").hidden = $("worn-row").hidden = !item;
  updateWorn();
  $("save-item").disabled = false;
  $("form-error").textContent = "";
  showPhoto(item?.photo ?? waiting?.photo ?? null, item?.cutout ?? null, item?.show, item?.mask);
  if ($("item-dialog").open) $("item-title").focus(); // the next of several
  else $("item-dialog").showModal();
  $("item-scroll").scrollTop = 0;
  if (waiting) warnSamePhoto();
}

function showPhoto(dataUrl, sticker = null, show = "cutout", mask = null) {
  photo = dataUrl;
  cutout = sticker;
  cutoutMask = mask;
  $("cutout-note").textContent = "";
  $("photo-preview").hidden = !dataUrl;
  $("cutout-tools").hidden = !dataUrl;
  $("show-choice").hidden = !sticker;
  $("make-cutout").textContent = sticker ? "Redo the cut-out" : "Make a cut-out";
  form.elements.show.value = sticker ? show : "original";
  showChosenPicture();
  $("photo-hint").textContent = dataUrl ? "Change photo" : "Choose or take photos";
  $("photo-tip").hidden = Boolean(dataUrl);
  $("same-photo").hidden = true;
  $("suggest-colours").hidden = !sticker;
  if (!coloursByHand) {
    if (sticker) suggestColours();
    else setColours([], false);
  }
  resetTagging();
}

function showChosenPicture() {
  if (photo) $("photo-preview").src = form.elements.show.value === "cutout" ? cutout : photo;
}
$("show-choice").addEventListener("change", showChosenPicture);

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
    const small = canvas.toDataURL("image/jpeg", quality);
    if (!small.startsWith("data:image/jpeg")) throw new Error("Out of memory"); // never save an empty picture
    return small;
  } finally {
    URL.revokeObjectURL(url);
  }
}

$("photo-input").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  event.target.value = ""; // lets the same photo be picked again
  if (files.length > 1) return addSeveral(files);
  const [file] = files;
  if (!file) return;
  const request = ++photoRequest;
  $("form-error").textContent = "";
  $("photo-hint").textContent = "Loading photo…";
  $("save-item").disabled = true;
  try {
    const dataUrl = await shrinkPhoto(file);
    if (request === photoRequest) {
      showPhoto(dataUrl);
      warnSamePhoto();
      if (draft) joinLine(draft.id);
    }
  } catch {
    if (request === photoRequest) {
      showPhoto(photo, cutout, form.elements.show.value, cutoutMask);
      $("form-error").textContent = "That photo couldn't be opened. Please try a JPG or PNG.";
    }
  } finally {
    if (request === photoRequest) $("save-item").disabled = false;
  }
});

let savingItem = Promise.resolve(); // the save in progress, if any

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!$("save-item").disabled) savingItem = saveItem(); // Enter can submit too
});

async function saveItem() {
  const { type, name, description, show } = Object.fromEntries(new FormData(form));
  const missing = [!photo && "a photo", !type && "a type"].filter(Boolean);
  if (missing.length) {
    $("form-error").textContent = `Please add ${missing.join(" and ")}.`;
    return;
  }
  if (editing && editing.type !== type && looksUsing(editing.id).length) {
    $("form-error").textContent = "This piece is in a saved look, so its type can't change. Remove the look first.";
    return;
  }

  const item = {
    id: editing?.id ?? draft?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    photo, cutout, mask: cutoutMask, show, type,
    colours: pickedColours, seasons: pickedSeasons(), occasions: pickedOccasions(),
    name: name.trim(),
    description: description.trim(),
    worn: editing?.worn ?? [],
    fit: editing?.photo === photo ? editing.fit ?? null : null, // set in Mix & match; a new photo starts afresh
    addedAt: editing?.addedAt ?? Date.now(),
  };
  $("save-item").disabled = true;
  try {
    await db.save({ items: [item] });
    askToKeep();
    if (draft) await extra.remove("waiting", [draft.id]).catch(() => {}); // it is in the closet now, so waitingIds() drops it anyway
    await refresh();
    if (draft) await openNext();
    else {
      $("item-dialog").close();
      toast("Saved");
    }
  } catch (error) {
    $("form-error").textContent = storageMessage(error);
  } finally {
    $("save-item").disabled = false;
  }
}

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

function showLastBackup() {
  const saved = localStorage.getItem(LAST_BACKUP_KEY);
  const day = saved && dayOf(new Date(saved));
  const pieces = piecesSinceBackup();
  $("last-backup").textContent = (!saved ? "Not saved yet" : day === todayIs() ? "Last saved today"
    : `Last saved ${new Date(saved).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`)
    + (saved && pieces ? `, ${count(pieces, "new piece")} since` : "");
}

$("save-backup").addEventListener("click", async () => { $("backup-message").textContent = await makeBackup(); });

// Returns what to tell them.
async function makeBackup() {
  if (!items.length) return "There is nothing to back up yet.";
  const exportedAt = new Date().toISOString();
  const text = JSON.stringify({ app: "outfit-app", version: 4, exportedAt, items, looks, categories, messages, settings: { ...allSwitches(), ...myPhone() } });
  const file = new File([text], `closet-backup-${exportedAt.slice(0, 10)}.json`, { type: "application/json" });
  try {
    // Phones that support it get the share sheet (Files, Drive…); everything else downloads.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      download(file);
    }
  } catch (error) {
    if (error.name === "AbortError") return "Backup cancelled.";
    download(file);
  }
  keepSetting(LAST_BACKUP_KEY, exportedAt);
  localStorage.removeItem(BACKUP_LATER_KEY);
  showLastBackup();
  showReminder();
  return `Backup made: ${contents({ items, looks })}. Check that the file is where you want it.`;
}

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
    const fresh = !items.length && !localStorage.getItem(LAST_BACKUP_KEY);
    await db.save(mergeBackup(restored));
    askToKeep();
    // On a new phone, everything here is in that file, so that was the last backup.
    if (fresh && Date.parse(restored.exportedAt)) keepSetting(LAST_BACKUP_KEY, restored.exportedAt);
    await refresh();
    showLastBackup();
    showStorage();
    restoreMessages(restored.messages);
    restoreSwitches(restored.settings);
    choosePhone(restored.settings?.case, restored.settings?.charm);
    $("backup-message").textContent = `Restored ${contents(restored)}.`;
  } catch (error) {
    $("backup-message").textContent = storageMessage(error);
  }
});

function readBackup(text) {
  const backup = JSON.parse(text);
  if (backup.app !== "outfit-app" || ![1, 2, 3, 4].includes(backup.version) || !backup.items.every(isValidItem)) {
    throw new Error("Not a closet backup");
  }
  const backupLooks = backup.version === 1 ? [] : backup.looks; // version 1 had no looks
  const ids = new Set(backup.items.map((item) => item.id));
  if (!backupLooks.every((look) => isValidLook(look, ids))) throw new Error("Broken look");
  const backupCategories = backup.version < 3 ? [] : backup.categories; // added in version 3
  if (!backupCategories.every(isValidCategory)) throw new Error("Broken category");
  const backupMessages = backup.messages ?? []; // added later
  if (!backupMessages.every(isValidMessage)) throw new Error("Broken message");
  return {
    exportedAt: backup.exportedAt,
    items: backup.items.map(({ id, photo, type, colour, style, season, colours, seasons, occasions, addedAt, name, worn = [], fit, description = "", cutout = null, mask = null, show = "original" }) =>
      ({ id, photo, cutout, mask, show, type, ...(colours ? { colours, seasons, occasions } : { colour, style, season }), name: name?.slice(0, PIECE_NAME_MAX), description: description.slice(0, DESCRIPTION_MAX), worn, fit, addedAt })),
    looks: backupLooks.map(({ top, bottom, shoes, addedAt, name = "", categories: groups = [] }) =>
      ({ id: lookId({ top, bottom, shoes }), top, bottom, shoes, name: name.slice(0, NAME_MAX), categories: groups, addedAt })),
    categories: backupCategories.map(({ id, name, order, keys }) => ({ id, name: name.slice(0, NAME_MAX), order, keys: keys.slice(0, 9) })),
    messages: backupMessages.map(({ day, item, name, text, line, answer = null }) => ({ day, item, name, text, line, answer })),
    settings: backup.settings,
  };
}

const isDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day) && !isNaN(Date.parse(day));

function isValidLook(look, ids) {
  return Object.keys(TYPES).every((type) => ids.has(look[type])) && Number.isFinite(look.addedAt)
    && (look.name === undefined || typeof look.name === "string")
    && (look.categories === undefined || (Array.isArray(look.categories) && look.categories.every((id) => typeof id === "string")));
}

function isValidCategory({ id, name, order, keys }) {
  return typeof id === "string" && typeof name === "string" && name.trim() !== "" && Number.isFinite(order)
    && Array.isArray(keys) && keys.every((key) => key === null || typeof key === "string");
}

// Fits a backup into what is already here. Nothing here is lost: looks keep their extra categories, and when both
// want the same speed dial key, the backup gets it and the other look moves to a free one.
function mergeBackup(restored) {
  const sameName = (a, b) => a.name.toLowerCase() === b.name.toLowerCase();
  const newIds = {}; // a category made on another device can have the same name but another id
  let order = Math.max(-1, ...categories.map((category) => category.order));
  const merged = restored.categories.map((category) => {
    const own = findCategory(category.id) ?? categories.find((other) => sameName(other, category));
    newIds[category.id] = own?.id ?? category.id;
    const keys = KEYS.map((key) => category.keys[key] ?? null);
    const moved = (own?.keys ?? []).map((id, key) => ({ id, key }))
      .filter(({ id }) => id && !keys.includes(id) && findLook(id)?.categories.includes(own.id));
    for (const { id, key } of moved) {
      const place = keys[key] ? keys.indexOf(null) : key;
      if (place >= 0) keys[place] = id;
    }
    return { id: newIds[category.id], name: category.name, order: own?.order ?? ++order, keys };
  });
  // Older backups know one colour, season and style. When a piece here still has those, it may have more by now: keep them.
  const withTags = (item, own) => {
    const known = upgradeItem(item);
    if (item.colours) return { ...known, occasions: [...new Set(item.occasions.map((id) => newIds[id] ?? id))] };
    for (const tag of ["colours", "seasons", "occasions"]) {
      if (own && known[tag].every((value) => own[tag].includes(value))) known[tag] = own[tag];
    }
    return known;
  };
  return {
    // Older backups have no names, days worn or fits, and must not wipe the ones here.
    items: restored.items.map((item) => {
      const own = items.find(({ id }) => id === item.id);
      return { ...withTags(item, own), name: item.name ?? own?.name ?? "", fit: item.fit !== undefined ? item.fit : own?.fit ?? null, worn: [...new Set([...item.worn, ...(own?.worn ?? [])])].sort() };
    }),
    looks: restored.looks.map((look) => {
      const own = findLook(look.id);
      const groups = look.categories.map((id) => newIds[id] ?? id);
      return { ...look, name: look.name || own?.name || "", categories: [...new Set([...groups, ...(own?.categories ?? [])])] };
    }),
    categories: merged,
  };
}

const isValidFit = ({ x, y, size }) => [x, y].every((move) => Number.isFinite(move) && Math.abs(move) < 20)
  && size >= FIT_SIZES[0] && size <= FIT_SIZES[1];

const hasTags = ({ colours, seasons, occasions }) => [colours, seasons, occasions].every(Array.isArray)
  && colours.every((colour) => Object.hasOwn(COLOURS, colour))
  && seasons.length > 0 && seasons.every((season) => SEASONS.includes(season))
  && occasions.every((id) => typeof id === "string");
// Backups up to version 3. The season came in milestone 4.
const hasOldTags = ({ colour, style, season }) => Object.hasOwn(COLOURS, colour) && Object.hasOwn(OLD_STYLES, style)
  && (season === undefined || SEASONS.includes(season));

function isValidItem(item) {
  return typeof item.id === "string"
    && typeof item.photo === "string" && item.photo.startsWith("data:image/")
    && Object.hasOwn(TYPES, item.type)
    && (item.colours === undefined ? hasOldTags(item) : hasTags(item))
    && (!item.cutout || (typeof item.cutout === "string" && item.cutout.startsWith("data:image/")))
    && (!item.mask || (typeof item.mask === "string" && item.mask.startsWith("data:image/")))
    && (item.show === undefined || ["cutout", "original"].includes(item.show))
    && (item.name === undefined || typeof item.name === "string")
    && (item.worn === undefined || (Array.isArray(item.worn) && item.worn.every(isDay)))
    && (item.fit === undefined || item.fit === null || isValidFit(item.fit))
    && (item.description === undefined || typeof item.description === "string")
    && Number.isFinite(item.addedAt);
}

/* ---------- Shared ---------- */

const count = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const contents = (saved) => `${count(saved.items.length, "piece")} and ${count(saved.looks.length, "saved look")}`;

function storageMessage(error) {
  return isFull(error)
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
  refresh().then(() => {
    if (["#message", "#my-phone"].includes(location.hash)) showPage(); // now that the clothes are loaded
    checkMessages();
    renderCover();
    if (items.length) askToKeep().then(() => { if (page === "settings") showStorage(); });
    if (page === "settings") { showLastBackup(); showStorage(); }
  }, () => {
    location.hash = "closet";
    $("empty").hidden = false;
    $("empty").textContent = "Your closet couldn't be opened. Close any other tabs showing this app and reload. Private browsing can also block storage.";
  });
});
