// The AI tagging helper. The app sends a photo to POST /tag and gets tags back.
// It holds the API key so the app never has to. It doesn't store or log photos.
import { askClaude, fakeAnswer } from "./claude.js";
import { cleanTags } from "./tags.js";

const MAX_PHOTO_BYTES = 1_000_000; // the app sends about 100 KB

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = env.ALLOWED_ORIGINS.split(",").includes(origin);
    if (origin && !allowed) return reply(403, { error: "origin" });

    const response = await handle(request, env);
    if (allowed) {
      response.headers.set("Access-Control-Allow-Origin", origin);
      response.headers.set("Vary", "Origin");
    }
    return response;
  },
};

async function handle(request, env) {
  if (new URL(request.url).pathname !== "/tag") return reply(404, { error: "not found" });
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  if (request.method !== "POST") return reply(405, { error: "method" });

  const fake = env.FAKE_MODE === "true";
  if (!isSetUp(env, fake)) return reply(503, { error: "setup" });

  // Checked before the passcode, so guesses count too.
  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await env.ATTEMPTS.limit({ key: address })).success) return tooMany();
  const passcode = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!(await isSame(passcode, encodeURIComponent(env.APP_PASSCODE)))) return reply(401, { error: "passcode" });
  if (!(await env.TAGGING.limit({ key: "everyone" })).success) return tooMany();

  const photo = await readPhoto(request);
  if (!photo) return reply(413, { error: "too big" });
  const isJpeg = photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff;
  if (!isJpeg) return reply(415, { error: "not a JPEG" });

  let answer;
  try {
    answer = fake ? fakeAnswer(photo) : await askClaude(photo, env.ANTHROPIC_API_KEY);
  } catch (error) {
    // Shows in the terminal. The app only learns that it failed.
    console.error("Tagging failed:", error.status ?? "", error.message);
    return reply(502, { error: "ai" });
  }
  if (answer?.type === "none") return reply(422, { error: "no clothes" });
  const tags = cleanTags(answer);
  if (!tags) {
    console.error("Claude's tags weren't valid");
    return reply(502, { error: "ai" });
  }
  return reply(200, { tags, fake });
}

function isSetUp(env, fake) {
  if (!env.APP_PASSCODE || env.APP_PASSCODE.length < 8) return false;
  if (fake) return true;
  // The placeholders are public, so they must never work with a real key.
  return env.APP_PASSCODE !== "change-this-passcode"
    && Boolean(env.ANTHROPIC_API_KEY) && env.ANTHROPIC_API_KEY !== "paste-your-key-here";
}

// Compares in constant time, so response times give no hints about the passcode.
async function isSame(a, b) {
  const [first, second] = await Promise.all([a, b].map((text) =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
  return crypto.subtle.timingSafeEqual(first, second);
}

// Stops reading as soon as the photo is over the limit. Returns null if it is.
async function readPhoto(request) {
  if (Number(request.headers.get("Content-Length")) > MAX_PHOTO_BYTES) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > MAX_PHOTO_BYTES) return null;
    chunks.push(chunk);
  }
  const photo = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    photo.set(chunk, position);
    position += chunk.length;
  }
  return photo;
}

const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const tooMany = () => reply(429, { error: "too many" });
