// The phone's case and charm. The case changes --body and the text colours on it, on every page (see "Cases" in
// style.css). This file loads before the closed phone is shown, so the right case is there from the start.

const CASES = { cocoa: "Cocoa", leopard: "Leopard", blush: "Blush", lagoon: "Lagoon", cherry: "Cherry" };
const CHARMS = { butterfly: "Butterfly", pearls: "Pearls", cherries: "Cherries", shell: "Shell", none: "None" };
const CASE_KEY = "outfit-app-case";
const CHARM_KEY = "outfit-app-charm";
// The bar at the very top of the phone's screen matches the top of the case.
const CASE_TOPS = { cocoa: "#4a2a1e", leopard: "#cf9763", blush: "#f3c3ca", lagoon: "#1a504f", cherry: "#5a1a2b" };

// Unknown names are ignored, so an odd value in a backup does no harm.
function dressPhone(caseName, charmName) {
  const { dataset } = document.documentElement;
  if (Object.hasOwn(CASES, caseName ?? "")) dataset.case = caseName;
  if (Object.hasOwn(CHARMS, charmName ?? "")) dataset.charm = charmName;
  document.querySelector("meta[name=theme-color]").content = CASE_TOPS[dataset.case];
}
dressPhone("cocoa", "none");
dressPhone(localStorage.getItem(CASE_KEY), localStorage.getItem(CHARM_KEY));

const myPhone = () => ({ case: document.documentElement.dataset.case, charm: document.documentElement.dataset.charm });

function choosePhone(caseName, charmName) {
  dressPhone(caseName, charmName);
  localStorage.setItem(CASE_KEY, myPhone().case);
  localStorage.setItem(CHARM_KEY, myPhone().charm);
  $("phone-summary").textContent = phoneSummary();
}

const phoneSummary = () => `${CASES[myPhone().case]}, ${myPhone().charm === "none" ? "no charm" : CHARMS[myPhone().charm].toLowerCase()}`;

// Swings from its string and comes to rest. `size` is the first swing in degrees.
function swingCharm(charm, size, duration) {
  if (calm()) return;
  const angles = [0, size, -size * 0.75, size * 0.5, -size * 0.3, size * 0.14, 0];
  charm.animate(angles.map((angle) => ({ rotate: `${angle}deg` })), { duration, easing: "ease-in-out" });
}

/* ---------- The page ---------- */

function renderMyPhone() {
  drawDots($("my-phone-title"), "MY PHONE");
  drawDots($("my-phone-case"), CASES[myPhone().case].toUpperCase());
  drawDots($("case-label"), "CASE");
  drawDots($("charm-label"), "CHARM");
  drawDots($("mini-time"), clock());
  const look = coverLook();
  $("mini-screen").replaceChildren(...(piecesOf(look).length ? [createOutfit(look)] : []));
  for (const name of ["case", "charm"]) $(`${name}s`).querySelector(`[value="${myPhone()[name]}"]`).checked = true;
}

function createSwatch(kind, value, name) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = kind;
  input.value = value;
  const picture = document.createElement("i");
  picture.className = `swatch ${kind}-${value}`;
  const text = document.createElement("span");
  text.textContent = name;
  label.append(input, picture, text);
  return label;
}

document.addEventListener("DOMContentLoaded", () => {
  $("cases").append(...Object.entries(CASES).map(([value, name]) => createSwatch("case", value, name)));
  $("charms").append(...Object.entries(CHARMS).map(([value, name]) => createSwatch("charm", value, name)));
  $("phone-summary").textContent = phoneSummary();
  $("page-my-phone").addEventListener("change", (event) => {
    const { name, value } = event.target;
    if (name === "case") choosePhone(value, null);
    else choosePhone(null, value);
    renderMyPhone();
    if (name === "charm") swingCharm($("mini-charm"), 26, 1500);
  });
});
