// Scores the helper's tags against photos you label yourself. See README.md.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import sharp from "sharp";
import { ALLOWED } from "./src/tags.js";

const PHOTOS = new URL("photos/", import.meta.url);
const LABELS = new URL("labels.json", PHOTOS);
const HELPER = "http://127.0.0.1:8787/tag";
const FIELDS = Object.keys(ALLOWED);

function stop(message) {
  console.log(message);
  process.exit(1);
}

if (!existsSync(LABELS)) {
  const files = existsSync(PHOTOS) ? readdirSync(PHOTOS).filter((name) => /\.(jpe?g|png|webp)$/i.test(name)) : [];
  if (!files.length) stop("Put about 10 JPG, PNG or WebP photos in worker/photos, then run this again.");
  const blank = files.map((file) => ({ file, ...Object.fromEntries(FIELDS.map((field) => [field, ""])) }));
  writeFileSync(LABELS, JSON.stringify(blank, null, 2));
  console.log("Created worker/photos/labels.json. Fill in the right answers, then run this again.\n");
  for (const field of FIELDS) console.log(`${field}: ${ALLOWED[field].join(", ")}`);
  process.exit();
}

let labels;
try {
  labels = JSON.parse(readFileSync(LABELS, "utf8"));
} catch (error) {
  stop(`labels.json has a typing mistake: ${error.message}`);
}
// A label can be a list when more than one answer is fair, such as ["navy", "blue"].
for (const label of labels) {
  for (const field of FIELDS) {
    const wrong = [label[field]].flat().find((value) => !ALLOWED[field].includes(value));
    if (wrong !== undefined || label[field] === undefined) {
      stop(`${label.file}: "${wrong ?? ""}" isn't a ${field}. Use: ${ALLOWED[field].join(", ")}`);
    }
  }
}

const passcode = parseEnv(readFileSync(new URL(".dev.vars", import.meta.url), "utf8")).APP_PASSCODE;

async function tag(file) {
  // The same shrinking as the app, so the scores match what you'd see there.
  const photo = await sharp(readFileSync(new URL(encodeURIComponent(file), PHOTOS)))
    .rotate().resize(768, 768, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#fff" }).jpeg({ quality: 80 }).toBuffer();
  for (;;) {
    const response = await fetch(HELPER, {
      method: "POST",
      headers: { Authorization: `Bearer ${encodeURIComponent(passcode)}`, "Content-Type": "image/jpeg" },
      body: photo,
    }).catch(() => stop("Can't reach the helper. Start it with: npm run dev"));
    const result = await response.json();
    if (response.ok) return result;
    if (response.status === 429) {
      console.log("  (rate limit reached, waiting 30 seconds)");
      await new Promise((resolve) => setTimeout(resolve, 30_000));
    } else if (response.status === 401 || response.status === 503) {
      stop("The helper isn't set up. Check .dev.vars, then restart npm run dev.");
    } else {
      return { error: result.error };
    }
  }
}

const correct = Object.fromEntries(FIELDS.map((field) => [field, 0]));
let fake = false;
for (const label of labels) {
  let result;
  try {
    result = await tag(label.file);
  } catch (error) {
    result = { error: error.message };
  }
  if (result.error) {
    console.log(`${label.file}: FAILED (${result.error})`);
    continue;
  }
  fake ||= result.fake;
  const wrong = FIELDS.filter((field) => ![label[field]].flat().includes(result.tags[field]));
  for (const field of FIELDS) if (!wrong.includes(field)) correct[field]++;
  const details = wrong.map((field) => `${field} was "${result.tags[field]}", you said "${[label[field]].flat().join('" or "')}"`);
  console.log(`${label.file}: ${details.length ? details.join("; ") : "all correct"}  [${result.tags.description}]`);
}

console.log("\nScore");
for (const field of FIELDS) {
  console.log(`  ${field.padEnd(7)} ${correct[field]}/${labels.length}  (${Math.round((100 * correct[field]) / labels.length)}%)`);
}
if (fake) console.log("\nFAKE MODE is on, so these scores mean nothing. They only show that the script works.");
