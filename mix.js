const PLURALS = { top: "tops", bottom: "bottoms", shoes: "shoes" };
const ROW_TYPES = Object.keys(TYPES);

const rows = {}; // one per type: its elements, pieces and scrolling state
const chosen = { top: null, bottom: null, shoes: null }; // ids of the pieces in view
let activeType = "top"; // the row the arrow keys move

const lookId = (look) => ROW_TYPES.map((type) => look[type]).join("|");
const looksUsing = (itemId) => looks.filter((look) => ROW_TYPES.some((type) => look[type] === itemId));
const describe = (item) => item.description || `${item.colour} ${item.style} ${item.type}`;

/* ---------- Mix & match ---------- */

for (const type of ROW_TYPES) {
  const track = document.createElement("div");
  track.className = "track";
  track.tabIndex = 0;
  track.setAttribute("role", "group");

  const empty = document.createElement("p");
  empty.className = "empty";
  const link = document.createElement("a");
  link.href = "#closet";
  link.textContent = "Add some in your closet";
  empty.append(`No ${PLURALS[type]} yet. `, link);

  const previous = createArrow("previous", "‹", type, -1);
  const next = createArrow("next", "›", type, 1);
  const element = document.createElement("div");
  element.className = "row";
  element.append(track, empty, previous, next);
  $("rows").append(element);

  const row = { track, empty, previous, next, pieces: [], width: 0, moving: false };
  rows[type] = row;

  // The browser does the swiping; this notices which piece ended up in the middle.
  track.addEventListener("scroll", () => {
    if (!row.pieces.length || !row.width || track.clientWidth !== row.width) return;
    const position = track.scrollLeft / slideWidth(row);
    if (row.moving) {
      // An arrow is sliding to a piece that is already chosen.
      if (Math.abs(position - chosenIndex(type)) < 0.02) row.moving = false;
      return;
    }
    const index = Math.min(row.pieces.length - 1, Math.max(0, Math.round(position)));
    if (row.pieces[index].id === chosen[type]) return;
    chosen[type] = row.pieces[index].id;
    updateMix();
  });
  for (const name of ["pointerdown", "wheel"]) {
    track.addEventListener(name, () => { row.moving = false; }, { passive: true });
  }
  element.addEventListener("focusin", () => { activeType = type; });

  // Keeps the same piece in the middle when the page opens or the screen turns.
  new ResizeObserver(() => {
    row.width = track.clientWidth;
    centre(type);
  }).observe(track);
}

function createArrow(name, symbol, type, step) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `arrow ${name}`;
  button.textContent = symbol;
  button.setAttribute("aria-label", `${name === "next" ? "Next" : "Previous"} ${type}`);
  button.addEventListener("click", () => {
    activeType = type;
    move(type, step);
  });
  return button;
}

const slideWidth = (row) => row.track.firstElementChild.getBoundingClientRect().width;
const chosenIndex = (type) => rows[type].pieces.findIndex((item) => item.id === chosen[type]);

function centre(type, smooth = false) {
  const row = rows[type];
  if (!row.pieces.length || !row.width) return;
  row.moving = smooth;
  row.track.scrollTo({
    left: chosenIndex(type) * slideWidth(row),
    behavior: smooth ? "smooth" : "instant",
  });
}

function move(type, step) {
  const piece = rows[type].pieces[chosenIndex(type) + step];
  if (!piece) return;
  chosen[type] = piece.id;
  updateMix();
  centre(type, !matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function renderMix() {
  for (const type of ROW_TYPES) {
    const row = rows[type];
    row.pieces = items.filter((item) => item.type === type);
    if (chosenIndex(type) < 0) chosen[type] = row.pieces[0]?.id ?? null;
    row.track.replaceChildren(...row.pieces.map((item) => {
      const slide = document.createElement("div");
      slide.className = "slide";
      slide.append(createPhoto(item));
      return slide;
    }));
    row.track.hidden = !row.pieces.length;
    row.empty.hidden = row.pieces.length > 0;
    centre(type);
  }
  updateMix();
}

function createPhoto(item) {
  const image = document.createElement("img");
  image.src = item.photo;
  image.alt = describe(item);
  image.draggable = false;
  return image;
}

// Refreshes everything that depends on which pieces are chosen.
function updateMix() {
  for (const type of ROW_TYPES) {
    const { track, pieces, previous, next } = rows[type];
    const index = chosenIndex(type);
    [...track.children].forEach((slide, i) => slide.classList.toggle("current", i === index));
    previous.hidden = next.hidden = pieces.length < 2;
    previous.disabled = index <= 0;
    next.disabled = index >= pieces.length - 1;
    if (pieces.length) {
      track.setAttribute("aria-label", `${PLURALS[type]}, ${index + 1} of ${pieces.length}: ${describe(pieces[index])}`);
    }
  }
  const saved = looks.some((look) => look.id === lookId(chosen));
  $("heart").disabled = ROW_TYPES.some((type) => !chosen[type]);
  $("heart").setAttribute("aria-pressed", saved);
  $("heart-text").textContent = saved ? "Saved" : "Save look";
}

let savingLook = false;
$("heart").addEventListener("click", async () => {
  if (savingLook) return;
  savingLook = true;
  const look = { id: lookId(chosen), ...chosen, addedAt: Date.now() };
  const saved = looks.some(({ id }) => id === look.id);
  try {
    if (saved) await db.remove({ looks: [look.id] });
    else await db.save({ looks: [look] });
    looks = saved ? looks.filter(({ id }) => id !== look.id) : [look, ...looks];
    updateMix();
    renderLooks();
    toast(saved ? "Removed from saved looks" : "Look saved");
    if (!saved) burstHearts();
  } catch (error) {
    toast(storageMessage(error));
  } finally {
    savingLook = false;
  }
});

// Decoration only. The hearts spread sideways from the button, behind the clothes.
function burstHearts() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const burst = document.createElement("span");
  burst.className = "burst";
  burst.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 14; i++) {
    const heart = document.createElement("i");
    const side = i % 2 ? 1 : -1;
    heart.style.setProperty("--x", `${side * (60 + Math.random() * 90)}px`);
    heart.style.setProperty("--y", `${-30 + Math.random() * 50}px`);
    heart.style.setProperty("--turn", `${-40 + Math.random() * 80}deg`);
    heart.style.setProperty("--size", `${14 + Math.random() * 14}px`);
    burst.append(heart);
  }
  $("heart").append(burst);
  setTimeout(() => burst.remove(), 900);
}

// Left and right change the piece; up and down change the row.
document.addEventListener("keydown", (event) => {
  if (page !== "mix" || document.querySelector("dialog[open]")) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const sideways = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const upDown = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  if (!sideways && !upDown) return;
  event.preventDefault();
  if (upDown) {
    activeType = ROW_TYPES[ROW_TYPES.indexOf(activeType) + upDown] ?? activeType;
  } else {
    move(activeType, sideways);
  }
  rows[activeType].track.focus();
});

/* ---------- Saved looks ---------- */

function renderLooks() {
  $("looks-grid").replaceChildren(...looks.map(createLook));
  $("looks-empty").hidden = looks.length > 0;
}

function createLook(look) {
  const pieces = ROW_TYPES.map((type) => items.find((item) => item.id === look[type])).filter(Boolean);
  const name = pieces.map(describe).join(", ");

  const card = document.createElement("button");
  card.type = "button";
  card.className = "card";
  card.setAttribute("aria-label", `Open look: ${name}`);
  card.append(...pieces.map(createPhoto));
  card.addEventListener("click", () => {
    for (const type of ROW_TYPES) chosen[type] = look[type];
    renderMix();
    location.hash = "mix";
  });

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove-look";
  remove.setAttribute("aria-label", `Remove look: ${name}`);
  remove.append($("heart").querySelector("svg").cloneNode(true));
  remove.addEventListener("click", async () => {
    if (!confirm("Remove this saved look? The pieces stay in your closet.")) return;
    try {
      await db.remove({ looks: [look.id] });
      looks = looks.filter(({ id }) => id !== look.id);
      renderLooks();
      updateMix();
      toast("Look removed");
    } catch (error) {
      toast(storageMessage(error));
    }
  });

  const entry = document.createElement("li");
  entry.className = "look";
  entry.append(card, remove);
  return entry;
}
