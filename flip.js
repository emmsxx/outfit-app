// The closed phone that the app starts with, once a day. It lies over the app, and its lid folds away.
// This file loads first, right after the lid in index.html, so the app underneath never flashes past.

const dayOf = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
const todayIs = () => dayOf(new Date());

const FLIP_KEY = "outfit-app-flip"; // the last day it was opened, or "off"
const cover = document.getElementById("cover");
let flipping = null; // the animations while the lid opens

function closePhone() {
  const last = localStorage.getItem(FLIP_KEY);
  if (last === "off" || last === todayIs()) return false;
  cover.hidden = false;
  document.querySelector("main")?.setAttribute("inert", "");
  document.querySelector("nav")?.setAttribute("inert", "");
  return true;
}
closePhone();

// Fills in the outer display. The rest of the app has loaded by now.
function renderCover() {
  if (cover.hidden) return;
  closePhone(); // <main> and <nav> weren't there yet the first time
  showCoverTime();
  // A different saved look each day, or else the outfit in Mix & match.
  const look = looks.length ? looks[Math.floor(Date.parse(todayIs()) / 864e5) % looks.length] : chosen;
  $("cover-screen").replaceChildren(...(piecesOf(look).length ? [createOutfit(look)] : []));
  const news = page === "message"; // a new message waits under the lid
  $("cover-envelope").toggleAttribute("hidden", !news);
  drawDots($("cover-note"), news ? "1 NEW MESSAGE" : "WHAT TO WEAR?");
}

function showCoverTime() {
  const now = new Date();
  const part = (options) => now.toLocaleDateString("en-GB", options).toUpperCase();
  drawDots($("cover-time"), clock());
  drawDots($("cover-weekday"), part({ weekday: "short" }).slice(0, 3));
  drawDots($("cover-date"), `${now.getDate()} ${part({ month: "short" }).slice(0, 3)}`);
}
setInterval(() => { if (!cover.hidden) showCoverTime(); }, 5000);

async function openPhone(animate) {
  if (cover.hidden || flipping) return;
  localStorage.setItem(FLIP_KEY, todayIs());
  if (animate && !calm()) {
    cover.classList.add("opening");
    const timing = { duration: 850, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "forwards" };
    flipping = [
      // The top swings away, folding down to the hinge.
      $("lid").animate([{ transform: "rotateX(0)", filter: "brightness(1)" }, { transform: "rotateX(91deg)", filter: "brightness(0.55)" }], timing),
      $("cover-base").animate([{ transform: "none" }, { transform: "none", offset: 0.55 }, { transform: "translateY(110%)" }], timing),
    ];
    await Promise.all(flipping.map((animation) => animation.finished)).catch(() => {});
  }
  cover.hidden = true;
  cover.classList.remove("opening");
  flipping?.forEach((animation) => animation.cancel());
  flipping = null;
  document.querySelector("main").inert = document.querySelector("nav").inert = false;
}

document.getElementById("flip-open").addEventListener("click", () => openPhone(true));
// Tapping while it opens finishes straight away.
cover.addEventListener("pointerdown", () => flipping?.forEach((animation) => animation.finish()));

// Keys must not change the outfit underneath.
addEventListener("keydown", (event) => {
  if (cover.hidden || document.querySelector("dialog[open]")) return;
  event.stopPropagation();
  if (event.key === "Escape") openPhone(false);
}, true);

document.addEventListener("DOMContentLoaded", () => {
  renderCover();
  if (!cover.hidden) $("flip-open").focus({ preventScroll: true, focusVisible: false });
  $("flip-on").checked = localStorage.getItem(FLIP_KEY) !== "off";
  $("flip-on").addEventListener("change", (event) => {
    if (event.target.checked) localStorage.removeItem(FLIP_KEY);
    else localStorage.setItem(FLIP_KEY, "off");
  });
});
