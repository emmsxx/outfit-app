// How an outfit is put together: pieces are sized to each other like real clothes, then the whole outfit is scaled to
// fit its window. Nothing is ever stretched or cut off. Also the Fit tool in Mix & match.
//
// Sizes are in waists: 1 is the width of the waistband. A piece's own `fit` ({ x, y, size }, set with the Fit tool) is
// in the same unit, so it means the same at every size and with every outfit.

const OUTFIT_SHAPE = 0.585; // width / height of a small outfit; also in style.css
const HEM_WIDTH = [1.06, 1.18]; // a top's hem, slightly wider than the waistband it covers
const TOP_LENGTH = 1.7; // a normal top's body; longer ones get the narrower hem
const HEM_COVERS = 0.22; // how far the hem hangs below the top of the waistband
const SHOULDER_TO_WAIST = 1.5; // tops longer than this hang lower
const FULL_LENGTH = 2.4; // bottoms longer than this reach the floor
const JEANS_LENGTH = [3.1, 3.6]; // about twice as long as a normal top's body
const LEG = 1.15; // the most bare leg between a short skirt and the shoes
const FLOOR = 2.9;
const SHOE_WIDTH = 0.9; // of the hips
const NO_FIT = { x: 0, y: 0, size: 1 };
const FIT_SIZES = [0.5, 2];

const between = (value, [low, high]) => Math.min(high, Math.max(low, value));

/* ---------- Measuring a picture ---------- */

const edges = new Map(); // picture -> Promise of its measurements

function findEdges(picture, sticker = true) {
  if (!edges.has(picture)) edges.set(picture, measure(picture, sticker));
  return edges.get(picture);
}

// Everything is a fraction of the picture's width. x, y, w and h are the box around what you can see.
async function measure(picture, sticker) {
  const image = new Image();
  image.src = picture;
  await image.decode();
  const aspect = image.naturalHeight / image.naturalWidth;
  if (!sticker) return { photo: true, x: 0, y: 0, w: 1, h: aspect };

  const side = 200;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, side, side);
  const { data } = context.getImageData(0, 0, side, side);
  const solid = (x, y) => data[(y * side + x) * 4 + 3] >= 120; // not the soft shadow
  let [left, top, right, bottom] = [side, side, 0, 0];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (!solid(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left) return null;
  const height = bottom - top;

  const middle = (numbers) => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
  // The usual start and end of the widest unbroken stretch between two heights, so loose sleeves and straps don't
  // count. With `through`, only stretches that cross that column.
  const across = (from, to, through = null) => {
    const stretches = [];
    for (let y = Math.max(top, Math.floor(from)); y < Math.min(bottom, Math.ceil(to)); y++) {
      let widest = null;
      for (let x = left, start = left; x <= right; x++) {
        if (x < right && solid(x, y)) continue;
        const crosses = through === null || (start <= through && x > through);
        if (x > start && crosses && (!widest || x - start > widest[1] - widest[0])) widest = [start, x];
        start = x + 1;
      }
      if (widest) stretches.push(widest);
    }
    if (!stretches.length) return null;
    return [middle(stretches.map(([start]) => start)), middle(stretches.map(([, end]) => end))];
  };
  const centre = ([start, end]) => Math.round((start + end) / 2);

  const waist = across(top + height * 0.02, top + height * 0.1) ?? [left, right];
  const waistWidth = waist[1] - waist[0];
  const hips = across(top + waistWidth * 0.5, top + waistWidth, centre(waist)) ?? waist;

  // The hem is where the body of a top ends. Sleeves can end higher or lower, so follow the lower edge of the
  // picture outwards from the middle, for as long as it stays level.
  const spine = centre(across(top + height * 0.35, top + height * 0.55) ?? [left, right]);
  const ends = [];
  for (let x = left; x < right; x++) {
    let y = bottom - 1;
    while (y > top && !solid(x, y)) y--;
    ends[x] = y + 1;
  }
  const near = Math.max(2, Math.round((right - left) * 0.08));
  const hemY = middle(ends.slice(Math.max(left, spine - near), Math.min(right, spine + near + 1)));
  const level = (x) => ends[x] > hemY - height * 0.07 && ends[x] < hemY + height * 0.035;
  let [start, end] = [spine, spine];
  while (start > left && level(start - 1)) start--;
  while (end < right && level(end)) end++;
  const above = across(hemY - height * 0.12, hemY - height * 0.03, spine) ?? [start, end];
  const hem = [Math.max(start, above[0]), Math.min(end, above[1])];
  if (hem[1] - hem[0] < 4) [hem[0], hem[1]] = above;

  // Its left and right side at a few heights, to keep shoulders inside the arched window.
  const sides = [];
  for (let part = 0; part <= 0.5; part += 0.05) {
    const y = Math.min(bottom - 1, Math.floor(top + height * part));
    let [l, r] = [left, right];
    while (l < r && !solid(l, y)) l++;
    while (r > l && !solid(r - 1, y)) r--;
    if (r > l) sides.push([l / side, r / side, y / side]);
  }
  return {
    x: left / side, y: top / side, w: (right - left) / side, h: height / side, sides,
    waist: waistWidth / side, waistX: (waist[0] + waist[1]) / 2 / side, hips: (hips[1] - hips[0]) / side,
    hem: (hem[1] - hem[0]) / side, hemX: (hem[0] + hem[1]) / 2 / side, hemY: hemY / side,
  };
}

// Fills an arch in the closet or in Messages with one piece.
async function fit(holder) {
  const image = holder?.querySelector("img.sticker:not(.fitted)");
  if (!image) return;
  const found = await findEdges(image.src).catch(() => null);
  if (!found) return; // it still shows, just with its usual padding
  for (const name of ["x", "y", "w", "h"]) image.style.setProperty(`--${name}`, found[name]);
  image.classList.add("fitted");
}

const measurePiece = (item) => {
  const sticker = Boolean(item.cutout) && item.show !== "original";
  return findEdges(sticker ? item.cutout : item.photo, sticker).catch(() => null)
    .then((found) => found ?? { photo: true, x: 0, y: 0, w: 1, h: 1 });
};

/* ---------- Putting an outfit together ---------- */

// Where each picture's corner goes and how wide the picture is, in waists. The middle of the waistband is at 0, 0.
function naturalSizes({ top, bottom, shoes }) {
  const places = {};
  let [waist, hips, length] = [1, 1.3, 3];
  if (bottom) {
    let size;
    if (bottom.photo) size = Math.min(3 / bottom.h, 1.9); // a plain photo has no waistband to measure
    else {
      size = 1 / bottom.waist;
      const own = bottom.h * size;
      if (own > FULL_LENGTH) size *= between(own, JEANS_LENGTH) / own;
      else if (own < 0.8) size *= 0.8 / own;
      waist = bottom.waist * size;
      hips = between(bottom.hips * size, [1.05 * waist, 1.5 * waist]);
    }
    length = bottom.h * size;
    places.bottom = { size, x: -(bottom.photo ? 0.5 : bottom.waistX) * size, y: -bottom.y * size };
  }
  if (top) {
    if (top.photo) {
      const size = Math.min(1.9 / top.h, 1.9);
      places.top = { size, x: -size / 2, y: HEM_COVERS - top.h * size };
    } else {
      const shape = (top.hemY - top.y) / top.hem; // length for its width
      let size = (between(TOP_LENGTH / (shape * waist), HEM_WIDTH) * waist) / top.hem;
      const body = (top.hemY - top.y) * size;
      size *= between(body, [0.65, 2.8]) / body;
      const hemAt = between((top.hemY - top.y) * size - SHOULDER_TO_WAIST, [HEM_COVERS * waist, 1]);
      places.top = { size, x: -top.hemX * size, y: hemAt - top.hemY * size };
    }
  }
  if (shoes) {
    const size = (SHOE_WIDTH * hips) / shoes.w;
    const floor = length > FULL_LENGTH ? length + 0.08 : Math.min(length + LEG, FLOOR);
    places.shoes = { size, x: hips * 0.45 - (shoes.x + shoes.w / 2) * size, y: floor - (shoes.y + shoes.h) * size };
  }
  return places;
}

// The box around what you can see of a piece.
const seen = ({ size, x, y }, found) => ({ left: x + found.x * size, top: y + found.y * size, width: found.w * size, height: found.h * size });

function around(boxes) {
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  return {
    left, top,
    width: Math.max(...boxes.map((box) => box.left + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.top + box.height)) - top,
  };
}

// found: measurements by type. fits: { x, y, size } by type. Returns { scale, places } in the window's own unit, where
// a place is { x, y, size } of the whole picture. `arched` keeps shoulders inside the round top of the window.
function planOutfit(found, fits, width, height, arched = false) {
  const types = Object.keys(found).filter((type) => found[type]);
  const natural = naturalSizes(found);
  if (!types.length) return { scale: 1, places: {} };
  const edge = height * 0.014;
  const whole = around(types.map((type) => seen(natural[type], found[type])));
  let scale = Math.min((width - 2 * edge) / whole.width, (height - 2 * edge) / whole.height);
  const start = () => ({
    x: between(width / 2, [edge - whole.left * scale, width - edge - (whole.left + whole.width) * scale]),
    y: height - edge / 4 - (whole.top + whole.height) * scale, // everything stands on the window sill
  });
  if (arched && found.top?.sides) {
    const radius = width / 2;
    const outside = () => {
      const from = start();
      return found.top.sides.some(([left, right, y]) => {
        const down = from.y + (natural.top.y + y * natural.top.size) * scale;
        return down < radius && [left, right].some((x) =>
          Math.hypot(from.x + (natural.top.x + x * natural.top.size) * scale - radius, down - radius) > radius);
      });
    };
    const least = scale * 0.86;
    while (scale > least && outside()) scale *= 0.985;
  }

  const from = start();
  const places = {};
  for (const type of types) {
    const place = { x: from.x + natural[type].x * scale, y: from.y + natural[type].y * scale, size: natural[type].size * scale };
    const { x, y, size } = fits[type] ?? NO_FIT;
    // Resizing keeps the middle of the piece where it is.
    const box = seen(place, found[type]);
    places[type] = {
      size: place.size * size,
      x: box.left + (box.width * (1 - size)) / 2 - found[type].x * place.size * size + x * scale,
      y: box.top + (box.height * (1 - size)) / 2 - found[type].y * place.size * size + y * scale,
    };
  }

  // Pieces moved by hand may not fit next to these other pieces. Then the whole outfit gets smaller, never cut off.
  const all = around(types.map((type) => seen(places[type], found[type])));
  const shrink = Math.min(1, (width - edge) / all.width, (height - edge) / all.height);
  const left = between(all.left + (all.width * (1 - shrink)) / 2, [edge / 2, width - edge / 2 - all.width * shrink]);
  const top = between(all.top + all.height * (1 - shrink), [edge / 2, height - edge / 4 - all.height * shrink]);
  for (const place of Object.values(places)) {
    place.x = left + (place.x - all.left) * shrink;
    place.y = top + (place.y - all.top) * shrink;
    place.size *= shrink;
  }
  return { scale: scale * shrink, places };
}

// Only the width is set, so a picture always keeps its shape.
function putPicture(image, place, width, height) {
  image.style.left = `${(place.x / width) * 100}%`;
  image.style.top = `${(place.y / height) * 100}%`;
  image.style.width = `${(place.size / width) * 100}%`;
  image.classList.add("fitted");
}

const byType = (types, values) => Object.fromEntries(types.map((type, i) => [type, values[i]]));

// images and pieces are lists that belong together.
async function dressOutfit(images, pieces) {
  const types = pieces.map((item) => item.type);
  const found = byType(types, await Promise.all(pieces.map(measurePiece)));
  const { places } = planOutfit(found, byType(types, pieces.map((item) => item.fit)), OUTFIT_SHAPE, 1);
  types.forEach((type, i) => putPicture(images[i], places[type], OUTFIT_SHAPE, 1));
}

/* ---------- The outfit in Mix & match ---------- */

const windowSize = () => ({ width: $("rows").clientWidth, height: $("rows").clientHeight });
const chosenPieces = () => Object.fromEntries(ROW_TYPES.map((type) => [type, items.find((item) => item.id === chosen[type])]));

async function planFor(pieces) {
  const types = ROW_TYPES.filter((type) => pieces[type]);
  const found = byType(types, await Promise.all(types.map((type) => measurePiece(pieces[type]))));
  const { width, height } = windowSize();
  const fits = byType(types, types.map((type) => pieces[type].fit));
  return { found, width, height, fits, ...planOutfit(found, fits, width, height, true) };
}

// Places a slide as it will look when it is chosen, next to the other chosen pieces.
async function placeSlide(type, index) {
  const row = rows[type];
  const piece = items.find((item) => item.id === row.pieces[index]?.id);
  if (!piece) return;
  const outfit = lookId(chosen);
  const plan = await planFor({ ...chosenPieces(), [type]: piece });
  if (lookId(chosen) !== outfit) return placeSlide(type, index); // the outfit changed while measuring
  if (!plan.width) return;
  for (const slide of slidesOf(row, index)) putPicture(slide.firstElementChild, plan.places[type], plan.width, plan.height);
}

let placing = 0;
async function placeOutfit() {
  const run = ++placing;
  const plan = await planFor(chosenPieces());
  if (run !== placing || !plan.width) return;
  // Swipes go to the piece under the finger: the top above its hem, the shoes near the floor, the bottom in between.
  const box = (type) => plan.places[type] && seen(plan.places[type], plan.found[type]);
  const hem = plan.places.top ? (plan.places.top.y + (plan.found.top.hemY ?? plan.found.top.h) * plan.places.top.size) / plan.height : 0.4;
  const shoes = box("shoes") ? box("shoes").top / plan.height : 0.82;
  $("rows").style.setProperty("--hem-line", `${between(hem, [0.28, 0.55]) * 100}%`);
  $("rows").style.setProperty("--shoe-line", `${between(shoes, [0.7, 0.86]) * 100}%`);
  for (const type of ROW_TYPES) {
    const index = chosenIndex(type);
    const count = rows[type].pieces.length;
    for (const i of new Set([index, (index + count - 1) % count, (index + 1) % count])) placeSlide(type, i);
  }
  if (fitting) showFitBox(plan);
}
new ResizeObserver(() => placeOutfit()).observe($("rows"));

/* ---------- Fit: moving and resizing one piece by hand ---------- */

let fitting = null; // the type being fitted
let fitChanged = false;
const fitFingers = new Map();
let fitFrom = null; // where a drag or pinch began
let fitWork = null; // the latest change, which may still be on its way

const fitPiece = () => chosenPieces()[fitting];

function startFit(type) {
  if (!chosen[type]) return;
  fitting = type;
  $("page-mix").classList.add("fitting");
  $("fit-panel").hidden = $("fit-stage").hidden = false;
  for (const button of document.querySelectorAll("[data-fit]")) {
    const piece = chosenPieces()[button.dataset.fit];
    button.disabled = !piece;
    button.textContent = capital(pieceName(piece, button.dataset.fit));
    button.setAttribute("aria-pressed", button.dataset.fit === type);
  }
  fitFingers.clear();
  fitFrom = null;
  drawDots($("display-left"), mixPrompt());
  placeOutfit();
}

function endFit() {
  if (!fitting) return;
  fitting = null;
  $("page-mix").classList.remove("fitting");
  $("fit-panel").hidden = $("fit-stage").hidden = true;
  drawDots($("display-left"), mixPrompt());
  if (fitChanged) renderLooks(); // the speed dial shows the same pieces
  fitChanged = false;
}

function showFitBox({ places, found }) {
  if (!places[fitting]) return;
  const box = seen(places[fitting], found[fitting]);
  for (const side of ["left", "top", "width", "height"]) $("fit-box").style[side] = `${box[side]}px`;
  const { size } = fitPiece().fit ?? NO_FIT;
  $("fit-size").value = Math.round(size * 100);
  $("fit-size").setAttribute("aria-valuetext", `${Math.round(size * 100)}%`);
  $("fit-reset").disabled = !fitPiece().fit;
}

// Changes the piece on screen, keeping it inside the window. Call keepFit() to save it.
function changeFit(next) {
  fitWork = applyFit(fitting, chosenPieces(), next);
  return fitWork;
}

async function applyFit(type, pieces, next) {
  const plan = await planFor({ ...pieces, [type]: { ...pieces[type], fit: null } });
  if (!plan.width) return;
  const box = seen(plan.places[type], plan.found[type]);
  const size = Math.min(between(next.size, FIT_SIZES), plan.width / box.width, plan.height / box.height);
  const half = { x: (box.width * size) / 2, y: (box.height * size) / 2 };
  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const x = (between(middle.x + next.x * plan.scale, [half.x, plan.width - half.x]) - middle.x) / plan.scale;
  const y = (between(middle.y + next.y * plan.scale, [half.y, plan.height - half.y]) - middle.y) / plan.scale;
  setFit(pieces[type], { x, y, size });
}

function setFit(piece, value) {
  const index = items.findIndex((item) => item.id === piece.id);
  items[index] = { ...items[index], fit: value };
  fitChanged = true;
  placeOutfit();
}

async function keepFit() {
  const id = fitPiece()?.id;
  if (!id) return;
  await fitWork;
  try {
    await db.save({ items: [items.find((item) => item.id === id)] });
  } catch (error) {
    toast(storageMessage(error));
  }
}

$("fit-piece").addEventListener("click", () => {
  if (!shuffling) startFit(chosen[activeType] ? activeType : ROW_TYPES.find((type) => chosen[type]));
});
$("fit-done").addEventListener("click", endFit);
for (const button of document.querySelectorAll("[data-fit]")) button.addEventListener("click", () => startFit(button.dataset.fit));

$("fit-reset").addEventListener("click", () => {
  setFit(fitPiece(), null);
  keepFit();
});
$("fit-size").addEventListener("input", (event) => changeFit({ ...(fitPiece().fit ?? NO_FIT), size: event.target.value / 100 }));
$("fit-size").addEventListener("change", keepFit);

function fingers() {
  const places = [...fitFingers.values()];
  const x = places.reduce((sum, place) => sum + place.x, 0) / places.length;
  const y = places.reduce((sum, place) => sum + place.y, 0) / places.length;
  const apart = places.length > 1 ? Math.max(20, Math.hypot(places[0].x - places[1].x, places[0].y - places[1].y)) : null;
  return { x, y, apart };
}

// Also when a finger is added or lifted, so nothing jumps.
async function beginDrag() {
  const start = fitFingers.size ? { ...fingers(), fit: fitPiece().fit ?? NO_FIT } : null;
  fitFrom = null;
  if (!start) return;
  const { scale } = await planFor(chosenPieces());
  if (fitFingers.size) fitFrom = { ...start, scale };
}

$("fit-stage").addEventListener("pointerdown", async (event) => {
  if (event.button > 0 || fitFingers.size > 1) return;
  event.preventDefault();
  $("fit-stage").setPointerCapture(event.pointerId);
  const { left, top } = $("fit-stage").getBoundingClientRect();
  const place = { x: event.clientX - left, y: event.clientY - top };
  if (!fitFingers.size) {
    // Touching another piece picks that one.
    const { places, found } = await planFor(chosenPieces());
    const touched = (type) => {
      if (!places[type]) return false;
      const box = seen(places[type], found[type]);
      return place.x >= box.left && place.x <= box.left + box.width && place.y >= box.top && place.y <= box.top + box.height;
    };
    const other = !touched(fitting) && ["shoes", "top", "bottom"].find(touched);
    if (other) startFit(other);
    if (!$("fit-stage").hasPointerCapture(event.pointerId)) return; // already lifted
  }
  fitFingers.set(event.pointerId, place);
  beginDrag();
});
$("fit-stage").addEventListener("pointermove", (event) => {
  if (!fitFingers.has(event.pointerId)) return;
  const { left, top } = $("fit-stage").getBoundingClientRect();
  fitFingers.set(event.pointerId, { x: event.clientX - left, y: event.clientY - top });
  if (!fitFrom) return;
  const now = fingers();
  changeFit({
    x: fitFrom.fit.x + (now.x - fitFrom.x) / fitFrom.scale,
    y: fitFrom.fit.y + (now.y - fitFrom.y) / fitFrom.scale,
    size: fitFrom.fit.size * (now.apart && fitFrom.apart ? now.apart / fitFrom.apart : 1),
  });
});
function liftFitFinger(event) {
  if (!fitFingers.delete(event.pointerId)) return;
  beginDrag();
  if (!fitFingers.size) keepFit();
}
$("fit-stage").addEventListener("pointerup", liftFitFinger);
$("fit-stage").addEventListener("pointercancel", liftFitFinger);

// Arrow keys move the piece; + and - resize it.
document.addEventListener("keydown", (event) => {
  if (!fitting || document.querySelector("dialog[open]") || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target === $("fit-size") && event.key.startsWith("Arrow")) return;
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [0, 0];
  const grow = { "+": 1.04, "=": 1.04, "-": 1 / 1.04 }[event.key] ?? 1;
  if (event.key === "Escape") return endFit();
  if (!dx && !dy && grow === 1) return;
  event.preventDefault();
  const { x, y, size } = fitPiece().fit ?? NO_FIT;
  changeFit({ x: x + dx * 0.05, y: y + dy * 0.05, size: size * grow }).then(keepFit);
});
