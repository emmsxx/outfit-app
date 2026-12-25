// "Wore this", and a message a day from a piece in the closet. What they say is in lines.js.
// `item.worn` lists the days a piece was worn, as "2026-12-25" in the phone's own time. Older pieces have none.

const MISSED_AFTER = 21; // days without being worn before a piece feels forgotten
const MESSAGES_KEY = "outfit-app-messages";
const DAILY_KEY = "outfit-app-daily"; // "off", or not there
const MESSAGES_MAX = 30;
const LINE_WIDTH = 20; // letters on a dotted line

// Newest first: { day, item, name, text, line, unread, answer }. The words are kept as they were sent, and `line` is
// the unfilled line from lines.js, to avoid repeats. `answer` is "wear", "no" or null.
let messages = [];
try { messages = JSON.parse(localStorage.getItem(MESSAGES_KEY)) ?? []; } catch { /* start again */ }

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

/* ---------- Writing a message ---------- */

const itemOf = (message) => items.find(({ id }) => id === message?.item);
const shownMessages = () => messages.filter(itemOf); // a deleted piece takes its messages along
const missesYou = (item) => item === itemOf(shownMessages()[0]) && !wornToday(item) && daysUnworn(item) >= MISSED_AFTER;

// Picks one at random. A higher weight makes it more likely.
function pick(list, weight = () => 1) {
  let left = Math.random() * list.reduce((sum, entry) => sum + weight(entry), 0);
  return list.find((entry) => (left -= weight(entry)) < 0) ?? list.at(-1);
}

// Something to wear it with: from a saved look if there is one, or else a piece in the same style.
function findPartner(piece) {
  const type = piece.type === "bottom" ? "top" : "bottom";
  const look = looksUsing(piece.id)[0];
  const others = items.filter((item) => item.type === type);
  return others.find(({ id }) => id === look?.[type]) ?? others.find(({ occasions }) => occasions.some((id) => piece.occasions.includes(id))) ?? others[0];
}

// Words that can be drawn in dots, or nothing if they can't or are too long.
function drawable(text = "") {
  const plain = text.normalize("NFD").replace(/\p{M}/gu, "").replace(/’/g, "'").trim();
  return plain.length <= 16 && [...plain.toUpperCase()].every((letter) => Object.hasOwn(DOTS, letter)) ? plain : "";
}

// What follows "your": its own short name, or a word such as "heels" or "pink top".
function nickname(item) {
  const name = drawable(item.name).replace(/^(my|the) /i, "");
  if (name) return name;
  const word = pieceName(item);
  return word !== item.type ? word : [item.colours[0], word === "bottom" ? "bottoms" : word].filter(Boolean).join(" ");
}

// Everything the app really knows about a piece: `is` decides which lines are true, `gaps` fills them in.
function factsAbout(item) {
  const today = todayIs();
  const worn = item.worn ?? [];
  const month = worn.filter((day) => day.slice(0, 7) === today.slice(0, 7)).length;
  const days = daysUnworn(item);
  const age = daysSince(dayOf(new Date(item.addedAt)));
  const inLooks = looksUsing(item.id);
  const look = inLooks.map((saved) => drawable(saved.name)).find(Boolean);
  const partner = findPartner(item);
  const kinds = items.filter(({ type }) => type === item.type).length;
  const weekday = new Date().getDay();
  const word = pieceName(item);
  const colour = item.colours[0]; // the main one, if they chose any
  const goesTo = (id) => item.occasions.includes(id);
  return {
    is: {
      any: true,
      partner: Boolean(partner),
      waited: days >= 7,
      missed: worn.length > 0 && days >= MISSED_AFTER,
      never: !worn.length && age >= 7,
      fresh: age < 7,
      often: month >= 3,
      yesterday: days === 1 && worn.length > 0,
      regular: worn.length >= 5,
      popular: inLooks.length >= 2,
      named: Boolean(look),
      unsaved: looks.length >= 3 && !inLooks.length,
      crowd: items.length >= 5,
      rivals: kinds >= 4,
      coloured: Boolean(colour) && colour !== "multicolour",
      [colour]: true, // black, pink, red and white have lines
      casual: goesTo("casual") && !goesTo("going-out"),
      dressy: goesTo("going-out") && !goesTo("casual"),
      [item.type]: true,
      [word]: true, // jeans, skirt, heels and boots have lines
      monday: weekday === 1,
      friday: weekday === 5,
      weekend: weekday === 0 || weekday === 6,
    },
    gaps: {
      me: nickname(item), partner: partner && nickname(partner), days, weeks: Math.floor(days / 7), age, month,
      total: worn.length, looks: inLooks.length, look, others: items.length - 1, kinds, kind: PLURALS[item.type], colour,
    },
  };
}

function writeMessage() {
  if (!items.length) return;
  // Not a piece that wrote in the last few messages. The longer unworn, the likelier.
  const resting = messages.slice(0, Math.min(10, Math.floor(items.length / 2))).map((message) => message.item);
  const piece = pick(items.filter(({ id }) => !resting.includes(id)), (item) => 1 + Math.min(daysUnworn(item), 60) / 6);
  const { is, gaps } = factsAbout(piece);
  // No line comes back while it is still in the list. Lines about this piece are likelier than general ones.
  const used = new Set(messages.map((message) => message.line));
  const fitting = LINES.filter(([condition, line]) => is[condition] === true && !used.has(line));
  const [, line] = pick(fitting, ([condition]) => (condition === "any" ? 1 : 3));
  const text = line.replace(/\{(\w+)\}/g, (_, gap) => gaps[gap]);
  messages.unshift({ day: todayIs(), item: piece.id, name: piece.name || automaticName(piece), text, line, unread: true, answer: null });
  storeMessages();
}

function storeMessages() {
  messages.length = Math.min(messages.length, MESSAGES_MAX);
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(messages));
  showUnread();
}

const countUnread = () => shownMessages().filter((message) => message.unread).length;

// The count on the envelope, on every page.
function showUnread() {
  const unread = countUnread();
  $("unread").hidden = !unread;
  $("unread").textContent = unread;
  $("open-messages").setAttribute("aria-label", unread ? `Messages, ${unread} new` : "Messages");
}

// Runs when the app opens, and when it comes back to the screen.
function checkMessages() {
  if (!items.length) return;
  // For trying it out on a computer: http://localhost:8000/?message writes a new one every time it loads.
  const test = ["localhost", "127.0.0.1"].includes(location.hostname) && location.search === "?message" && !checkMessages.tested;
  checkMessages.tested = true;
  // "Newer than today" can happen after travelling, and must not bring a second message.
  if (!test && (localStorage.getItem(DAILY_KEY) === "off" || messages[0]?.day >= todayIs())) return;
  writeMessage();
  render(); // the MISS ME? sign
  if (page === "message") renderMessages();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  checkMessages();
  // Phones can keep an app open for days, so a new day closes the phone too, unless something is half done.
  if (items.length && !document.querySelector("dialog[open]") && !editingLook && !waitingKey && !shuffling && closePhone()) renderCover();
});

/* ---------- The Messages page ---------- */

const messagesNearby = watchPictures($("message-list"), (arch, id) => {
  const item = items.find((other) => other.id === id);
  if (!item) return;
  const image = createPicture(item);
  image.alt = "";
  arch.append(image);
  fit(arch);
});

function renderMessages() {
  const shown = shownMessages();
  const unread = countUnread();
  drawDots($("message-title"), "MESSAGES");
  drawDots($("message-count"), unread ? `${unread} NEW` : "NO NEW");

  messagesNearby.disconnect();
  const entries = shown.map(createMessage);
  $("message-list").replaceChildren(...entries);
  for (const entry of entries) messagesNearby.observe(entry);
  $("no-messages").hidden = shown.length > 0;
  $("no-messages").textContent = items.length ? "No messages yet. One of your clothes will text you soon."
    : "No messages yet. Add some clothes and they'll start texting you.";
  $("answers").hidden = !shown.length || shown[0].answer === "no";
  if (shown.length) $("wear-today").textContent = `Wear ${isPlural(itemOf(shown[0])) ? "them" : "it"} today`;

  if (!unread) return;
  for (const message of messages) message.unread = false;
  storeMessages();
}

// "Wear them" for heels and jeans, "Wear it" for a skirt or a dress.
const isPlural = (item) => item.type === "shoes" || pieceName(item) === "bottom" || /[^s]s$/.test(pieceName(item));

function createMessage(message, i) {
  const arch = document.createElement("span");
  arch.className = "message-arch";
  arch.dataset.picture = "";
  const name = document.createElement("b");
  name.textContent = message.name;
  const day = document.createElement("small");
  day.textContent = dayName(message.day);
  const words = document.createElement("p");
  words.textContent = message.text;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.append(name, day, words);
  if (i === 0) {
    // The newest is written in dots. The plain words stay for screen readers.
    bubble.classList.add("newest");
    words.className = "sr-only";
    const dots = document.createElement("div");
    dots.setAttribute("aria-hidden", "true");
    dots.append(...dotLines(message.text));
    bubble.append(dots);
  }
  const entry = document.createElement("li");
  entry.dataset.id = message.item;
  entry.append(arch, bubble);
  return entry;
}

function dayName(day) {
  const ago = daysSince(day);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  return new Date(`${day}T12:00`).toLocaleDateString("en-GB", ago < 7 ? { weekday: "short" } : { day: "numeric", month: "short" });
}

function dotLines(text) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (longer.length <= LINE_WIDTH) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines.map((line) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawDots(svg, line);
    svg.style.width = `${(line.length * 6 - 1) / (LINE_WIDTH * 6 - 1) * 100}%`;
    return svg;
  });
}

// Opens Mix & match with that piece locked, next to something it goes with.
$("wear-today").addEventListener("click", () => {
  const [message] = shownMessages();
  const piece = itemOf(message);
  message.answer = "wear";
  storeMessages();
  for (const type of ROW_TYPES) locked[type] = type === piece.type;
  chosen[piece.type] = piece.id;
  const partner = findPartner(piece);
  if (partner) chosen[partner.type] = partner.id;
  earlier.length = 0;
  renderMix();
  location.hash = "mix";
});
$("not-today").addEventListener("click", () => {
  shownMessages()[0].answer = "no";
  storeMessages();
  renderMessages();
  toast("Maybe tomorrow, then");
});

// Adds the messages from a backup. They have been read before, so they don't count as new.
function restoreMessages(restored) {
  const known = new Set(messages.map(({ day, text }) => `${day} ${text}`));
  messages = [...messages, ...restored.filter(({ day, text }) => !known.has(`${day} ${text}`)).map((message) => ({ ...message, unread: false }))]
    .sort((a, b) => b.day.localeCompare(a.day));
  storeMessages();
}

function isValidMessage({ day, item, name, text, line }) {
  return isDay(day) && [item, name, text, line].every((part) => typeof part === "string");
}

// The time as 12:42, without am or pm.
const clock = () => new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  .match(/\d+\D\d+/)?.[0].replace(/\D/, ":") ?? "";
