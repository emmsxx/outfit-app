// Protects the closet: asks the browser to keep the app's storage, says so when a save fails, shows how much space is
// used, and gently reminds them to back up.

/* ---------- Saves that fail ---------- */

// db.js calls this for every change to the closet that fails, and keepSetting() for everything else.
function saveFailed(error) {
  console.warn("Not saved", error);
  $("unsaved-text").textContent = isFull(error)
    ? "Your phone is out of space for this app. Make some room, for example by deleting photos or apps you don't need, then try again."
    : "Something went wrong while saving. Please try again. If it keeps happening, close the app and open it again.";
  if (!$("unsaved-dialog").open) $("unsaved-dialog").showModal(); // on top of any other window
}
const isFull = (error) => error?.name === "QuotaExceededError";

// Use this instead of localStorage.setItem, which stops everything after it when there is no room.
function keepSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    saveFailed(error);
  }
}

/* ---------- Keeping the storage ---------- */

// Without this, a browser may clear the closet when the phone runs low on space. Some browsers ask the person, most
// decide by themselves, and more often say yes once the app is on the home screen. True once it is promised.
async function askToKeep() {
  try {
    return await navigator.storage.persisted() || await navigator.storage.persist();
  } catch {
    return false; // an old browser
  }
}

const formatSize = (bytes) => {
  const size = bytes / 1e6;
  return size < 0.1 ? "less than 0.1 MB" : size < 1000 ? `${size.toFixed(size < 10 ? 1 : 0)} MB` : `${(size / 1000).toFixed(1)} GB`;
};

// Pictures are nearly all of it, and each letter of a picture takes one byte.
const closetSize = () => items.reduce((sum, { photo, cutout, mask }) => sum + [photo, cutout, mask].reduce((size, picture) => size + (picture?.length ?? 0), 0), 0);

async function showStorage() {
  const clothes = closetSize();
  const { usage = 0, quota = 0 } = await navigator.storage?.estimate?.().catch(() => ({})) ?? {};
  // The rest is the app itself and the cut-out maker.
  $("space-used").textContent = `${formatSize(Math.max(usage, clothes))}, of which clothes ${formatSize(clothes)}${quota && usage > quota * 0.9 ? ". Nearly full!" : ""}`;
  const kept = await navigator.storage?.persisted?.().catch(() => false) ?? false;
  $("kept-safe").textContent = kept ? "On: your browser won't clear it by itself" : "Not yet. It helps to add the app to your home screen";
  $("ask-to-keep").hidden = kept;
}

$("ask-to-keep").addEventListener("click", async () => {
  if (!await askToKeep()) $("backup-message").textContent = "Your browser said not yet. Your closet still works, and a backup keeps it safe.";
  showStorage();
});

/* ---------- The reminder to back up ---------- */

const REMIND_PIECES = 10;
const REMIND_DAYS = 14;
const LATER_DAYS = 3; // how long the cross on the reminder hides it
const BACKUP_LATER_KEY = "outfit-app-backup-later"; // when it may come back, in milliseconds

const lastBackup = () => Date.parse(localStorage.getItem(LAST_BACKUP_KEY)) || 0;
const piecesSinceBackup = () => items.filter((item) => item.addedAt > lastBackup()).length;

// What the reminder says, or null when there is no need for one.
function backupReminder(now = Date.now()) {
  if (!items.length || now < Number(localStorage.getItem(BACKUP_LATER_KEY))) return null;
  const pieces = piecesSinceBackup();
  if (pieces >= REMIND_PIECES) return `${count(pieces, "new piece")} to back up`;
  // Someone who never made a backup counts from their first piece.
  const days = Math.floor((now - (lastBackup() || Math.min(...items.map((item) => item.addedAt)))) / 864e5);
  if (days < REMIND_DAYS) return null;
  return lastBackup() ? `Last backup: ${days} days ago` : "No backup made yet";
}

// A strip above the closet wall, and a dot on Settings for the other pages.
function showReminder() {
  const text = backupReminder();
  $("backup-strip").hidden = $("backup-dot").hidden = !text;
  $("backup-strip-text").textContent = text ?? "";
  $("open-settings").setAttribute("aria-label", text ? "Settings, time to back up" : "Settings");
}

$("backup-strip-start").addEventListener("click", async () => toast(await makeBackup()));
$("backup-strip-later").addEventListener("click", () => {
  keepSetting(BACKUP_LATER_KEY, Date.now() + LATER_DAYS * 864e5);
  showReminder();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) showReminder(); });
