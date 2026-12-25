// Saved looks: the speed dial, the page with every look, and the dialogs for saving and sorting them.
// A category's `keys` holds up to nine look ids, for keys 1 to 9. A key whose look is gone, or has left the
// category, counts as empty, so deleting a look needs no tidying up.

const KEYS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const ACTIVE_CATEGORY_KEY = "outfit-app-category";

let categories = []; // { id, name, order, keys }
let activeCategory = localStorage.getItem(ACTIVE_CATEGORY_KEY);
let activeKey = 0;
let photosOf = "all"; // the category shown on the All looks page
let editingLook = null; // the saved look being changed in Mix & match
let waitingKey = null; // { category, key }: the empty key a new look is being made for

const findLook = (id) => looks.find((look) => look.id === id);
const findCategory = (id) => categories.find((category) => category.id === id);
const lookNumberOf = (look) => String(looks.length - looks.indexOf(look)).padStart(2, "0"); // the oldest is 01
const lookName = (look) => look.name || `Look ${lookNumberOf(look)}`;
const savedOn = (look) => new Date(look.addedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function lookOnKey(category, key) {
  const look = findLook(category.keys[key]);
  return look?.categories.includes(category.id) ? look : null;
}

/* ---------- Drawing an outfit ---------- */

function createOutfit(look) {
  const outfit = document.createElement("span");
  outfit.className = "outfit";
  const images = [];
  const pieces = [];
  for (const type of ROW_TYPES) {
    const item = items.find(({ id }) => id === look[type]);
    if (!item) continue;
    const piece = document.createElement("span");
    piece.className = `piece ${type}`;
    const image = createPicture(item);
    image.alt = "";
    piece.append(image);
    images.push(image);
    pieces.push(item);
    outfit.append(piece);
  }
  dressOutfit(images, pieces);
  return outfit;
}

const describeLook = (look) => `${lookName(look)}: ${ROW_TYPES
  .map((type) => items.find(({ id }) => id === look[type])).filter(Boolean).map(describe).join(", ")}`;

function makeButton(className, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  if (text) button.textContent = text;
  return button;
}

/* ---------- Speed dial ---------- */

function renderLooks() {
  if (!findCategory(activeCategory)) activeCategory = categories[0]?.id ?? null;
  const category = findCategory(activeCategory);
  const filled = category ? KEYS.filter((key) => lookOnKey(category, key)) : [];
  if (!filled.includes(activeKey)) activeKey = filled[0] ?? -1;
  const look = category && lookOnKey(category, activeKey);

  const left = (category?.name ?? "Saved looks").slice(0, 12);
  drawDots($("dial-title"), left.toUpperCase());
  drawDots($("dial-look"), (look ? `${activeKey + 1} ${lookName(look)}` : count(looks.filter(({ categories: groups }) => groups.includes(activeCategory)).length, "look"))
    .slice(0, 23 - left.length).trim().toUpperCase());

  $("dial-tabs").replaceChildren(...categories.map(({ id, name }) => createTab(name, id === activeCategory, () => {
    activeCategory = id;
    activeKey = 0;
    localStorage.setItem(ACTIVE_CATEGORY_KEY, id);
    renderLooks();
  })));
  $("dial-tabs").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });

  $("dial-screen").replaceChildren();
  $("dial-screen").hidden = !look;
  if (look) {
    $("dial-screen").append(createOutfit(look));
    $("dial-screen").setAttribute("aria-label", `Name and categories of ${describeLook(look)}`);
  }
  $("edit-look").hidden = !look;
  $("dial-empty").hidden = Boolean(look);
  $("dial-empty").textContent = category ? "No looks here yet. Tap an empty key to add one." : "Tap + to add a category.";
  $("dial-keys").replaceChildren(...(category ? KEYS.map((key) => createDialKey(category, key)) : []));
  renderPhotos();
}

function createTab(name, active, choose) {
  const tab = makeButton("key", name);
  tab.setAttribute("aria-pressed", active);
  tab.addEventListener("click", choose);
  return tab;
}

function createDialKey(category, key) {
  const look = lookOnKey(category, key);
  const button = makeButton(look ? "dial-key" : "dial-key vacant");
  const number = document.createElement("b");
  number.textContent = key + 1;
  const name = document.createElement("span");
  name.className = "dial-name";
  name.textContent = look ? lookName(look) : "Add look";
  button.append(number, name);
  if (look) {
    button.append(createOutfit(look));
    button.setAttribute("aria-pressed", key === activeKey);
  }
  button.addEventListener("click", () => pressKey(category, key));
  return button;
}

function pressKey(category, key) {
  if (!lookOnKey(category, key)) return chooseLook(category, key);
  activeKey = key;
  renderLooks();
  $("dial-keys").children[key].focus({ preventScroll: true });
}

// On a laptop, the number keys work as well.
document.addEventListener("keydown", (event) => {
  if (page !== "looks" || document.querySelector("dialog[open]") || event.ctrlKey || event.altKey || event.metaKey) return;
  const category = findCategory(activeCategory);
  if (category && /^[1-9]$/.test(event.key) && lookOnKey(category, event.key - 1)) pressKey(category, event.key - 1);
});

const lookOnScreen = () => lookOnKey(findCategory(activeCategory), activeKey);
$("dial-screen").addEventListener("click", () => openLookForm(lookOnScreen()));
$("edit-look").addEventListener("click", () => editLook(lookOnScreen()));

// Shows a look in Mix & match, ready to change its pieces.
function editLook(look) {
  $("look-dialog").close();
  for (const type of ROW_TYPES) {
    chosen[type] = look[type];
    locked[type] = false;
  }
  earlier.length = 0;
  waitingKey = null;
  editingLook = look;
  clearTimeout(noteTimer); // so the display says EDIT straight away
  noteTimer = null;
  renderMix();
  location.hash = "mix";
}

// Leaving Mix & match ends an edit without changing the saved look.
addEventListener("hashchange", () => {
  if (page === "mix" || (!editingLook && !waitingKey)) return;
  editingLook = waitingKey = null;
  updateMix();
});

/* ---------- Filling an empty key ---------- */

function chooseLook(category, key) {
  const onKeys = KEYS.map((other) => lookOnKey(category, other));
  const others = looks.filter((look) => !onKeys.includes(look));
  const makeNew = () => {
    $("choose-dialog").close();
    editingLook = null;
    waitingKey = { category: category.id, key };
    updateMix();
    location.hash = "mix";
  };
  if (!others.length) return makeNew();

  $("choose-title").textContent = `Key ${key + 1} in ${category.name}`;
  $("choose-new").onclick = makeNew;
  $("choose-list").replaceChildren(...others.map((look) => {
    const button = makeButton("choice");
    const name = document.createElement("span");
    name.textContent = lookName(look);
    button.append(createOutfit(look), name);
    button.addEventListener("click", async () => {
      const updated = { ...look, categories: [...new Set([...look.categories, category.id])] };
      const saved = await saveLook(updated, look, { category: category.id, key });
      if (!saved) return;
      activeKey = key;
      renderLooks();
      $("choose-dialog").close();
    });
    return button;
  }));
  $("choose-dialog").showModal();
}

/* ---------- Saving ---------- */

// Works out every category's keys after `look` is saved in place of `old`.
function placeOnKeys(look, old, wanted) {
  return categories.flatMap((category) => {
    const belongs = look.categories.includes(category.id);
    const keys = KEYS.map((key) => category.keys[key] ?? null);
    let place = old ? keys.indexOf(old.id) : -1;
    if (place < 0) place = keys.indexOf(look.id);
    keys.forEach((id, key) => { if (id === look.id || (old && id === old.id)) keys[key] = null; });
    if (belongs) {
      const free = (key) => !keys[key] || !lookOnKey(category, key);
      if (place < 0 && wanted?.category === category.id && free(wanted.key)) place = wanted.key;
      if (place < 0) place = KEYS.findIndex(free);
      if (place >= 0) keys[place] = look.id; // when all nine are taken, the look is still in the category
    }
    const same = KEYS.every((key) => keys[key] === (category.keys[key] ?? null));
    return same ? [] : [{ ...category, keys }];
  });
}

async function saveLook(look, old = null, wanted = null) {
  const changed = placeOnKeys(look, old, wanted);
  try {
    await db.change({ looks: [look], categories: changed }, { looks: old && old.id !== look.id ? [old.id] : [] });
  } catch (error) {
    toast(storageMessage(error));
    return false;
  }
  looks = [look, ...looks.filter(({ id }) => id !== look.id && id !== old?.id)].sort((a, b) => b.addedAt - a.addedAt);
  categories = categories.map((category) => changed.find(({ id }) => id === category.id) ?? category);
  updateMix();
  renderLooks();
  return true;
}

/* ---------- Name and categories of a look ---------- */

let lookForm = null; // { pieces, old }: old is the saved look this will replace, if any

// With no look given, it saves the outfit now showing in Mix & match.
function openLookForm(look = null) {
  const pieces = look ?? chosen;
  const saved = findLook(lookId(pieces));
  const old = saved ?? editingLook;
  lookForm = { pieces: { top: pieces.top, bottom: pieces.bottom, shoes: pieces.shoes }, old };

  $("look-title").textContent = saved ? "Saved look" : old ? "Change this look" : "Save this look";
  $("look-preview").replaceChildren(createOutfit(pieces));
  $("look-name").value = old?.name ?? "";
  const ticked = old?.categories ?? (waitingKey ? [waitingKey.category] : []);
  $("look-categories").replaceChildren(...categories.map(({ id, name }) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = id;
    input.checked = ticked.includes(id);
    const text = document.createElement("span");
    text.textContent = name;
    label.append(input, text);
    return label;
  }));
  $("look-save").textContent = saved || old ? "Save changes" : "Save";
  $("look-save-new").hidden = Boolean(saved) || !old;
  $("look-edit").hidden = !saved || page === "mix";
  $("look-delete").hidden = $("wore-look").hidden = !saved;
  updateWorn();
  $("look-dialog").showModal();
}

async function submitLookForm(asNew) {
  const { pieces } = lookForm;
  const old = asNew ? null : lookForm.old;
  const look = {
    id: lookId(pieces), ...pieces,
    name: $("look-name").value.trim(),
    categories: [...$("look-categories").querySelectorAll(":checked")].map((input) => input.value),
    addedAt: old?.addedAt ?? Date.now(),
  };
  const wanted = waitingKey;
  $("look-save").disabled = $("look-save-new").disabled = true;
  const saved = await saveLook(look, old, wanted);
  $("look-save").disabled = $("look-save-new").disabled = false;
  if (!saved) return;
  $("look-dialog").close();
  if (page !== "mix") return;

  $("mix-status").textContent = "Look saved";
  const goBack = wanted || editingLook;
  editingLook = waitingKey = null;
  flashDisplay("XOXO");
  updateMix();
  if (!goBack) return;
  // Back to the speed dial, on the key this look is on.
  const home = findCategory([wanted?.category, activeCategory, ...look.categories].find((id) => look.categories.includes(id)));
  if (home) {
    activeCategory = home.id;
    activeKey = home.keys.indexOf(look.id);
    renderLooks();
  }
  setTimeout(() => { if (page === "mix") location.hash = "looks"; }, 1100);
}

$("look-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitLookForm(false);
});
$("look-save-new").addEventListener("click", () => submitLookForm(true));
$("look-edit").addEventListener("click", () => editLook(lookForm.old));
$("look-delete").addEventListener("click", async () => {
  if (!confirm("Delete this look? The pieces stay in your closet.")) return;
  const { id } = lookForm.old;
  try {
    await db.remove({ looks: [id] });
  } catch (error) {
    toast(storageMessage(error));
    return;
  }
  looks = looks.filter((look) => look.id !== id);
  if (editingLook?.id === id) editingLook = null;
  $("look-dialog").close();
  updateMix();
  renderLooks();
  if (page === "mix") flashDisplay("REMOVED");
  else toast("Look deleted");
});

/* ---------- Categories ---------- */

$("open-categories").addEventListener("click", () => {
  $("category-name").value = "";
  $("category-error").textContent = "";
  renderCategories();
  $("categories-dialog").showModal();
});

function renderCategories() {
  $("category-list").replaceChildren(...categories.map((category) => {
    const input = document.createElement("input");
    input.value = category.name;
    input.maxLength = $("category-name").maxLength;
    input.autocomplete = "off";
    input.setAttribute("aria-label", `Rename ${category.name}`);
    input.addEventListener("change", async () => {
      const name = input.value.trim();
      if (name === category.name) return;
      if (!nameIsFree(name, category.id) || !await storeCategory({ ...findCategory(category.id), name })) input.value = category.name;
    });
    const remove = makeButton("button quiet", "Delete");
    remove.setAttribute("aria-label", `Delete ${category.name}`);
    remove.addEventListener("click", () => deleteCategory(category));
    const row = document.createElement("li");
    row.append(input, remove);
    return row;
  }));
}

function nameIsFree(name, ownId = null) {
  const taken = categories.some((category) => category.id !== ownId && category.name.toLowerCase() === name.toLowerCase());
  $("category-error").textContent = !name ? "Please type a name." : taken ? `You already have ${name}.` : "";
  return Boolean(name) && !taken;
}

async function storeCategory(category) {
  try {
    await db.save({ categories: [category] });
  } catch (error) {
    $("category-error").textContent = storageMessage(error);
    return false;
  }
  categories = [...categories.filter(({ id }) => id !== category.id), category].sort((a, b) => a.order - b.order);
  renderCategories();
  renderLooks();
  return true;
}

$("category-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = $("category-name").value.trim();
  if (!nameIsFree(name)) return;
  const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  activeCategory = id;
  localStorage.setItem(ACTIVE_CATEGORY_KEY, id);
  const order = Math.max(-1, ...categories.map((category) => category.order)) + 1;
  if (await storeCategory({ id, name, order, keys: [] })) $("categories-dialog").close();
});

// The looks in it are kept: they only stop being in this category.
async function deleteCategory(category) {
  if (!confirm(`Delete ${category.name}? Its looks are kept, and you can find them in All looks. ${Object.hasOwn(OCCASIONS, category.id) ? "" : "Pieces no longer show it as an occasion."}`.trim())) return;
  const changed = looks.filter((look) => look.categories.includes(category.id))
    .map((look) => ({ ...look, categories: look.categories.filter((id) => id !== category.id) }));
  try {
    await db.change({ looks: changed }, { categories: [category.id] });
  } catch (error) {
    $("category-error").textContent = storageMessage(error);
    return;
  }
  looks = looks.map((look) => changed.find(({ id }) => id === look.id) ?? look);
  categories = categories.filter(({ id }) => id !== category.id);
  renderCategories();
  renderLooks();
}

/* ---------- All looks: instant photos ---------- */

const photosNearby = watchPictures($("photo-wall"), (holder, id) => {
  const look = findLook(id);
  if (look) holder.append(createOutfit(look));
});

function renderPhotos() {
  if (!findCategory(photosOf)) photosOf = "all";
  const shown = looks.filter((look) => photosOf === "all" || look.categories.includes(photosOf));
  const choose = (id) => () => {
    photosOf = id;
    renderPhotos();
    $("photo-wall").scrollTop = 0;
  };
  $("photo-tabs").replaceChildren(createTab("All", photosOf === "all", choose("all")),
    ...categories.map(({ id, name }) => createTab(name, photosOf === id, choose(id))));
  drawDots($("photos-title"), (findCategory(photosOf)?.name ?? "All looks").slice(0, 13).toUpperCase());
  drawDots($("photos-count"), count(shown.length, "look").toUpperCase());

  photosNearby.disconnect();
  const photos = shown.map(createInstantPhoto);
  $("photos").replaceChildren(...photos);
  for (const entry of photos) photosNearby.observe(entry);
  $("photos-empty").hidden = shown.length > 0;
  $("photos-empty").textContent = looks.length ? "No looks in this category yet."
    : "No saved looks yet. Find an outfit you love in Mix & match and tap Save.";
}

function createInstantPhoto(look) {
  const picture = document.createElement("span");
  picture.className = "photo-picture";
  picture.dataset.picture = "";
  const name = document.createElement("b");
  name.textContent = lookName(look);
  const date = document.createElement("small");
  date.textContent = savedOn(look);
  const button = makeButton("instant-photo");
  button.setAttribute("aria-label", `${describeLook(look)}. Saved ${savedOn(look)}`);
  // The tilt comes from the look itself, so a photo always hangs the same way.
  const seed = [...look.id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7);
  button.style.setProperty("--tilt", `${(seed % 2 ? 1 : -1) * (1.2 + seed % 5 * 0.5)}deg`);
  button.style.setProperty("--drop", `${seed % 7 * 2}px`);
  button.append(picture, name, date);
  button.addEventListener("click", () => openLookForm(findLook(look.id)));
  const entry = document.createElement("li");
  entry.dataset.id = look.id;
  entry.append(button);
  return entry;
}
