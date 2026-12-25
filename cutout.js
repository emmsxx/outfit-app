// Cut-out stickers: removes the background from a photo on this device. Photos are never sent anywhere.
// Nothing here is downloaded or loaded until someone asks for a cut-out.

// To swap a model, change its entry here (see models/README.md). Give new files new names.
// bytes: exact file size. size: width and height the model expects. mean, std: how it expects colours.
const CUTOUT_MODELS = {
  big: {
    name: "Best quality", file: "models/u2net-compressed.onnx", bytes: 44173029,
    size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225],
  },
  small: {
    name: "Smaller", file: "models/u2net-small.onnx", bytes: 4574861,
    size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225],
  },
};
const ENGINE_FOLDER = "vendor/onnxruntime-web-1.31.1/";
const ENGINE = [
  { file: `${ENGINE_FOLDER}ort.wasm.bundle.min.mjs`, bytes: 77024 },
  { file: `${ENGINE_FOLDER}ort-wasm-simd-threaded.wasm`, bytes: 14848852 },
];

const CUTOUT_CACHE = "outfit-app-cutouts"; // separate from the app's own files in sw.js
const CUTOUT_MODEL_KEY = "outfit-app-cutout-model";
const CUTOUT_RUNNING_KEY = "outfit-app-cutout-running";
const CUTOUT_TIMEOUT = 180000;

// Every sticker is the same square with the same space around the clothes, so sizes match.
const STICKER_SIDE = 640;
const STICKER_PADDING = 44; // includes room for the outline and shadow
const STICKER_OUTLINE = 6;

// kind: "empty" nothing found, "engine" the model failed, "download", "offline", "cancelled"
class CutoutError extends Error {
  constructor(kind, details = "") {
    super(`${kind} ${details}`);
    this.kind = kind;
  }
}

const CUTOUT_PROBLEMS = {
  empty: "I couldn't find anything to cut out. Try cropping closer.",
  engine: "The cut-out didn't work on this device.",
  download: "The download didn't finish. Please try again.",
  offline: "You're offline, and cut-outs need a one-time download first.",
  cancelled: "",
};
const ORIGINAL_KEPT = "Your original photo is safe, and you can use it as it is.";

const absolute = (file) => new URL(file, document.baseURI).href;
const megabytes = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

function chosenModel() {
  const saved = localStorage.getItem(CUTOUT_MODEL_KEY);
  return Object.hasOwn(CUTOUT_MODELS, saved) ? saved : "big";
}

/* ---------- Downloading ---------- */

async function missingFiles(key) {
  if (!("caches" in window)) throw new CutoutError("engine", "no storage for downloads");
  const cache = await caches.open(CUTOUT_CACHE);
  const files = [...ENGINE, CUTOUT_MODELS[key]];
  const found = await Promise.all(files.map(({ file }) => cache.match(absolute(file))));
  return files.filter((_, index) => !found[index]);
}

const totalBytes = (files) => files.reduce((sum, { bytes }) => sum + bytes, 0);

async function downloadFiles(files, onProgress, signal) {
  const cache = await caches.open(CUTOUT_CACHE);
  const total = totalBytes(files);
  let received = 0;
  for (const { file, bytes } of files) {
    const response = await fetch(absolute(file), { cache: "no-store", signal });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      onProgress((received + size) / total);
    }
    if (size !== bytes) throw new Error(`${file}: expected ${bytes} bytes, got ${size}`);
    await cache.put(absolute(file), new Response(new Blob(chunks)));
    received += size;
  }
  // Clear out models and engines this version of the app no longer uses.
  const used = [...ENGINE, ...Object.values(CUTOUT_MODELS)].map(({ file }) => absolute(file));
  for (const request of await cache.keys()) {
    if (!used.includes(request.url)) await cache.delete(request);
  }
}

// Makes sure the model is on this device, asking first. Resolves to the model to use, which is
// a different one if they picked it. Throws "cancelled" if they said no.
async function ensureDownloaded(key) {
  let files = await missingFiles(key);
  if (!files.length) return key;
  if (!navigator.onLine) throw new CutoutError("offline");

  const smallFiles = key === "small" ? null : await missingFiles("small");
  const dialog = $("download-dialog");
  const controller = new AbortController();
  $("download-text").textContent = `Making cut-outs needs a one-time download of ${megabytes(totalBytes(files))}. `
    + "After that it works offline, and your photos never leave this device.";
  $("download-small").hidden = !smallFiles;
  if (smallFiles) {
    $("download-small").textContent = smallFiles.length
      ? `Use the smaller one (${megabytes(totalBytes(smallFiles))})`
      : "Use the smaller one (already downloaded)";
  }
  $("download-start").textContent = `Download ${megabytes(totalBytes(files))}`;
  $("download-progress").hidden = true;
  $("download-message").textContent = "";
  for (const id of ["download-start", "download-small"]) $(id).disabled = false;
  dialog.showModal();

  return new Promise((resolve, reject) => {
    let finished = null;
    const start = async () => {
      for (const id of ["download-start", "download-small"]) $(id).disabled = true;
      $("download-progress").hidden = false;
      $("download-progress").value = 0;
      $("download-message").textContent = "Downloading…";
      try {
        await downloadFiles(files, (part) => { $("download-progress").value = part; }, controller.signal);
        navigator.storage?.persist?.();
        finished = key;
        dialog.close();
      } catch (error) {
        if (controller.signal.aborted) return;
        console.warn("Download failed", error);
        $("download-progress").hidden = true;
        $("download-message").textContent = error.name === "QuotaExceededError"
          ? "There isn't enough space on this device."
          : CUTOUT_PROBLEMS.download;
        for (const id of ["download-start", "download-small"]) $(id).disabled = false;
      }
    };
    $("download-start").onclick = start;
    $("download-small").onclick = () => {
      key = "small";
      files = smallFiles;
      setModel("small");
      $("download-small").hidden = true;
      start();
    };
    dialog.onclose = () => {
      controller.abort();
      if (finished) resolve(finished);
      else reject(new CutoutError("cancelled"));
    };
  });
}

/* ---------- Running the model ---------- */

let cutoutWorker = null;
let stopRun = null; // rejects the run in progress

// Also frees the model's memory, so call it when the work is done.
function stopCutoutWorker() {
  cutoutWorker?.terminate();
  cutoutWorker = null;
  stopRun?.(new CutoutError("cancelled"));
  stopRun = null;
}

async function runModel(key, input) {
  const { file, size } = CUTOUT_MODELS[key];
  // If the phone closes the whole app for using too much memory, this is still here next time.
  localStorage.setItem(CUTOUT_RUNNING_KEY, key);
  let timer;
  try {
    cutoutWorker ??= new Worker("cutout-worker.js");
    const worker = cutoutWorker;
    return await new Promise((resolve, reject) => {
      stopRun = reject;
      const fail = (details) => reject(new CutoutError("engine", details));
      timer = setTimeout(() => fail("took too long"), CUTOUT_TIMEOUT);
      worker.onerror = (event) => fail(event.message);
      worker.onmessage = ({ data }) => (data.mask ? resolve(data.mask) : fail(data.error));
      worker.postMessage({
        cacheName: CUTOUT_CACHE,
        engineUrl: absolute(ENGINE[0].file),
        wasmUrl: absolute(ENGINE[1].file),
        modelUrl: absolute(file),
        input, size,
      }, [input.buffer]);
    });
  } catch (error) {
    stopRun = null;
    if (error.kind !== "cancelled") {
      console.warn("Cut-out failed", error);
      stopCutoutWorker(); // it may be in a bad state
    }
    throw error;
  } finally {
    clearTimeout(timer);
    stopRun = null;
    localStorage.removeItem(CUTOUT_RUNNING_KEY);
  }
}

/* ---------- From photo to sticker ---------- */

const WHOLE_PHOTO = { x: 0, y: 0, width: 1, height: 1 };

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Returns a transparent sticker, and its mask. crop is in fractions of the photo.
async function makeSticker(photoUrl, crop, key) {
  const image = await loadImage(photoUrl);
  const source = createCanvas(image.naturalWidth * crop.width, image.naturalHeight * crop.height);
  source.getContext("2d").drawImage(image, -image.naturalWidth * crop.x, -image.naturalHeight * crop.y);

  const { size } = CUTOUT_MODELS[key];
  const mask = cleanMask(await runModel(key, toModelInput(source, CUTOUT_MODELS[key])), size);

  const maskCanvas = createCanvas(size, size);
  const maskContext = maskCanvas.getContext("2d");
  const pixels = maskContext.createImageData(size, size);
  mask.values.forEach((value, i) => { pixels.data[i * 4 + 3] = value * 255; });
  maskContext.putImageData(pixels, 0, 0);

  const clothes = createCanvas(source.width, source.height);
  const context = clothes.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(maskCanvas, 0, 0, clothes.width, clothes.height);

  // The same shape on the whole photo, for adjusting it later (adjust.js).
  const whole = createCanvas(image.naturalWidth, image.naturalHeight);
  whole.getContext("2d").drawImage(maskCanvas, whole.width * crop.x, whole.height * crop.y, source.width, source.height);

  const cutout = drawSticker(clothes, {
    x: (mask.left / size) * clothes.width,
    y: (mask.top / size) * clothes.height,
    width: ((mask.right - mask.left) / size) * clothes.width,
    height: ((mask.bottom - mask.top) / size) * clothes.height,
  });
  return { cutout, mask: whole.toDataURL("image/png") };
}

function toModelInput(source, { size, mean, std }) {
  const small = createCanvas(size, size);
  const context = small.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size);
  let brightest = 1;
  for (let i = 0; i < data.length; i++) if (i % 4 !== 3 && data[i] > brightest) brightest = data[i];
  const input = new Float32Array(3 * size * size);
  for (let i = 0; i < size * size; i++) {
    for (let c = 0; c < 3; c++) input[c * size * size + i] = (data[i * 4 + c] / brightest - mean[c]) / std[c];
  }
  return input;
}

// Groups touching pixels that aren't 0. Returns each pixel's group (0 for none) and how many of a group's pixels
// are above `solid`.
function findGroups(values, width, height, solid) {
  const group = new Int32Array(width * height);
  const areas = [0];
  for (let start = 0; start < values.length; start++) {
    if (group[start] || values[start] === 0) continue;
    const id = areas.length;
    let area = 0;
    const stack = [start];
    group[start] = id;
    while (stack.length) {
      const i = stack.pop();
      if (values[i] > solid) area++;
      const x = i % width;
      for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (next < 0 || next >= values.length || group[next] || values[next] === 0) continue;
        group[next] = id;
        stack.push(next);
      }
    }
    areas.push(area);
  }
  return { group, areas };
}

// Sharpens faint smudges into a clear edge, drops stray specks, and finds the clothes' position.
function cleanMask(raw, size) {
  let low = Infinity;
  let high = -Infinity;
  for (const value of raw) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (!(high - low > 0.1)) throw new CutoutError("empty");
  const values = raw.map((value) => {
    const part = Math.min(1, Math.max(0, ((value - low) / (high - low) - 0.25) / 0.5));
    return part * part * (3 - 2 * part);
  });

  // Shoes are often two groups, so keep every fairly large one.
  const { group, areas } = findGroups(values, size, size, 0.5);
  const largest = areas.reduce((most, area) => Math.max(most, area), 0);
  if (largest < size * size * 0.005) throw new CutoutError("empty");

  let left = size, top = size, right = 0, bottom = 0;
  for (let i = 0; i < values.length; i++) {
    if (areas[group[i]] < largest * 0.1) values[i] = 0;
    if (values[i] === 0) continue;
    const x = i % size;
    const y = Math.floor(i / size);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  return { values, left, top, right, bottom };
}

function drawSticker(clothes, area) {
  const space = STICKER_SIDE - 2 * STICKER_PADDING;
  const scale = space / Math.max(area.width, area.height);
  const width = area.width * scale;
  const height = area.height * scale;
  const place = [
    clothes, area.x, area.y, area.width, area.height,
    (STICKER_SIDE - width) / 2, (STICKER_SIDE - height) / 2, width, height,
  ];

  const white = createCanvas(STICKER_SIDE, STICKER_SIDE);
  const whiteContext = white.getContext("2d");
  whiteContext.drawImage(...place);
  whiteContext.globalCompositeOperation = "source-in";
  whiteContext.fillStyle = "#fff";
  whiteContext.fillRect(0, 0, STICKER_SIDE, STICKER_SIDE);

  const outline = createCanvas(STICKER_SIDE, STICKER_SIDE);
  const outlineContext = outline.getContext("2d");
  for (let step = 0; step < 32; step++) {
    const angle = (step / 32) * 2 * Math.PI;
    outlineContext.drawImage(white, Math.cos(angle) * STICKER_OUTLINE, Math.sin(angle) * STICKER_OUTLINE);
  }

  const sticker = createCanvas(STICKER_SIDE, STICKER_SIDE);
  const context = sticker.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.shadowColor = "rgb(90 16 64 / 35%)";
  context.shadowBlur = 16;
  context.shadowOffsetY = 6;
  context.drawImage(outline, 0, 0);
  context.shadowColor = "transparent";
  context.drawImage(...place);
  return sticker.toDataURL("image/webp", 0.88); // iPhones make a PNG here instead
}

// The whole job: downloads if needed (asking first), and offers the smaller model if the big one fails.
async function cutOut(photoUrl, crop = WHOLE_PHOTO) {
  for (;;) {
    const key = await ensureDownloaded(chosenModel());
    try {
      return await makeSticker(photoUrl, crop, key);
    } catch (error) {
      const canFallBack = error.kind === "engine" && key !== "small";
      if (!canFallBack || !(await offerSmallModel())) throw error;
    }
  }
}

/* ---------- Choosing a model ---------- */

function setModel(key) {
  localStorage.setItem(CUTOUT_MODEL_KEY, key);
  if (cutoutWorker && !stopRun) stopCutoutWorker();
  showModelChoice();
}

function showModelChoice() {
  for (const input of document.getElementsByName("cutout-model")) input.checked = input.value === chosenModel();
}

for (const [key, model] of Object.entries(CUTOUT_MODELS)) {
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "cutout-model";
  input.value = key;
  input.addEventListener("change", () => setModel(key));
  const text = document.createElement("span");
  text.textContent = `${model.name} (${megabytes(totalBytes([...ENGINE, model]))})`;
  const label = document.createElement("label");
  label.append(input, text);
  $("model-choice").append(label);
}

// Resolves to true if they switched to the smaller model.
function offerSmallModel() {
  const dialog = $("fallback-dialog");
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () => {
      const agreed = dialog.returnValue === "small";
      if (agreed) setModel("small");
      resolve(agreed);
    };
  });
}

/* ---------- Cropping ---------- */

const MIN_CROP = 96; // screen pixels, so both corners stay easy to grab
let cropRun = 0;

// A box to drag over a picture. Places are fractions of `area`. Also used by adjust.js.
function createCropper(area, box, busy) {
  let crop = { ...WHOLE_PHOTO };

  function set(next) {
    crop = next;
    for (const [side, value] of Object.entries({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })) {
      box.style[side] = `${value * 100}%`;
    }
  }

  // Moves the chosen edges by a fraction of the photo. "move" shifts the whole box.
  function change(from, edges, dx, dy) {
    const room = area.getBoundingClientRect();
    const minWidth = Math.min(from.width, MIN_CROP / room.width);
    const minHeight = Math.min(from.height, MIN_CROP / room.height);
    const limit = (value, low, high) => Math.min(high, Math.max(low, value));
    let left = from.x, top = from.y, right = from.x + from.width, bottom = from.y + from.height;
    if (edges === "move") {
      const x = limit(dx, -left, 1 - right);
      const y = limit(dy, -top, 1 - bottom);
      left += x; right += x; top += y; bottom += y;
    } else {
      if (edges.includes("w")) left = limit(left + dx, 0, right - minWidth);
      if (edges.includes("e")) right = limit(right + dx, left + minWidth, 1);
      if (edges.includes("n")) top = limit(top + dy, 0, bottom - minHeight);
      if (edges.includes("s")) bottom = limit(bottom + dy, top + minHeight, 1);
    }
    set({ x: left, y: top, width: right - left, height: bottom - top });
  }

  box.addEventListener("pointerdown", (event) => {
    if (busy()) return;
    event.preventDefault();
    const room = area.getBoundingClientRect();
    const edges = event.target.dataset.edges ?? "move";
    const from = { ...crop };
    box.setPointerCapture(event.pointerId);
    box.focus({ preventScroll: true });
    const drag = (moved) => {
      if (moved.pointerId !== event.pointerId) return;
      change(from, edges, (moved.clientX - event.clientX) / room.width, (moved.clientY - event.clientY) / room.height);
    };
    const stop = (ended) => {
      if (ended.pointerId !== event.pointerId) return;
      box.removeEventListener("pointermove", drag);
      box.removeEventListener("pointerup", stop);
      box.removeEventListener("pointercancel", stop);
    };
    box.addEventListener("pointermove", drag);
    box.addEventListener("pointerup", stop);
    box.addEventListener("pointercancel", stop);
  });

  // Arrow keys move the box. With Shift, they resize it.
  box.addEventListener("keydown", (event) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
    if (dx === undefined || busy()) return;
    event.preventDefault();
    change(crop, event.shiftKey ? "se" : "move", dx * 0.03, dy * 0.03);
  });

  return { set, get: () => crop };
}

const cropper = createCropper($("crop-area"), $("crop-box"), () => $("crop-start").disabled);

$("make-cutout").addEventListener("click", () => {
  cropper.set({ ...WHOLE_PHOTO });
  $("crop-photo").src = photo;
  $("crop-message").textContent = "";
  $("crop-start").disabled = false;
  $("crop-dialog").showModal();
  pauseLine(); // several.js
});

$("crop-start").addEventListener("click", async () => {
  const run = ++cropRun;
  $("crop-start").disabled = true;
  $("crop-message").textContent = "Cutting out… this can take a little while.";
  try {
    await pauseLine();
    const made = await cutOut(photo, cropper.get());
    if (run !== cropRun) return;
    showPhoto(photo, made.cutout, "cutout", made.mask);
    $("crop-dialog").close();
  } catch (error) {
    if (run !== cropRun) return;
    const problem = CUTOUT_PROBLEMS[error.kind] ?? CUTOUT_PROBLEMS.engine;
    $("crop-message").textContent = problem && `${problem} ${ORIGINAL_KEPT}`;
    $("crop-start").disabled = false;
  }
});

$("crop-dialog").addEventListener("close", () => {
  cropRun++;
  stopCutoutWorker();
  resumeLine();
});

/* ---------- Converting pieces already in the closet ---------- */

let converting = false;

$("open-cutouts").addEventListener("click", () => {
  $("convert-message").textContent = "";
  showModelChoice();
  showConvertCount();
  $("cutouts-dialog").showModal();
});

const withoutCutout = () => items.filter((item) => !item.cutout);

function showConvertCount() {
  const left = withoutCutout().length;
  $("convert-count").textContent = left
    ? `${count(left, "piece")} without a cut-out.`
    : items.length ? "Every piece has a cut-out." : "Your closet is empty.";
  $("convert-start").hidden = !left || converting;
  $("convert-stop").hidden = !converting;
  $("model-choice").disabled = converting;
}

// One piece at a time, saving each before starting the next, so nothing is lost if it stops.
async function convertAll() {
  const waiting = withoutCutout().map((item) => item.id);
  let finished = 0;
  let skipped = 0;
  let problem = "";
  converting = true;
  showConvertCount();
  await pauseLine(); // several.js
  for (const [index, id] of waiting.entries()) {
    $("convert-message").textContent = `Making cut-out ${index + 1} of ${waiting.length}…`;
    const item = items.find((candidate) => candidate.id === id);
    let made;
    try {
      made = await cutOut(item.photo);
    } catch (error) {
      if (error.kind === "empty" || error.name === "EncodingError") {
        skipped++;
        continue;
      }
      problem = CUTOUT_PROBLEMS[error.kind] ?? CUTOUT_PROBLEMS.engine;
      break;
    }
    if (!converting) break;
    try {
      const colours = item.colours.length ? item.colours : await findColours({ ...item, ...made }).catch(() => []);
      const converted = { ...item, ...made, show: "cutout", colours };
      await db.save({ items: [converted] });
      items[items.indexOf(item)] = converted;
      finished++;
      showConvertCount();
    } catch (error) {
      problem = storageMessage(error);
      break;
    }
  }
  converting = false;
  stopCutoutWorker();
  resumeLine();
  await refresh();
  showConvertCount();
  $("convert-message").textContent = [
    problem,
    `Made ${count(finished, "cut-out")}.`,
    skipped && `Couldn't find the clothes in ${count(skipped, "photo")}. Open ${skipped === 1 ? "it" : "them"} from your closet to crop and try again.`,
    "Your original photos are all kept.",
  ].filter(Boolean).join(" ");
}

$("convert-start").addEventListener("click", convertAll);

function stopConverting() {
  if (!converting) return;
  converting = false;
  stopCutoutWorker();
}
$("convert-stop").addEventListener("click", stopConverting);
$("cutouts-dialog").addEventListener("close", stopConverting);

/* ---------- After a crash ---------- */

// Leaving the page normally isn't a crash.
addEventListener("pagehide", () => localStorage.removeItem(CUTOUT_RUNNING_KEY));

const crashedModel = localStorage.getItem(CUTOUT_RUNNING_KEY);
localStorage.removeItem(CUTOUT_RUNNING_KEY);
if (crashedModel === "big" && chosenModel() === "big") {
  addEventListener("DOMContentLoaded", () => offerSmallModel());
}
