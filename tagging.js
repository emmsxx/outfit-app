// "Tag it for me": sends a small copy of the photo to the helper in worker/, which asks Claude
// for tags. Everything still works by hand without it.

// Paused: change to true to bring the button back. While it's false, the app never contacts the helper.
const TAGGING_ON = false;

// The helper only runs on the laptop for now, so elsewhere the button stays hidden.
const ON_LAPTOP = ["localhost", "127.0.0.1"].includes(location.hostname);
const HELPER_URL = TAGGING_ON && ON_LAPTOP ? "http://127.0.0.1:8787" : "";
const PASSCODE_KEY = "outfit-app-passcode";
const TAG_PHOTO_MAX_SIDE = 768;
const TAG_TIMEOUT = 45000;

const TAG_PROBLEMS = {
  413: "That photo is too big to tag.",
  422: "I couldn't spot a top, bottom or shoes in this photo.",
  429: "That's a lot of photos at once. Wait a minute, then try again.",
  503: "The helper isn't set up yet. Check its .dev.vars file.",
};
const BY_HAND = "You can fill in the tags yourself.";

let tagRequest = null; // the request in progress, if any

// Runs whenever the photo changes or the form closes, so late answers are ignored.
function resetTagging() {
  tagRequest?.abort();
  tagRequest = null;
  $("tagging").hidden = !HELPER_URL || !photo;
  $("tag-photo").disabled = false;
  $("tag-message").textContent = "";
}
$("item-dialog").addEventListener("close", resetTagging);

async function tagPhoto() {
  const passcode = localStorage.getItem(PASSCODE_KEY);
  if (!passcode) return askPasscode();

  const request = tagRequest = new AbortController();
  const timer = setTimeout(() => request.abort(), TAG_TIMEOUT);
  $("tag-photo").disabled = true;
  $("tag-message").textContent = "Looking at your photo…";

  let message;
  try {
    const small = await shrinkPhoto(await toBlob(photo), TAG_PHOTO_MAX_SIDE, 0.8);
    const response = await fetch(`${HELPER_URL}/tag`, {
      method: "POST",
      // Encoded because headers can't hold every character a passcode might use
      headers: { Authorization: `Bearer ${encodeURIComponent(passcode)}`, "Content-Type": "image/jpeg" },
      body: await toBlob(small),
      signal: request.signal,
    });
    const result = await response.json();
    if (tagRequest !== request) return;
    if (response.status === 401) {
      localStorage.removeItem(PASSCODE_KEY);
      resetTagging();
      return askPasscode("That passcode didn't work. Please try again.");
    }
    if (response.ok && areValidTags(result.tags)) {
      fillTags(result.tags);
      message = result.fake
        ? "Fake mode: these tags are made up."
        : "Done! Check the tags and change anything you like.";
    } else {
      message = `${TAG_PROBLEMS[response.status] ?? "The tagging didn't work this time."} ${BY_HAND}`;
    }
  } catch {
    if (tagRequest !== request) return;
    message = `${navigator.onLine ? "Couldn't reach the tagging helper." : "You're offline."} ${BY_HAND}`;
  } finally {
    clearTimeout(timer);
  }
  resetTagging();
  $("tag-message").textContent = message;
}
$("tag-photo").addEventListener("click", tagPhoto);

const toBlob = async (dataUrl) => (await fetch(dataUrl)).blob();

function areValidTags(tags) {
  return Object.hasOwn(TYPES, tags?.type)
    && Object.hasOwn(COLOURS, tags.colour)
    && Object.hasOwn(OLD_STYLES, tags.style)
    && SEASONS.includes(tags.season)
    && typeof tags.description === "string";
}

function fillTags(tags) {
  form.elements.type.value = tags.type;
  setColours([tags.colour], true);
  setSeasons([tags.season]);
  setOccasions([OLD_STYLES[tags.style]]);
  form.elements.description.value = tags.description.slice(0, DESCRIPTION_MAX);
  showDetails();
  $("form-error").textContent = "";
}

/* ---------- Passcode ---------- */

function askPasscode(problem = "") {
  $("passcode-form").reset();
  $("passcode-error").textContent = problem;
  $("passcode-dialog").showModal();
}

$("passcode-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const passcode = $("passcode").value.trim();
  if (!passcode) return;
  localStorage.setItem(PASSCODE_KEY, passcode); // stays on this device, not in backups
  $("passcode-dialog").close();
  tagPhoto();
});
