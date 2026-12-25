// "Wore this", and the messages from pieces that haven't been worn for a while.
// `item.worn` lists the days a piece was worn, as "2026-12-25" in the phone's own time. Older pieces have none.

const MISSED_AFTER = 21; // days without being worn before a piece writes
const REST_AFTER = 7; // days before the same piece may write again
const MESSAGE_KEY = "outfit-app-message";
const MESSAGE_WIDTH = 21; // letters on a line

// The newest message: { day, id, partner, unread }, plus `sent`: the day each piece last wrote.
// It stays on this device and out of backups, because it is only a reminder.
let message = null;
try { message = JSON.parse(localStorage.getItem(MESSAGE_KEY)); } catch { /* start again */ }

const daysSince = (day) => Math.round((Date.parse(todayIs()) - Date.parse(day)) / 864e5);
const wornToday = (item) => Boolean(item.worn?.includes(todayIs()));
// A piece that was never worn counts from the day it was added.
const daysUnworn = (item) => daysSince(item.worn?.at(-1) ?? dayOf(new Date(item.addedAt)));

/* ---------- Wore this ---------- */

// Adds today to these pieces, or takes it off again if they all had it.
async function toggleWorn(pieces) {
  const day = todayIs();
  const undo = pieces.every(wornToday);
  const changed = pieces.map((item) => {
    const others = (item.worn ?? []).filter((other) => other !== day);
    return { ...item, worn: undo ? others : [...others, day].sort() };
  });
  try {
    await db.save({ items: changed });
  } catch (error) {
    toast(storageMessage(error));
    return false;
  }
  pieces.forEach((item, i) => { item.worn = changed[i].worn; }); // the same objects are in use on every page
  render(); // the MISS ME? sign
  updateWorn();
  return true;
}

const piecesOf = (look) => ROW_TYPES.map((type) => items.find(({ id }) => id === look[type])).filter(Boolean);

function showWorn(button, pieces) {
  const worn = pieces.length > 0 && pieces.every(wornToday);
  button.textContent = worn ? "Worn today" : "Wore this";
  button.setAttribute("aria-pressed", worn);
  button.disabled = !pieces.length;
}

function updateWorn() {
  showWorn($("wore-outfit"), piecesOf(chosen));
  if (lookForm) showWorn($("wore-look"), piecesOf(lookForm.pieces));
  if (!editing) return;
  showWorn($("wore-item"), [editing]);
  const last = editing.worn?.at(-1);
  $("last-worn").textContent = !last ? "Not worn yet" : wornToday(editing) ? "Last worn today"
    : `Last worn ${new Date(`${last}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

$("wore-outfit").addEventListener("click", async () => {
  if (shuffling || !await toggleWorn(piecesOf(chosen))) return;
  const worn = piecesOf(chosen).every(wornToday);
  flashDisplay(worn ? "WORN TODAY" : "NOT WORN");
  $("mix-status").textContent = worn ? "Saved as worn today" : "No longer worn today";
});
$("wore-look").addEventListener("click", () => toggleWorn(piecesOf(lookForm.pieces)));
$("wore-item").addEventListener("click", () => toggleWorn([editing]));

/* ---------- Messages ---------- */

const messagePiece = () => items.find(({ id }) => id === message?.id);
const missesYou = (item) => item.id === message?.id && !wornToday(item) && daysUnworn(item) >= (message.test ? 0 : MISSED_AFTER);

// Writes today's message if there isn't one yet and a piece has something to say. Returns whether it did.
function writeMessage(test = false) {
  if (!test && message?.day === todayIs()) return false;
  const sent = message?.sent ?? {};
  const rested = (item) => !sent[item.id] || daysSince(sent[item.id]) >= REST_AFTER;
  const [piece] = items.filter((item) => test || (daysUnworn(item) >= MISSED_AFTER && rested(item)))
    .sort((a, b) => daysUnworn(b) - daysUnworn(a));
  if (!piece) return false;
  message = { day: todayIs(), id: piece.id, partner: findPartner(piece)?.id ?? null, unread: true, sent: { ...sent, [piece.id]: todayIs() } };
  // Forget pieces that have rested, so this list stays short.
  for (const [id, day] of Object.entries(message.sent)) if (daysSince(day) >= REST_AFTER) delete message.sent[id];
  if (test) message.test = true;
  storeMessage();
  return true;
}

function storeMessage() {
  localStorage.setItem(MESSAGE_KEY, JSON.stringify(message));
  showUnread();
}

// The count on the envelope, on every page.
function showUnread() {
  const unread = message?.unread && messagePiece() ? 1 : 0;
  $("unread").hidden = !unread;
  $("unread").textContent = unread;
  $("open-messages").setAttribute("aria-label", unread ? `Messages, ${unread} new` : "Messages");
}

// Something to wear it with: from a saved look if there is one, or else a piece in the same style.
function findPartner(piece) {
  const type = piece.type === "bottom" ? "top" : "bottom";
  const look = looksUsing(piece.id)[0];
  const others = items.filter((item) => item.type === type);
  return others.find(({ id }) => id === look?.[type]) ?? others.find(({ style }) => style === piece.style) ?? others[0];
}

// "heels", "lucky jeans" or "pink top": the piece's own name if it is short, or a word for what it is.
function nickname(item) {
  const plain = item.name?.normalize("NFD").replace(/\p{M}/gu, "").replace(/’/g, "'").toUpperCase() ?? "";
  if (plain && plain.length <= 16 && [...plain].every((letter) => Object.hasOwn(DOTS, letter))) return plain.replace(/^(MY|THE) /, "");
  const word = pieceName(item);
  return (word === item.type ? `${item.colour} ${word === "bottom" ? "bottoms" : word}` : word).toUpperCase();
}
// "Style them" for heels and jeans, "Style it" for a skirt or a dress.
const isPlural = (item) => item.type === "shoes" || pieceName(item) === "bottom" || /[^s]s$/.test(pieceName(item));

function renderMessage() {
  const piece = messagePiece();
  $("no-messages").hidden = Boolean(piece);
  for (const part of ["message-piece", "message-panel", "answers"]) $(part).hidden = !piece;
  drawDots($("message-title"), message?.unread && piece ? "1 NEW MESSAGE" : "MESSAGES");
  showTime();
  if (!piece) return; // none yet, or the closet is still loading
  if (message.unread) {
    message.unread = false;
    storeMessage();
  }
  const partner = items.find(({ id }) => id === message.partner);
  const weeks = Math.max(MISSED_AFTER / 7, Math.floor(daysUnworn(piece) / 7));
  const from = `FROM: YOUR ${nickname(piece)}`;
  const text = `MISS ME? YOU HAVEN'T WORN ME IN ${weeks} WEEKS. ${partner ? `I'D LOOK SO GOOD WITH YOUR ${nickname(partner)}. ` : ""}XOXO`;

  const image = createPicture(piece);
  image.alt = describe(piece);
  $("message-piece").replaceChildren(image);
  fit($("message-piece"));
  $("message-from").replaceChildren(...dotLines(from));
  $("message-text").replaceChildren(...dotLines(text));
  $("message-words").textContent = `${from}. ${text}`;
  $("style-now").textContent = `Style ${isPlural(piece) ? "them" : "it"} now`;
}

function dotLines(text) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (longer.length <= MESSAGE_WIDTH) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines.map((line) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawDots(svg, line);
    svg.style.width = `${(line.length * 6 - 1) / (MESSAGE_WIDTH * 6 - 1) * 100}%`;
    return svg;
  });
}

// The time as 12:42, without am or pm.
const clock = () => new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  .match(/\d+\D\d+/)?.[0].replace(/\D/, ":") ?? "";
const showTime = () => drawDots($("message-time"), clock());
setInterval(() => { if (page === "message") showTime(); }, 5000);

// Runs when the app opens, and when it comes back to the screen on a new day.
function checkMessages() {
  if (!items.length || document.querySelector("dialog[open]") || editingLook || waitingKey || shuffling) return;
  // For trying it out on a computer: http://localhost:8000/?message shows one straight away.
  const test = ["localhost", "127.0.0.1"].includes(location.hostname) && location.search === "?message" && !checkMessages.tested;
  checkMessages.tested = true;
  if (writeMessage(test)) render(); // the MISS ME? sign
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  checkMessages();
  // Phones can keep an app open for days, so a new day closes the phone too, unless something is half done.
  if (items.length && !document.querySelector("dialog[open]") && !editingLook && !waitingKey && !shuffling && closePhone()) renderCover();
});

$("style-now").addEventListener("click", () => {
  const piece = messagePiece();
  for (const type of ROW_TYPES) locked[type] = type === piece.type;
  chosen[piece.type] = piece.id;
  const partner = items.find(({ id }) => id === message.partner);
  if (partner) chosen[partner.type] = partner.id;
  earlier.length = 0;
  renderMix();
  location.replace("#mix"); // so the back button doesn't return to an answered message
});
$("not-today").addEventListener("click", () => location.replace("#mix"));
