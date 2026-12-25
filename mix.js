const PLURALS = { top: "tops", bottom: "bottoms", shoes: "shoes" };
const ROW_TYPES = Object.keys(TYPES);

const rows = {}; // one per type: its elements, pieces and scrolling state
const chosen = { top: null, bottom: null, shoes: null }; // ids of the pieces in view
const locked = { top: false, bottom: false, shoes: false }; // locked pieces stay put
let activeType = "top"; // the row the arrow keys move

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const lookId = (look) => ROW_TYPES.map((type) => look[type]).join("|");
const looksUsing = (itemId) => looks.filter((look) => ROW_TYPES.some((type) => look[type] === itemId));

// A short word for a piece, such as "jeans" or "heels", taken from its name or description when they have one.
const PIECE_WORDS = {
  top: ["t-shirt", "tee", "shirt", "blouse", "jumper", "sweater", "cardigan", "hoodie", "jacket", "blazer", "coat", "vest", "cami", "corset", "bodysuit", "polo", "dress"],
  bottom: ["jeans", "skirt", "shorts", "trousers", "leggings", "joggers", "chinos", "culottes", "pants"],
  shoes: ["heels", "boots", "trainers", "sneakers", "sandals", "flats", "loafers", "pumps", "mules", "ballerinas", "slippers"],
};
function pieceName(item, type = item.type) {
  const words = `${item?.name ?? ""} ${item?.description ?? ""}`.toLowerCase().match(/[a-z-]+/g) ?? [];
  return PIECE_WORDS[type].find((word) => words.includes(word)) ?? type;
}
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const automaticName = (item) => capital([item.colours[0], pieceName(item)].filter(Boolean).join(" ")); // for pieces without a name
const describe = (item) => item.name || item.description || [item.colours.join(" and "), item.type].filter(Boolean).join(" ");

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

  const previous = createArrow("previous", "M15 5 8 12l7 7", type, -1);
  const next = createArrow("next", "m9 5 7 7-7 7", type, 1);
  const element = document.createElement("div");
  element.className = `row ${type}`;
  element.append(track, empty, previous, next);
  $("rows").append(element);

  const row = { track, empty, previous, next, pieces: [], width: 0, moving: false, target: 0, touched: false };
  rows[type] = row;

  // The browser does the swiping; this notices which piece ended up in the middle.
  track.addEventListener("scroll", () => {
    if (!row.pieces.length || !row.width || track.clientWidth !== row.width) return;
    const position = track.scrollLeft / slideWidth(row);
    if (row.moving) {
      // An arrow is sliding to a piece that is already chosen.
      if (Math.abs(position - row.target) >= 0.02) return;
      row.moving = false;
    }
    const index = Number(track.children[Math.min(track.children.length - 1, Math.max(0, Math.round(position)))].dataset.index);
    if (row.pieces[index].id !== chosen[type]) {
      remember(type);
      chosen[type] = row.pieces[index].id;
      updateMix();
    }
    leaveCopy(row);
  });
  track.addEventListener("touchstart", () => {
    leaveCopy(row, true); // so a quick next swipe has somewhere to go
    row.touched = true;
  }, { passive: true });
  for (const name of ["touchend", "touchcancel"]) {
    track.addEventListener(name, (event) => {
      row.touched = event.targetTouches.length > 0;
      leaveCopy(row);
    }, { passive: true });
  }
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

function createArrow(name, shape, type, step) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `arrow ${name}`;
  button.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${shape}"/></svg>`;
  button.setAttribute("aria-label", `${name === "next" ? "Next" : "Previous"} ${type}`);
  button.addEventListener("click", () => {
    activeType = type;
    move(type, step);
  });
  return button;
}

const slideWidth = (row) => row.track.firstElementChild.getBoundingClientRect().width;
const chosenIndex = (type) => rows[type].pieces.findIndex((item) => item.id === chosen[type]);

// The row loops: a copy of the last piece waits before the first, and a copy of the first after the last. One piece
// has no copies. This is where a piece itself is in the track.
const slideAt = (row, index) => index + (row.pieces.length > 1 ? 1 : 0);
const slidesOf = (row, index) => [...row.track.children].filter((slide) => Number(slide.dataset.index) === index);

function scrollRow(row, slide, smooth = false) {
  row.track.scrollTo({ left: slide * slideWidth(row), behavior: smooth ? "smooth" : "instant" });
}

// Once a copy is in the middle, swaps it unseen for the piece itself. Waits until the row stands still, unless `now`.
function leaveCopy(row, now = false) {
  const count = row.pieces.length;
  if (count < 2 || !row.width || row.touched) return;
  const position = row.track.scrollLeft / slideWidth(row);
  const nearest = Math.round(position);
  if (nearest > 0 && nearest <= count) return;
  if (!now && Math.abs(position - nearest) * row.width > 1) return;
  row.moving = false;
  scrollRow(row, position + (nearest > 0 ? -count : count));
}

// `step` is the way an arrow goes, so the last piece slides on to the first instead of all the way back.
function centre(type, smooth = false, step = 0) {
  const row = rows[type];
  if (!row.pieces.length || !row.width) return;
  const count = row.pieces.length;
  row.target = slideAt(row, chosenIndex(type));
  if (smooth) {
    if (step > 0 && row.target === 1) row.target = count + 1;
    if (step < 0 && row.target === count) row.target = 0;
    // Quick taps: the row may still be sliding at the other end.
    const position = row.track.scrollLeft / slideWidth(row);
    if ((row.target - position) * step < 0) scrollRow(row, position - step * count);
  }
  row.moving = smooth;
  scrollRow(row, row.target, smooth);
}

function move(type, step) {
  const { pieces } = rows[type];
  if (pieces.length < 2 || locked[type] || shuffling) return;
  remember();
  chosen[type] = pieces[(chosenIndex(type) + step + pieces.length) % pieces.length].id;
  updateMix();
  centre(type, !calm(), step);
}

function renderMix() {
  for (const type of ROW_TYPES) {
    const row = rows[type];
    row.pieces = items.filter((item) => item.type === type);
    if (chosenIndex(type) < 0) chosen[type] = row.pieces[0]?.id ?? null;
    row.touched = false;
    const createSlide = (item, index) => {
      const slide = document.createElement("div");
      slide.className = "slide";
      slide.dataset.index = index;
      const grip = document.createElement("i"); // the part that can be swiped
      grip.className = "grip";
      slide.append(createPhoto(item), grip);
      return slide;
    };
    const slides = row.pieces.map(createSlide);
    if (slides.length > 1) {
      const last = slides.length - 1;
      const copies = [createSlide(row.pieces[last], last), createSlide(row.pieces[0], 0)];
      for (const copy of copies) copy.setAttribute("aria-hidden", "true");
      // Drawn at once, so nothing blinks when a copy is swapped for the piece itself.
      for (const slide of [...copies, slides[0], slides[last]]) slide.firstElementChild.decoding = "sync";
      slides.unshift(copies[0]);
      slides.push(copies[1]);
    }
    row.track.replaceChildren(...slides);
    row.track.hidden = !row.pieces.length;
    row.empty.hidden = row.pieces.length > 0;
    centre(type);
  }
  $("rows").hidden = !items.length;
  $("mix-empty").hidden = items.length > 0;
  updateMix();
}

function createPhoto(item) {
  const image = createPicture(item);
  image.alt = describe(item);
  return image;
}

// Refreshes everything that depends on which pieces are chosen.
function updateMix() {
  for (const type of ROW_TYPES) {
    const { track, pieces, previous, next } = rows[type];
    const index = chosenIndex(type);
    for (const slide of track.children) slide.classList.toggle("current", Number(slide.dataset.index) === index);
    previous.hidden = next.hidden = pieces.length < 2 || locked[type];
    if (!pieces.length) locked[type] = false;
    track.classList.toggle("locked", locked[type]);
    const lock = document.querySelector(`[data-lock="${type}"]`);
    lock.disabled = !pieces.length;
    lock.setAttribute("aria-pressed", locked[type]);
    const name = pieceName(pieces[index], type);
    lock.lastElementChild.textContent = capital(name);
    lock.setAttribute("aria-label", `Lock ${name}`);
    if (pieces.length) {
      track.setAttribute("aria-label", `${PLURALS[type]}, ${index + 1} of ${pieces.length}: ${describe(pieces[index])}`);
    }
  }
  const saved = looks.some((look) => look.id === lookId(chosen));
  $("save-look").disabled = ROW_TYPES.some((type) => !chosen[type]);
  $("save-look").textContent = saved ? "Saved" : "Save";
  updateWorn();
  $("undo").disabled = undoStep() < 0;
  $("shuffle").disabled = !ROW_TYPES.some(canShuffle);
  if (!noteTimer) drawDots($("display-left"), mixPrompt());
  drawDots($("display-right"), lookNumber());
  $("fit-piece").disabled = ROW_TYPES.every((type) => !chosen[type]);
  placeOutfit();
}

/* ---------- The little display ---------- */

// Each character is 5 dots wide and 7 rows tall. Every pair of digits here is one row, in hexadecimal.
const DOTS = {
  A: "0e11111f111111", B: "1e11111e11111e", C: "0e11101010110e", D: "1e11111111111e", E: "1f10101e10101f",
  F: "1f10101e101010", G: "0e11101711110e", H: "1111111f111111", I: "0e04040404040e", J: "0702020202120c",
  K: "11121418141211", L: "1010101010101f", M: "111b1515111111", N: "11191515131111", O: "0e11111111110e",
  P: "1e11111e101010", Q: "0e11111115120d", R: "1e11111e141211", S: "0f10100e01011e", T: "1f040404040404",
  U: "1111111111110e", V: "11111111110a04", W: "11111115151b11", X: "11110a040a1111", Y: "11110a04040404",
  Z: "1f01020408101f", 0: "0e11111111110e", 1: "040c040404040e", 2: "0e11010608101f", 3: "1f02040201110e",
  4: "02060a121f0202", 5: "1f101e0101110e", 6: "0608101e11110e", 7: "1f010204080808", 8: "0e11110e11110e",
  9: "0e11110f01020c", "?": "0e110106040004", "!": "04040404040004", ".": "00000000000c0c", ",": "000000000c0408",
  ":": "000c0c000c0c00", "'": "04040800000000", "-": "0000001f000000", "&": "0c12140815120d", "+": "0004041f040400",
  " ": "00000000000000",
};

// Draws glowing dot-matrix text into an <svg>. Characters it doesn't know are left blank.
function drawDots(svg, text) {
  if (svg.getAttribute("aria-label") === text) return;
  let path = "";
  [...text.toUpperCase().normalize("NFD").replace(/\p{M}/gu, "")].forEach((letter, i) => {
    const dots = DOTS[letter] ?? DOTS[" "];
    for (let y = 0; y < 7; y++) {
      const line = parseInt(dots.slice(y * 2, y * 2 + 2), 16);
      for (let x = 0; x < 5; x++) if (line & (16 >> x)) path += `M${i * 6 + x} ${y}h.88v.88h-.88z`;
    }
  });
  svg.setAttribute("viewBox", `0 0 ${Math.max(1, text.length * 6 - 1)} 7`);
  svg.setAttribute("aria-label", text);
  svg.innerHTML = `<path d="${path}"/>`;
}

// Saved looks are numbered from the oldest. An unsaved outfit shows the number it would get.
function lookNumber() {
  const index = looks.findIndex((look) => look.id === lookId(chosen));
  return `LOOK ${String(index < 0 ? looks.length + 1 : looks.length - index).padStart(2, "0")}`;
}

let noteTimer = null;
function flashDisplay(text) {
  clearTimeout(noteTimer);
  drawDots($("display-left"), text);
  noteTimer = setTimeout(() => {
    noteTimer = null;
    drawDots($("display-left"), mixPrompt());
  }, 1800);
}

/* ---------- Shuffle, lock and save ---------- */

// Undo steps back through the outfits that were on screen.
const earlier = [];
let lastSwipe = { type: null, time: 0 };
function remember(swiped = null) {
  // One long swipe can pass several pieces. Undo should jump back over all of them.
  const now = Date.now();
  const sameSwipe = swiped && swiped === lastSwipe.type && now - lastSwipe.time < 400;
  lastSwipe = { type: swiped, time: now };
  if (sameSwipe) return;
  earlier.push({ ...chosen });
  if (earlier.length > 50) earlier.shift();
}

// Which pieces an earlier outfit would change, leaving out locked and deleted ones.
const undoChanges = (outfit) => ROW_TYPES.filter((type) =>
  !locked[type] && outfit[type] !== chosen[type] && rows[type].pieces.some((item) => item.id === outfit[type]));
const undoStep = () => earlier.findLastIndex((outfit) => undoChanges(outfit).length);

$("undo").addEventListener("click", () => {
  const step = undoStep();
  if (shuffling || step < 0) return;
  const outfit = earlier[step];
  const types = undoChanges(outfit);
  earlier.length = step;
  for (const type of types) chosen[type] = outfit[type];
  updateMix();
  types.forEach((type) => centre(type));
});

const canShuffle = (type) => rows[type].pieces.length > 1 && !locked[type];
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
let shuffling = false;

$("shuffle").addEventListener("click", async () => {
  if (shuffling) return;
  shuffling = true;
  remember();
  const types = ROW_TYPES.filter(canShuffle);
  const flips = {}; // the pieces that flash past before each row stops
  for (const type of types) {
    const { pieces } = rows[type];
    const others = pieces.filter((item) => item.id !== chosen[type]);
    chosen[type] = others[Math.floor(Math.random() * others.length)].id;
    const passing = pieces.map((_, i) => i).filter((i) => i !== chosenIndex(type));
    flips[type] = Array.from({ length: 4 + 2 * types.indexOf(type) }, (_, i) => passing[i % passing.length]);
  }
  updateMix();
  try {
    if (!calm()) {
      // Have the pictures ready first, so nothing blinks.
      await Promise.race([wait(400), Promise.all(types.flatMap((type) =>
        [...new Set([...flips[type], chosenIndex(type)])].map((i) => placeSlide(type, i))))]);
      const last = Math.max(...types.map((type) => flips[type].length));
      for (let step = 0; step <= last; step++) {
        for (const type of types) {
          const row = rows[type];
          if (step >= flips[type].length) centre(type);
          else {
            row.moving = true;
            scrollRow(row, slideAt(row, flips[type][step]));
          }
        }
        await wait(75);
      }
      sparkle();
    }
  } finally {
    shuffling = false;
    types.forEach((type) => centre(type));
    updateMix();
    $("mix-status").textContent = `New outfit: ${ROW_TYPES.filter((type) => chosen[type])
      .map((type) => describe(rows[type].pieces[chosenIndex(type)])).join(", ")}`;
  }
});

// Decoration only: a few glints near the edges of the screen, behind the clothes.
function sparkle() {
  $("glints").replaceChildren(...[[20, 17, 15], [84, 24, 20], [92, 47, 12], [9, 40, 18], [12, 70, 13], [90, 66, 16]].map(([x, y, size], i) => {
    const glint = document.createElement("i");
    glint.style.cssText = `left:${x}%;top:${y}%;width:${size}px;height:${size}px;animation-delay:${i * 50}ms`;
    return glint;
  }));
  setTimeout(() => $("glints").replaceChildren(), 1000);
}

for (const button of document.querySelectorAll("[data-lock]")) {
  button.addEventListener("click", () => {
    if (shuffling) return;
    const type = button.dataset.lock;
    locked[type] = !locked[type];
    centre(type);
    updateMix();
  });
}

// Asks for a name and categories first (looks.js).
$("save-look").addEventListener("click", () => {
  if (!shuffling) openLookForm();
});

// What the display says while nothing else is happening.
function mixPrompt() {
  if (fitting) return `FIT ${pieceName(chosenPieces()[fitting], fitting)}`.slice(0, 13).trim().toUpperCase();
  if (editingLook) return `EDIT ${lookName(editingLook)}`.slice(0, 13).trim().toUpperCase();
  if (waitingKey) return `FOR ${findCategory(waitingKey.category)?.name ?? ""}`.slice(0, 13).trim().toUpperCase();
  return isNight() ? "NIGHT OUT" : "WHAT TO WEAR?";
}

// Left and right change the piece; up and down change the row.
document.addEventListener("keydown", (event) => {
  if (page !== "mix" || fitting || document.querySelector("dialog[open]")) return;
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
