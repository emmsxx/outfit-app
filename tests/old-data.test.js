// Checks that older pieces and backups keep working. Run from the project folder: node --test
// The app's own code runs here with a pretend page and no storage, so a real closet is never touched.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const folder = path.join(__dirname, "..");
const page = fs.readFileSync(path.join(folder, "index.html"), "utf8");
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map(([, file]) => file);

// Stands in for every element: anything can be read, called or changed, and nothing happens.
function pretend() {
  const target = function () {};
  return new Proxy(target, {
    get(_, name) {
      if (name === Symbol.toPrimitive) return () => "";
      if (name === Symbol.iterator) return function* () {};
      if (name === "then") return undefined;
      return pretend();
    },
    set: () => true,
    apply: () => pretend(),
    construct: () => pretend(),
  });
}

function openApp() {
  const kept = new Map();
  const context = vm.createContext({
    document: pretend(), navigator: pretend(), indexedDB: pretend(), matchMedia: pretend(),
    IntersectionObserver: pretend(), ResizeObserver: pretend(), MutationObserver: pretend(), Image: pretend(),
    location: { hash: "", hostname: "test", search: "", href: "http://test/" }, console, URL, URLSearchParams,
    localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key) },
    addEventListener() {}, setTimeout() {}, setInterval() {}, clearTimeout() {}, requestAnimationFrame() {}, getComputedStyle: pretend(),
  });
  context.window = context.self = context;
  vm.runInContext(scripts.map((file) => fs.readFileSync(path.join(folder, file), "utf8")).join("\n"), context);
  // Values come back as plain copies, so they can be compared.
  return (code, input) => {
    context.input = input;
    const result = vm.runInContext(code, context);
    return result === undefined ? undefined : JSON.parse(JSON.stringify(result));
  };
}

const PHOTO = "data:image/jpeg;base64,AAAA";
const STICKER = "data:image/webp;base64,BBBB";
const old = (id, type, colour, style, more = {}) => ({ id, type, colour, style, photo: PHOTO, addedAt: 1, ...more });
const oldItems = [
  old("a", "top", "black", "dressy"), // as in milestone 1
  old("b", "bottom", "blue", "casual", {
    season: "summer", description: "flared jeans", name: "Lucky", cutout: STICKER, mask: STICKER, show: "cutout",
    worn: ["2026-12-01"], fit: { x: 0.1, y: 0.2, size: 1.2 },
  }),
  old("c", "shoes", "red", "dressy", { season: "winter" }),
];
const look = { id: "a|b|c", top: "a", bottom: "b", shoes: "c", addedAt: 5 };
const categories = [{ id: "going-out", name: "Going out", order: 0, keys: ["a|b|c"] }];
const backups = {
  1: { app: "outfit-app", version: 1, items: oldItems },
  2: { app: "outfit-app", version: 2, items: oldItems, looks: [look] },
  3: { app: "outfit-app", version: 3, items: oldItems, looks: [{ ...look, name: "Dinner", categories: ["going-out"] }], categories, messages: [], settings: {} },
};
const restore = (app, backup) => app("mergeBackup(readBackup(input))", JSON.stringify(backup));

test("older pieces get the new tags and keep the rest", () => {
  const [a, b, c] = openApp()("input.map(upgradeItem)", oldItems);
  assert.deepEqual([a.colours, a.seasons, a.occasions], [["black"], ["all year"], ["going-out"]]);
  assert.deepEqual([b.colours, b.seasons, b.occasions], [["blue"], ["summer"], ["casual"]]);
  assert.deepEqual(c.occasions, ["going-out"]);
  for (const field of ["photo", "cutout", "mask", "name", "description", "worn", "fit"]) assert.deepEqual(b[field], oldItems[1][field]);
});

test("reading a piece twice changes nothing more", () => {
  const app = openApp();
  const once = app("input.map(upgradeItem)", oldItems);
  assert.deepEqual(app("input.map(upgradeItem)", once), once);
});

for (const version of [1, 2, 3]) {
  test(`a version ${version} backup restores pieces, fits and looks`, () => {
    const { items, looks } = restore(openApp(), backups[version]);
    assert.equal(items.length, 3);
    assert.deepEqual(items.map(({ occasions }) => occasions), [["going-out"], ["casual"], ["going-out"]]);
    assert.deepEqual(items[1].fit, { x: 0.1, y: 0.2, size: 1.2 });
    assert.deepEqual(items[1].worn, ["2026-12-01"]);
    assert.equal(items[1].cutout, STICKER);
    assert.equal(looks.length, version === 1 ? 0 : 1);
    if (version === 3) assert.deepEqual([looks[0].name, looks[0].categories], ["Dinner", ["going-out"]]);
  });
}

test("an old backup doesn't wipe colours, seasons or occasions added since", () => {
  const app = openApp();
  app("items = input.map(upgradeItem)", oldItems);
  app("Object.assign(items[0], input), 0", { colours: ["gold", "black"], seasons: ["all year"], occasions: ["office", "going-out"] });
  const [a] = restore(app, backups[3]).items;
  assert.deepEqual([a.colours, a.occasions], [["gold", "black"], ["office", "going-out"]]);
});

const newItem = { id: "n", type: "top", photo: PHOTO, colours: ["teal", "silver"], seasons: ["spring", "autumn"], occasions: ["office", "hol"], addedAt: 9, name: "", fit: null, worn: [] };
const newBackup = (item) => ({ app: "outfit-app", version: 4, items: [item], looks: [], categories: [{ id: "hol", name: "Holiday", order: 3, keys: [] }] });

test("a new backup restores every tag", () => {
  const [item] = restore(openApp(), newBackup(newItem)).items;
  for (const tag of ["colours", "seasons", "occasions"]) assert.deepEqual(item[tag], newItem[tag]);
});

test("a category with the same name on another device is used for the occasion", () => {
  const app = openApp();
  app("categories = input", [{ id: "other", name: "holiday", order: 0, keys: [] }]);
  assert.deepEqual(restore(app, newBackup(newItem)).items[0].occasions, ["office", "other"]);
});

test("a photo and a type are enough", () => {
  const [item] = restore(openApp(), newBackup({ ...newItem, colours: [], occasions: [], seasons: ["all year"] })).items;
  assert.deepEqual([item.colours, item.occasions], [[], []]);
  assert.equal(openApp()("automaticName(input)", item), "Top");
});

test("the backup reminder comes after 10 new pieces or 2 weeks", () => {
  const DAY = 864e5;
  const now = Date.parse("2026-12-25T12:00:00Z");
  const reminder = (pieces, { age = 1, backup = null, later = null } = {}) => {
    const app = openApp();
    app("items = input", Array.from({ length: pieces }, (_, i) => ({ id: `${i}`, addedAt: now - age * DAY })));
    if (backup !== null) app("localStorage.setItem(LAST_BACKUP_KEY, input), 0", new Date(now - backup * DAY).toISOString());
    if (later !== null) app("localStorage.setItem(BACKUP_LATER_KEY, input), 0", now + later * DAY);
    return app("backupReminder(input)", now);
  };
  assert.equal(reminder(0, { backup: 90 }), null);
  assert.equal(reminder(9), null);
  assert.equal(reminder(10), "10 new pieces to back up");
  assert.equal(reminder(10, { age: 5, backup: 2 }), null); // already in the backup
  assert.equal(reminder(1, { age: 13 }), null);
  assert.equal(reminder(1, { age: 14 }), "No backup made yet");
  assert.equal(reminder(1, { age: 40, backup: 13 }), null);
  assert.equal(reminder(1, { age: 40, backup: 14 }), "Last backup: 14 days ago");
  assert.equal(reminder(10, { later: 1 }), null);
  assert.equal(reminder(10, { later: -1 }), "10 new pieces to back up");
});

test("broken backups are refused", () => {
  const app = openApp();
  for (const broken of [{ colours: ["plaid"] }, { seasons: [] }, { occasions: [3] }, { photo: "x" }, { type: "hat" }]) {
    assert.throws(() => restore(app, newBackup({ ...newItem, ...broken })), undefined, JSON.stringify(broken));
  }
  assert.throws(() => restore(app, { ...backups[3], version: 99 }));
});
