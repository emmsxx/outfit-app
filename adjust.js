// The Adjust tool: tidy a cut-out by hand with crop, an eraser, a brush that brings parts back and a tap that
// removes a leftover patch. The original photo is only ever read. What is kept is remembered as `mask`, a
// see-through picture the size of the photo, so a cut-out can be adjusted again later.

const ADJUST_TOOLS = {
  erase: { hint: "Rub over anything you don't want.", slider: "Brush size", min: 8, max: 90, value: 34 },
  restore: { hint: "Rub to bring parts of the photo back.", slider: "Brush size", min: 8, max: 90, value: 34 },
  patch: { hint: "Tap a leftover patch to remove it.", slider: "Reach", min: 10, max: 110, value: 42 },
  crop: { hint: "Drag the corners around what you want to keep." },
  move: { hint: "Drag to move around. Two fingers work with any tool." },
};
const UNDO_STEPS = 20;
const MAX_ZOOM = 8;

const adjustDialog = $("adjust-dialog");
const stage = $("adjust-stage");
let adjusting = null; // { source, kept, now, past, view, fit, tool } while the tool is open
let adjustRun = 0;

/* ---------- Opening ---------- */

$("adjust").addEventListener("click", async () => {
  const run = ++adjustRun;
  adjusting = null;
  $("adjust-hint").textContent = "Opening…";
  $("adjust-done").disabled = true;
  adjustDialog.showModal();
  try {
    const source = await canvasFrom(photo);
    let note = "";
    let shape = null; // null keeps the whole photo
    if (cutoutMask) shape = await loadImage(cutoutMask);
    else if (cutout) {
      await new Promise((resolve) => setTimeout(resolve, 60)); // show the dialog before the hard work
      shape = findOnPhoto(source, await canvasFrom(cutout));
      if (!shape) note = "I couldn't match your old cut-out to the photo, so this starts from the whole photo. Cancel keeps the old one.";
    }
    if (run !== adjustRun) return;
    const kept = createCanvas(source.width, source.height);
    adjusting = { source, kept, past: [], tool: "erase", view: null, fit: null, changed: false };
    const context = kept.getContext("2d");
    context.drawImage(source, 0, 0);
    if (shape) {
      context.globalCompositeOperation = "destination-in";
      context.drawImage(shape, 0, 0, kept.width, kept.height);
      context.globalCompositeOperation = "source-over";
    }
    adjusting.now = readAlpha();
    adjusting.brush = context.createPattern(source, "no-repeat"); // painting with the photo brings it back
    $("adjust-done").disabled = false;
    pickTool("erase");
    resizeStage();
    if (note) $("adjust-hint").textContent = note;
  } catch (error) {
    if (run !== adjustRun) return;
    console.warn("Adjust failed", error);
    $("adjust-hint").textContent = "That picture couldn't be opened here. Nothing has changed.";
  }
});

async function canvasFrom(url) {
  const image = await loadImage(url);
  const canvas = createCanvas(image.naturalWidth, image.naturalHeight);
  canvas.getContext("2d").drawImage(image, 0, 0);
  return canvas;
}

const mayLeave = () => !adjusting?.changed || confirm("Leave without keeping your changes?");
$("adjust-cancel").addEventListener("click", () => { if (mayLeave()) adjustDialog.close(); });
adjustDialog.addEventListener("cancel", (event) => { if (!mayLeave()) event.preventDefault(); });
adjustDialog.addEventListener("close", () => {
  adjustRun++;
  adjusting = null; // frees the memory
  touches.clear();
  stroke = null;
});

/* ---------- What is kept ---------- */

// How solid each pixel is, from 0 (removed) to 255 (kept).
function readAlpha() {
  const { width, height } = adjusting.kept;
  const { data } = adjusting.kept.getContext("2d").getImageData(0, 0, width, height);
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  return alpha;
}

function alphaCanvas(alpha, width, height) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(width, height);
  for (let i = 0; i < alpha.length; i++) pixels.data[i * 4 + 3] = alpha[i];
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function writeAlpha(alpha) {
  const { kept, source } = adjusting;
  const context = kept.getContext("2d");
  context.globalCompositeOperation = "copy";
  context.drawImage(source, 0, 0);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(alphaCanvas(alpha, kept.width, kept.height), 0, 0);
  context.globalCompositeOperation = "source-over";
  adjusting.now = alpha;
}

// Call after every change: adds an undo step.
function finishStep(alpha = readAlpha()) {
  adjusting.past.push(adjusting.now);
  if (adjusting.past.length > UNDO_STEPS) adjusting.past.shift();
  adjusting.now = alpha;
  adjusting.changed = true;
  $("adjust-undo").disabled = false;
}

function undoAdjust() {
  if (!adjusting?.past.length || stroke) return;
  writeAlpha(adjusting.past.pop());
  $("adjust-undo").disabled = !adjusting.past.length;
  adjustHint();
  drawStage();
}
$("adjust-undo").addEventListener("click", undoAdjust);

// Where the kept part starts and ends, or null when nothing is left.
function keptArea(alpha, width, height) {
  let left = width, top = height, right = 0, bottom = 0;
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < 25) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x < left) left = x;
    if (x >= right) right = x + 1;
    if (y < top) top = y;
    if (y >= bottom) bottom = y + 1;
  }
  return right > left ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}

// Removes bits too small to notice. They would get their own outline and make the piece look smaller.
function dropSpecks(alpha, width, height, smallest) {
  const { group, areas } = findGroups(alpha, width, height, 25);
  const least = smallest(areas.reduce((most, area) => Math.max(most, area), 0));
  for (let i = 0; i < alpha.length; i++) if (areas[group[i]] < least) alpha[i] = 0;
}

$("adjust-done").addEventListener("click", () => {
  if (!adjusting) return;
  const { kept, now } = adjusting;
  const alpha = now.slice();
  dropSpecks(alpha, kept.width, kept.height, (largest) => largest * 0.003);
  const area = keptArea(alpha, kept.width, kept.height);
  if (!area || area.width < 8 || area.height < 8) {
    $("adjust-hint").textContent = "There's nothing left to keep. Undo, or bring some of it back.";
    return;
  }
  writeAlpha(alpha);
  showPhoto(photo, drawSticker(kept, area), "cutout", alphaCanvas(alpha, kept.width, kept.height).toDataURL("image/png"));
  $("cutout-note").textContent = "Tap Save below to keep this cut-out.";
  adjustDialog.close();
});

/* ---------- Tools ---------- */

function adjustHint() {
  $("adjust-hint").textContent = ADJUST_TOOLS[adjusting.tool].hint;
}

function pickTool(name) {
  adjusting.tool = name;
  const { slider, min, max, value } = ADJUST_TOOLS[name];
  for (const input of document.getElementsByName("adjust-tool")) input.checked = input.value === name;
  $("adjust-size-row").hidden = !slider;
  $("adjust-keep").hidden = name !== "crop";
  $("adjust-frame").hidden = name !== "crop";
  $("adjust-in").disabled = $("adjust-out").disabled = name === "crop"; // cropping shows the whole photo
  if (slider) {
    $("adjust-size-name").textContent = slider;
    Object.assign($("adjust-size"), { min, max, value });
  }
  adjustHint();
  if (name === "crop") startCrop();
  drawStage();
}
$("adjust-tools").addEventListener("change", (event) => { if (adjusting) pickTool(event.target.value); });

// Both brushes share one size.
$("adjust-size").addEventListener("input", (event) => {
  if (!adjusting) return;
  const value = Number(event.target.value);
  if (adjusting.tool === "patch") ADJUST_TOOLS.patch.value = value;
  else {
    ADJUST_TOOLS.erase.value = ADJUST_TOOLS.restore.value = value;
    const { width, height } = stage.getBoundingClientRect();
    drawStage({ x: width / 2, y: height / 2 }); // shows the new size
  }
});
$("adjust-size").addEventListener("change", () => drawStage());

const brushWidth = () => ADJUST_TOOLS[adjusting.tool].value / adjusting.view.scale; // in photo pixels

function paint(from, to) {
  const context = adjusting.kept.getContext("2d");
  // A touch wider when bringing back, so no faint line is left where the eraser's edge was.
  const width = brushWidth() + (adjusting.tool === "restore" ? 3 : 0);
  context.globalCompositeOperation = adjusting.tool === "erase" ? "destination-out" : "source-over";
  context.fillStyle = context.strokeStyle = adjusting.tool === "erase" ? "#000" : adjusting.brush;
  context.lineWidth = width;
  context.lineCap = "round";
  context.beginPath();
  context.arc(to.x, to.y, width / 2, 0, 2 * Math.PI);
  context.fill();
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
  context.globalCompositeOperation = "source-over";
}

// Removes the area of similar colour around a tap, and the thin rim that blends into what is next to it.
function removePatch(point) {
  const { kept, source, now } = adjusting;
  const { width, height } = kept;
  const startX = Math.floor(point.x);
  const startY = Math.floor(point.y);
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return;
  const start = startY * width + startX;
  if (now[start] < 128) {
    $("adjust-hint").textContent = "That part is already gone. Tap a patch that's still bright.";
    return;
  }
  const { data } = source.getContext("2d").getImageData(0, 0, width, height);
  const colour = [0, 0, 0];
  let seen = 0;
  for (let y = Math.max(0, startY - 2); y <= Math.min(height - 1, startY + 2); y++) {
    for (let x = Math.max(0, startX - 2); x <= Math.min(width - 1, startX + 2); x++) {
      if (now[y * width + x] < 128) continue;
      for (let c = 0; c < 3; c++) colour[c] += data[(y * width + x) * 4 + c];
      seen++;
    }
  }
  const reach = ADJUST_TOOLS.patch.value ** 2;
  const similar = (i) => {
    let difference = 0;
    for (let c = 0; c < 3; c++) difference += (data[i * 4 + c] - colour[c] / seen) ** 2;
    return difference <= reach;
  };

  const alpha = now.slice();
  const found = [start];
  alpha[start] = 0;
  for (let next = 0; next < found.length; next++) {
    const i = found[next];
    const x = i % width;
    for (const other of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (other < 0 || other >= alpha.length || !alpha[other] || !similar(other)) continue;
      alpha[other] = 0;
      found.push(other);
    }
  }
  const rim = Math.max(1, Math.round(Math.max(width, height) / 450));
  for (const i of found) {
    const x = i % width;
    const y = (i - x) / width;
    if (x && x < width - 1 && !alpha[i - 1] && !alpha[i + 1] && !alpha[i - width] && !alpha[i + width]) continue;
    for (let v = Math.max(0, y - rim); v <= Math.min(height - 1, y + rim); v++) {
      for (let u = Math.max(0, x - rim); u <= Math.min(width - 1, x + rim); u++) alpha[v * width + u] = 0;
    }
  }
  dropSpecks(alpha, width, height, () => width * height * 0.0004);
  finishStep(alpha);
  writeAlpha(alpha);
  $("adjust-hint").textContent = "Gone. Too much? Undo, then lower Reach. Too little? Raise it.";
}

/* ---------- Crop ---------- */

const adjustCropper = createCropper($("adjust-frame"), $("adjust-crop"), () => !adjusting);

function startCrop() {
  if (!adjusting.fit) return;
  adjusting.view = { ...adjusting.fit };
  const { kept, view, now } = adjusting;
  Object.assign($("adjust-frame").style, {
    left: `${view.x}px`, top: `${view.y}px`, width: `${kept.width * view.scale}px`, height: `${kept.height * view.scale}px`,
  });
  const area = keptArea(now, kept.width, kept.height) ?? { x: 0, y: 0, width: kept.width, height: kept.height };
  adjustCropper.set({
    x: area.x / kept.width, y: area.y / kept.height, width: area.width / kept.width, height: area.height / kept.height,
  });
}

$("adjust-keep").addEventListener("click", () => {
  const { kept } = adjusting;
  const { x, y, width, height } = adjustCropper.get();
  const context = kept.getContext("2d");
  context.globalCompositeOperation = "destination-in";
  context.fillRect(x * kept.width, y * kept.height, width * kept.width, height * kept.height);
  context.globalCompositeOperation = "source-over";
  finishStep();
  pickTool("erase");
  $("adjust-hint").textContent = "Cropped. The rest can still be brought back.";
});

/* ---------- Looking around ---------- */

function resizeStage() {
  if (!adjusting) return;
  const { width, height } = stage.getBoundingClientRect();
  if (!width || !height) return;
  const sharpness = Math.min(devicePixelRatio || 1, 2);
  stage.width = Math.round(width * sharpness);
  stage.height = Math.round(height * sharpness);
  const { source } = adjusting;
  const scale = Math.min((width - 20) / source.width, (height - 20) / source.height);
  adjusting.fit = { scale, x: (width - source.width * scale) / 2, y: (height - source.height * scale) / 2 };
  adjusting.view = { ...adjusting.fit };
  if (adjusting.tool === "crop") startCrop();
  drawStage();
}
new ResizeObserver(resizeStage).observe(stage);

// Keeps the photo from being pushed out of sight.
function setView(scale, x, y) {
  const { fit: whole, source } = adjusting;
  const { width, height } = stage.getBoundingClientRect();
  scale = Math.min(whole.scale * MAX_ZOOM, Math.max(whole.scale, scale));
  const keepIn = (place, size, room) => {
    if (size <= room) return (room - size) / 2;
    const edge = room / 3; // lets the photo's edge come well inside, away from the edge of the screen
    return Math.min(edge, Math.max(room - size - edge, place));
  };
  adjusting.view = scale === whole.scale ? { ...whole }
    : { scale, x: keepIn(x, source.width * scale, width), y: keepIn(y, source.height * scale, height) };
  drawStage();
}

function zoomBy(factor, centre) {
  if (!adjusting?.view || adjusting.tool === "crop") return;
  const { width, height } = stage.getBoundingClientRect();
  centre ??= { x: width / 2, y: height / 2 };
  const { scale, x, y } = adjusting.view;
  const next = Math.min(adjusting.fit.scale * MAX_ZOOM, Math.max(adjusting.fit.scale, scale * factor));
  setView(next, centre.x - ((centre.x - x) * next) / scale, centre.y - ((centre.y - y) * next) / scale);
}
$("adjust-in").addEventListener("click", () => zoomBy(1.6));
$("adjust-out").addEventListener("click", () => zoomBy(1 / 1.6));
stage.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoomBy(Math.exp(-event.deltaY / 400), placeOf(event));
}, { passive: false });

adjustDialog.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
  event.preventDefault();
  undoAdjust();
});

/* ---------- Fingers and mouse ---------- */

const touches = new Map(); // pointer id -> where it is on the stage
let stroke = null; // { id, last, began } while drawing or dragging with one finger
let pinch = null; // two fingers: move and zoom

function placeOf(event) {
  const { left, top } = stage.getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
}
const toPhoto = ({ x, y }) => ({ x: (x - adjusting.view.x) / adjusting.view.scale, y: (y - adjusting.view.y) / adjusting.view.scale });

function readPinch() {
  const [a, b] = [...touches.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
}

stage.addEventListener("pointerdown", (event) => {
  if (!adjusting?.view || adjusting.tool === "crop" || event.button > 0) return;
  event.preventDefault();
  stage.setPointerCapture(event.pointerId);
  const place = placeOf(event);
  touches.set(event.pointerId, place);
  if (touches.size === 2) {
    // The first finger was the start of a pinch, not a rub: take back its first mark.
    if (stroke?.painted) {
      if (Date.now() - stroke.began < 350) writeAlpha(adjusting.now);
      else finishStep();
    }
    stroke = null;
    pinch = { from: readPinch(), view: { ...adjusting.view } };
    drawStage();
    return;
  }
  if (touches.size > 2 || pinch) return;
  const { tool } = adjusting;
  stroke = { id: event.pointerId, last: place, first: place, began: Date.now(), painted: false, finger: event.pointerType !== "mouse" };
  if (tool === "erase" || tool === "restore") {
    paint(toPhoto(place), toPhoto(place));
    stroke.painted = true;
    drawStage(place, stroke.finger);
  }
});

stage.addEventListener("pointermove", (event) => {
  if (!adjusting?.view) return;
  const place = placeOf(event);
  const brush = adjusting.tool === "erase" || adjusting.tool === "restore";
  if (!touches.has(event.pointerId)) {
    if (brush && event.pointerType === "mouse") drawStage(place);
    return;
  }
  touches.set(event.pointerId, place);
  if (pinch && touches.size >= 2) {
    const now = readPinch();
    const { from, view } = pinch;
    const scale = Math.min(adjusting.fit.scale * MAX_ZOOM, Math.max(adjusting.fit.scale, (view.scale * now.apart) / from.apart));
    setView(scale, now.x - ((from.x - view.x) * scale) / view.scale, now.y - ((from.y - view.y) * scale) / view.scale);
    return;
  }
  if (stroke?.id !== event.pointerId) return;
  if (brush) {
    paint(toPhoto(stroke.last), toPhoto(place));
    drawStage(place, stroke.finger);
  } else if (adjusting.tool === "move") {
    const { scale, x, y } = adjusting.view;
    setView(scale, x + place.x - stroke.last.x, y + place.y - stroke.last.y);
  }
  stroke.last = place;
});

function liftFinger(event) {
  if (!touches.delete(event.pointerId) || !adjusting) return;
  if (stroke?.id === event.pointerId) {
    const { painted, first, last } = stroke;
    stroke = null;
    if (painted) finishStep();
    else if (adjusting.tool === "patch" && event.type === "pointerup" && Math.hypot(last.x - first.x, last.y - first.y) < 14) {
      removePatch(toPhoto(first));
    }
  }
  if (!touches.size) pinch = null; // the finger left over from a pinch doesn't start drawing
  drawStage();
}
stage.addEventListener("pointerup", liftFinger);
stage.addEventListener("pointercancel", liftFinger);
stage.addEventListener("pointerleave", () => { if (!touches.size) drawStage(); });

/* ---------- Drawing ---------- */

let drawing = 0;
let ring = null; // where to show the brush

// At most once per screen refresh, however fast the finger moves.
function drawStage(place = null, finger = false) {
  ring = place && { place, finger };
  drawing ||= requestAnimationFrame(() => {
    drawing = 0;
    if (adjusting?.view) drawNow();
  });
}

function drawPicture(context, { scale, x, y }) {
  const { source, kept } = adjusting;
  context.imageSmoothingEnabled = scale < 3;
  context.globalAlpha = 0.24; // what was removed stays faintly visible, so it can be brought back
  context.drawImage(source, x, y, source.width * scale, source.height * scale);
  context.globalAlpha = 1;
  context.drawImage(kept, x, y, source.width * scale, source.height * scale);
}

function drawRing(context, x, y, radius) {
  for (const [colour, width] of [["#26120c", 4], ["#fff", 2]]) {
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.stroke();
  }
}

function drawNow() {
  const context = stage.getContext("2d");
  const { width, height } = stage.getBoundingClientRect();
  const sharpness = stage.width / width;
  context.setTransform(sharpness, 0, 0, sharpness, 0, 0);
  context.fillStyle = "#123c3c";
  context.fillRect(0, 0, width, height);
  drawPicture(context, adjusting.view);
  if (!ring) return;
  const { place: { x, y }, finger } = ring;
  const radius = ADJUST_TOOLS[adjusting.tool].value / 2;
  drawRing(context, x, y, radius);
  if (!finger) return;

  // A finger hides what it touches, so show that spot in the corner, away from the hand.
  const side = Math.min(118, width * 0.34);
  const left = x < width / 2 && y < side + 60 ? width - side - 8 : 8;
  const zoom = 1.5;
  const { view } = adjusting;
  context.save();
  const frame = new Path2D();
  frame.rect(left, 8, side, side);
  context.fillStyle = "#123c3c";
  context.fill(frame);
  context.save();
  context.clip(frame);
  const [middleX, middleY] = [left + side / 2, 8 + side / 2];
  drawPicture(context, { scale: view.scale * zoom, x: middleX - (x - view.x) * zoom, y: middleY - (y - view.y) * zoom });
  drawRing(context, middleX, middleY, radius * zoom);
  context.restore();
  context.strokeStyle = "#fff3f4";
  context.lineWidth = 3;
  context.lineJoin = "round";
  context.stroke(frame);
  context.restore();
}

/* ---------- Cut-outs made before this tool ---------- */

// Those only have the finished sticker. This finds where on the photo it was cut from, by trying sizes and places
// and comparing colours, and returns its shape on the photo. Returns null when nothing fits well enough.
function findOnPhoto(source, sticker) {
  const side = sticker.width;
  const { data } = sticker.getContext("2d").getImageData(0, 0, side, side);
  const solid = new Uint8Array(side * side);
  for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3] >= 250 ? 1 : 0;
  const shrink = (shape, radius) => {
    const smaller = shape.slice();
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = y * side + x;
        if (shape[i]) continue;
        const atEdge = (x > 0 && shape[i - 1]) || (x < side - 1 && shape[i + 1]) || (y > 0 && shape[i - side]) || (y < side - 1 && shape[i + side]);
        if (!atEdge) continue;
        for (let v = Math.max(0, y - radius); v <= Math.min(side - 1, y + radius); v++) {
          for (let u = Math.max(0, x - radius); u <= Math.min(side - 1, x + radius); u++) {
            if ((u - x) ** 2 + (v - y) ** 2 <= radius * radius) smaller[v * side + u] = 0;
          }
        }
      }
    }
    return smaller;
  };
  const clothes = shrink(solid, STICKER_OUTLINE); // without the white outline
  const inside = shrink(clothes, 5);
  const area = keptArea(clothes.map((value) => value * 255), side, side);
  if (!area) return null;

  // Spots inside the clothes, with their colour, and pairs of spots on either side of their edge.
  const spots = [];
  const rims = [];
  for (let y = 4; y < side - 4; y++) {
    for (let x = 4; x < side - 4; x++) {
      const i = y * side + x;
      if (inside[i]) spots.push(x, y);
      else if (clothes[i] && !(clothes[i - 1] && clothes[i + 1] && clothes[i - side] && clothes[i + side])) {
        let [outX, outY] = [0, 0];
        for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) if (!clothes[i + v * side + u]) { outX += u; outY += v; }
        const length = Math.hypot(outX, outY);
        if (length) rims.push(x, y, (outX / length) * 7, (outY / length) * 7);
      }
    }
  }
  const pick = (list, size, most) => {
    const step = Math.max(1, Math.floor(list.length / size / most));
    const picked = [];
    for (let i = 0; i < list.length / size; i += step) picked.push(list.slice(i * size, (i + 1) * size));
    return picked;
  };
  const withColour = pick(spots, 2, 700).map(([x, y]) => {
    const colour = [0, 0, 0];
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) for (let c = 0; c < 3; c++) colour[c] += data[((y + v) * side + x + u) * 4 + c] / 25;
    return [x, y, ...colour];
  });
  const edgePairs = pick(rims, 4, 260);
  if (withColour.length < 60) return null;

  const shrunk = (longest) => {
    const scale = Math.min(1, longest / Math.max(source.width, source.height));
    const canvas = createCanvas(source.width * scale, source.height * scale);
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const { width, height } = canvas;
    const sharp = context.getImageData(0, 0, width, height).data;
    if (longest <= 100) return { width, height, data: sharp };
    // Average each spot with its neighbours, or glitter and fine patterns never seem to match.
    const soft = new Uint8ClampedArray(sharp.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let v = -1; v <= 1; v++) {
            const row = Math.min(height - 1, Math.max(0, y + v)) * width;
            for (let u = -1; u <= 1; u++) sum += sharp[(row + Math.min(width - 1, Math.max(0, x + u))) * 4 + c];
          }
          soft[(y * width + x) * 4 + c] = sum / 9;
        }
      }
    }
    return { width, height, data: soft };
  };
  // Lower is better. scale, x and y say where the sticker's corner and size land on this picture.
  const compare = (picture, scale, x, y, spotStep, rimStep) => {
    const { width, height, data: pixels } = picture;
    const at = (px, py) => {
      const u = Math.floor(x + px * scale);
      const v = Math.floor(y + py * scale);
      return u < 0 || v < 0 || u >= width || v >= height ? -1 : (v * width + u) * 4;
    };
    let colours = 0, counted = 0;
    for (let k = 0; k < withColour.length; k += spotStep) {
      const spot = withColour[k];
      const i = at(spot[0], spot[1]);
      colours += i < 0 ? 100 : Math.min(100, (Math.abs(pixels[i] - spot[2]) + Math.abs(pixels[i + 1] - spot[3]) + Math.abs(pixels[i + 2] - spot[4])) / 3);
      counted++;
    }
    let contrast = 0, pairs = 0;
    for (let k = 0; k < edgePairs.length; k += rimStep) {
      const [px, py, outX, outY] = edgePairs[k];
      const i = at(px - outX, py - outY);
      const o = at(px + outX, py + outY);
      contrast += i < 0 || o < 0 ? 15 : Math.min(50, (Math.abs(pixels[i] - pixels[o]) + Math.abs(pixels[i + 1] - pixels[o + 1]) + Math.abs(pixels[i + 2] - pixels[o + 2])) / 3);
      pairs++;
    }
    return { colours: colours / counted, score: colours / counted - (0.4 * contrast) / Math.max(1, pairs) };
  };

  const rough = shrunk(100);
  const longest = Math.max(area.width, area.height);
  let best = [];
  for (let size = 104; size >= 12; size /= 1.045) {
    const scale = size / longest;
    let here = null;
    for (let y = -1; y <= rough.height - area.height * scale + 1; y++) {
      for (let x = -1; x <= rough.width - area.width * scale + 1; x++) {
        const { score } = compare(rough, scale, x - area.x * scale, y - area.y * scale, 7, 5);
        if (!here || score < here.score) here = { score, scale, x: x - area.x * scale, y: y - area.y * scale };
      }
    }
    if (here) best.push(here);
  }
  best = best.sort((a, b) => a.score - b.score).slice(0, 7);

  const fine = shrunk(700);
  const grow = fine.width / rough.width;
  let winner = null;
  for (const start of best) {
    let place = { scale: start.scale * grow, x: start.x * grow, y: start.y * grow };
    let result = compare(fine, place.scale, place.x, place.y, 1, 1);
    for (let step = grow; step > 0.2; step /= 1.7) {
      for (let tries = 0, better = true; better && tries < 14; tries++) {
        better = false;
        for (const [dx, dy, ds] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          // Growing happens around the middle of the clothes, so size and place don't fight.
          const scale = place.scale + (ds * step * 2) / longest;
          const next = {
            scale,
            x: place.x + dx * step - (area.x + area.width / 2) * (scale - place.scale),
            y: place.y + dy * step - (area.y + area.height / 2) * (scale - place.scale),
          };
          const found = compare(fine, next.scale, next.x, next.y, 1, 1);
          if (found.score < result.score) { place = next; result = found; better = true; }
        }
      }
    }
    if (!winner || result.score < winner.result.score) winner = { place, result };
  }
  if (!winner || winner.result.colours > 15) return null;

  const { scale, x, y } = winner.place;
  const back = source.width / fine.width;
  const shape = createCanvas(source.width, source.height);
  const context = shape.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(alphaCanvas(clothes.map((value) => value * 255), side, side), x * back, y * back, side * scale * back, side * scale * back);
  return shape;
}
