// The night window in Mix & match: from 5pm to 6am, by the phone's own clock.
// CSS does the rest when <body> has data-night (see "Night" in style.css).

const NIGHT_KEY = "outfit-app-night"; // "off", or not there
let nightPreview = false; // the button in Settings shows it at any time, until they leave Mix & match

const isEvening = (hour = new Date().getHours()) => hour >= 17 || hour < 6;
const isNight = () => nightPreview || (isEvening() && localStorage.getItem(NIGHT_KEY) !== "off");

function updateNight() {
  const night = isNight();
  if (night === document.body.hasAttribute("data-night")) return;
  document.body.toggleAttribute("data-night", night);
  updateMix(); // the display says NIGHT OUT
}
setInterval(updateNight, 20000);
document.addEventListener("visibilitychange", updateNight);
addEventListener("hashchange", () => {
  if (page !== "mix") nightPreview = false;
  updateNight();
});

$("night-preview").addEventListener("click", () => {
  nightPreview = true;
  updateNight();
  location.hash = "mix";
});

// Warm bulbs along the arch, as fractions of a half circle that is as wide as the window, and two down each side.
const BULBS = 13;
$("bulbs").append(...Array.from({ length: BULBS + 4 }, (_, i) => {
  const bulb = document.createElement("i");
  const angle = Math.PI * i / (BULBS - 1);
  const below = i < BULBS ? 0 : 1 + Math.floor((i - BULBS) / 2);
  const left = i < BULBS ? 50 - 50 * Math.cos(angle) : (i - BULBS) % 2 * 100;
  bulb.style.left = `${left}%`;
  bulb.style.top = `${i < BULBS ? 100 - 100 * Math.sin(angle) : 100 + below * 27}%`;
  return bulb;
}));

updateNight();

/* ---------- The switches in Settings ---------- */

// Each is stored as "off". Anything else, or nothing, means on.
const SWITCHES = { flip: FLIP_KEY, night: NIGHT_KEY, daily: DAILY_KEY };
const isOn = (name) => localStorage.getItem(SWITCHES[name]) !== "off";

function setSwitch(name, on) {
  if (on !== isOn(name)) {
    if (on) localStorage.removeItem(SWITCHES[name]);
    else localStorage.setItem(SWITCHES[name], "off");
  }
  $(`${name}-on`).checked = on;
}

for (const name of Object.keys(SWITCHES)) {
  $(`${name}-on`).checked = isOn(name);
  $(`${name}-on`).addEventListener("change", (event) => {
    setSwitch(name, event.target.checked);
    updateNight();
    checkMessages();
  });
}

// For backups. Older ones have no settings, and then nothing changes.
const allSwitches = () => Object.fromEntries(Object.keys(SWITCHES).map((name) => [name, isOn(name)]));
function restoreSwitches(settings) {
  for (const name of Object.keys(SWITCHES)) if (typeof settings?.[name] === "boolean") setSwitch(name, settings[name]);
  updateNight();
}
