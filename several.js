// Adding several photos: each one waits in its own small storage until it is saved or skipped, so they can carry on
// later. Their cut-outs are made one at a time, behind the form. Also spots photos that are already in the closet.

/* ---------- Storage ---------- */

// Kept apart from the closet (db.js), so nothing here can harm it. None of it goes in backups.
// waiting: { id, photo }, photos still to add. prints: { id, size, print }, tiny copies for comparing photos.
const extra = (() => {
  let opening;
  const open = () => (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("outfit-app-extra", 1);
    request.onupgradeneeded = () => {
      for (const name of ["waiting", "prints"]) request.result.createObjectStore(name, { keyPath: "id" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }));
  async function run(name, mode, work) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(name, mode);
      const request = work(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }
  return {
    ids: (name) => run(name, "readonly", (store) => store.getAllKeys()),
    all: (name) => run(name, "readonly", (store) => store.getAll()),
    get: (name, id) => run(name, "readonly", (store) => store.get(id)),
    put: (name, record) => run(name, "readwrite", (store) => store.put(record)),
    remove: (name, ids) => run(name, "readwrite", (store) => { for (const id of ids) store.delete(id); }),
  };
})();

/* ---------- Photos waiting to be added ---------- */

// A waiting photo's id becomes the piece's id, so one that was saved just before the app closed isn't added twice.
// The id holds its number, "1766600000000-0003-k2j4", which also keeps them in order.
const waitingNumber = (id) => Number(id.split("-")[1]);

async function waitingIds() {
  const ids = await extra.ids("waiting");
  const saved = ids.filter((id) => items.some((item) => item.id === id));
  if (saved.length) await extra.remove("waiting", saved);
  return ids.filter((id) => !saved.includes(id));
}

async function addSeveral(files) {
  const request = ++photoRequest;
  const inTheForm = () => request === photoRequest && $("item-dialog").open;
  $("save-item").disabled = true;
  $("form-error").textContent = "";
  let broken = 0;
  let problem = "";
  try {
    let number = waitingNumber((await waitingIds()).at(-1) ?? "0-0");
    for (const [index, file] of files.entries()) {
      if (inTheForm()) $("photo-hint").textContent = `Getting photo ${index + 1} of ${files.length} ready…`;
      let small;
      try {
        small = await shrinkPhoto(file);
      } catch {
        broken++;
        continue;
      }
      const id = `${Date.now()}-${String(++number).padStart(4, "0")}-${Math.random().toString(36).slice(2, 10)}`;
      await extra.put("waiting", { id, photo: small });
    }
    if (broken) problem = `${count(broken, "photo")} couldn't be opened. Please try a JPG or PNG.`;
  } catch (error) {
    saveFailed(error);
    problem = isFull(error) ? "Your phone is out of space for this app, so some photos were left out." : storageMessage(error);
  }
  askToKeep();
  lineOff = false; // a new batch may ask about the download again
  if (!inTheForm()) return showCarryOn();
  $("save-item").disabled = false;
  $("photo-hint").textContent = photo ? "Change photo" : "Choose or take photos";
  if ((await waitingIds()).length) await openNext();
  $("form-error").textContent = problem;
}

// Shows the next waiting photo in the form, or closes the form after the last one.
async function openNext() {
  try {
    const ids = await waitingIds();
    if (!ids.length) {
      if (draft) toast(`All ${count(draft.total, "photo")} done`);
      $("item-dialog").close();
      return;
    }
    const { id, photo: next } = await extra.get("waiting", ids[0]);
    openForm(null, { id, photo: next, number: waitingNumber(id), total: waitingNumber(ids.at(-1)) });
    joinLine(id);
  } catch (error) {
    console.warn("Waiting photos couldn't be opened", error);
    $("item-dialog").close();
    toast("The waiting photos couldn't be opened");
  }
}

$("skip-photo").addEventListener("click", async () => {
  if ($("save-item").disabled) return;
  const { id } = draft;
  $("skip-photo").disabled = $("save-item").disabled = true;
  try {
    await extra.remove("waiting", [id]);
    await openNext();
    dropCutout(id);
  } catch (error) {
    $("form-error").textContent = storageMessage(error);
  } finally {
    $("skip-photo").disabled = $("save-item").disabled = false;
  }
});

$("item-dialog").addEventListener("close", () => {
  photoRequest++;
  const left = draft?.id;
  draft = null;
  if (left) dropCutout(left);
  if (!lineRunning && !linePaused) stopCutoutWorker(); // it was kept ready for the next photo
  showCarryOn();
});

/* ---------- Cut-outs, one at a time ---------- */

const LINE_KEY = "outfit-app-cutout-line";

// Ids of pieces that still need a cut-out. Kept, so they can carry on after closing the app.
let line = [];
try {
  const kept = JSON.parse(localStorage.getItem(LINE_KEY));
  if (Array.isArray(kept)) line = kept;
} catch {}
let lineRunning = false;
let linePaused = false; // while another part of the app uses the cut-out maker
let lineOff = false; // they said no to the download, or it doesn't work here
let lineNow = null;

const inForm = (id) => $("item-dialog").open && (editing?.id ?? draft?.id) === id;

// The photo to cut out, or null when that is no longer needed.
function photoToCut(id) {
  if (inForm(id)) return cutout ? null : photo;
  const item = items.find((other) => other.id === id);
  return item && !item.cutout ? item.photo : null;
}

function setLine(ids) {
  line = ids;
  keepSetting(LINE_KEY, JSON.stringify(line));
}

function joinLine(id) {
  if (lineOff) return;
  setLine([id, ...line.filter((other) => other !== id)]); // the one on the screen goes first
  $("cutout-note").textContent = "Making the cut-out… You can save without waiting for it.";
  runLine();
}

// Stops working on a photo that was skipped or left for later.
function dropCutout(id) {
  if (lineNow === id && !photoToCut(id)) stopCutoutWorker();
}

async function runLine() {
  if (lineRunning || linePaused) return;
  lineRunning = true;
  let made = 0;
  while (line.length && !linePaused && !lineOff) {
    const id = line[0];
    const source = photoToCut(id);
    if (!source) {
      setLine(line.filter((other) => other !== id));
      continue;
    }
    lineNow = id;
    showCarryOn();
    try {
      const result = await cutOut(source);
      if (await deliver(id, source, result)) made++;
    } catch (error) {
      if (error.kind === "cancelled" && (linePaused || photoToCut(id) !== source)) continue;
      const empty = error.kind === "empty" || error.name === "EncodingError";
      if (error.unsaved) { // they have been told. It stays in line, to carry on later
        lineOff = true;
        continue;
      }
      if (inForm(id)) $("cutout-note").textContent = CUTOUT_PROBLEMS[error.kind] ?? CUTOUT_PROBLEMS.engine;
      if (empty) setLine(line.filter((other) => other !== id));
      else {
        lineOff = true;
        if (error.kind !== "offline") setLine([]); // when offline they stay for next time
      }
    }
  }
  lineNow = null;
  lineRunning = false;
  if (!draft && !linePaused) stopCutoutWorker(); // frees its memory
  if (made) await refresh();
  else showCarryOn();
}

// Puts a finished cut-out in the form, in the closet, or in both. False if it isn't wanted any more.
async function deliver(id, source, made) {
  await savingItem;
  while (adjustDialog.open) await new Promise((resolve) => adjustDialog.addEventListener("close", resolve, { once: true }));
  const colours = await findColours({ photo: source, ...made }).catch(() => []);
  await savingItem;
  if (photoToCut(id) !== source) return false;
  if (inForm(id)) showPhoto(photo, made.cutout, "cutout", made.mask);
  const item = items.find((other) => other.id === id);
  if (!item || item.photo !== source || item.cutout) return false;
  const finished = { ...item, ...made, show: "cutout", colours: item.colours.length ? item.colours : colours };
  await db.save({ items: [finished] });
  items = items.map((other) => (other.id === id ? finished : other));
  if (editing?.id === id) editing = finished;
  if (page === "closet") render();
  return true;
}

// Waits until the cut-out maker is free for the crop window or for Cut-out options.
async function pauseLine() {
  linePaused = true;
  while (lineRunning && linePaused) {
    stopCutoutWorker();
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}
function resumeLine() {
  linePaused = false;
  runLine();
}

/* ---------- Carrying on later ---------- */

// A strip above the wall: photos that are waiting, or else cut-outs that are.
let carryOnRun = 0;
async function showCarryOn() {
  const run = ++carryOnRun;
  const waiting = await waitingIds().catch(() => []);
  if (run !== carryOnRun) return;
  const cutouts = line.filter((id) => items.some((item) => item.id === id && !item.cutout)).length;
  $("carry-on").hidden = !waiting.length && !cutouts;
  $("carry-on-start").hidden = !waiting.length && lineRunning;
  $("carry-on").dataset.waiting = waiting.length;
  $("carry-on-text").textContent = waiting.length ? `${count(waiting.length, "photo")} left to add`
    : lineRunning ? `Making ${count(cutouts, "cut-out")}…` : `${count(cutouts, "cut-out")} left to make`;
}

$("carry-on-start").addEventListener("click", () => {
  lineOff = false;
  if (Number($("carry-on").dataset.waiting)) openNext();
  else runLine();
});

$("carry-on-forget").addEventListener("click", async () => {
  const waiting = Number($("carry-on").dataset.waiting);
  if (waiting) {
    if (!confirm(`Forget the ${count(waiting, "photo")} you haven't added yet? They stay in your phone's own photos.`)) return;
    try {
      await extra.remove("waiting", await waitingIds());
    } catch (error) {
      toast(storageMessage(error));
    }
  } else {
    setLine([]);
    stopCutoutWorker();
  }
  showCarryOn();
});

/* ---------- The same photo twice ---------- */

const PRINT_SIDE = 16;
const SAME_PHOTO = 5; // average difference per colour, out of 255. A copy sent through a chat app is about 1 or 2

// A photo as 16 × 16 averaged colours.
async function makePrint(url) {
  const image = await loadImage(url);
  const side = PRINT_SIDE * 8;
  const canvas = createCanvas(side, side);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, side, side);
  const { data } = context.getImageData(0, 0, side, side);
  const sums = new Float32Array(PRINT_SIDE * PRINT_SIDE * 3);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const cell = ((y >> 3) * PRINT_SIDE + (x >> 3)) * 3;
      for (let c = 0; c < 3; c++) sums[cell + c] += data[(y * side + x) * 4 + c] / 64;
    }
  }
  return Uint8Array.from(sums, Math.round);
}

const printDifference = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

// The piece whose photo looks the same, if there is one. Prints are kept, so only new pieces need work.
async function findSamePhoto(url, wanted) {
  const print = await makePrint(url);
  const kept = new Map((await extra.all("prints").catch(() => [])).map((record) => [record.id, record]));
  const gone = [...kept.keys()].filter((id) => !items.some((item) => item.id === id));
  if (gone.length) extra.remove("prints", gone).catch(() => {});
  let closest = null;
  let least = SAME_PHOTO;
  for (const item of items) {
    if (!wanted()) return null;
    let record = kept.get(item.id);
    if (record?.size !== item.photo.length) {
      try {
        record = { id: item.id, size: item.photo.length, print: await makePrint(item.photo) };
      } catch {
        continue;
      }
      extra.put("prints", record).catch(() => {});
    }
    const difference = printDifference(print, record.print);
    if (difference <= least && item.id !== editing?.id) [least, closest] = [difference, item];
  }
  return closest;
}

// Only a warning: the piece can still be saved.
async function warnSamePhoto() {
  const url = photo;
  const wanted = () => photo === url && $("item-dialog").open;
  const same = await findSamePhoto(url, wanted).catch(() => null);
  if (!same || !wanted()) return;
  const picture = createPicture(same);
  picture.alt = "";
  const text = document.createElement("span");
  text.textContent = `This looks like a photo you've already added: ${same.name || automaticName(same)}. You can still add it.`;
  $("same-photo").replaceChildren(picture, text);
  $("same-photo").hidden = false;
}
