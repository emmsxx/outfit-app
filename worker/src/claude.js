import Anthropic from "@anthropic-ai/sdk";
import { SCHEMA } from "./tags.js";

const PROMPT = `Tag the main clothing item in this photo for a personal wardrobe app.

- type: "top" (including jackets, coats and jumpers), "bottom" (trousers, skirts, shorts) or "shoes". If a person is wearing several items, choose the most prominent one. If there is no top, bottom or shoes, answer "none".
- colour: the closest match to the item's main colour, ignoring the background and lighting. Use "multicolour" only when no single colour dominates.
- style: "dressy" for something you would wear to a formal event, smart office or evening out, otherwise "casual".
- season: the one season it suits best, or "all year" if it works in most of them.
- description: a few plain words naming the item and its most noticeable details, at most 80 characters, for example "Cropped knit cardigan with pearl buttons". Describe only the clothing, never the person.`;

// Resolves to Claude's answer (not yet checked). Throws if there isn't a complete one.
export async function askClaude(photo, apiKey) {
  const client = new Anthropic({ apiKey, timeout: 20_000, maxRetries: 1 });
  const message = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 2048, // leaves room for thinking, which counts towards this
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: toBase64(photo) } },
        { type: "text", text: PROMPT },
      ],
    }],
  });
  if (message.stop_reason !== "end_turn") throw new Error(`Claude stopped early: ${message.stop_reason}`);
  return JSON.parse(message.content.find((block) => block.type === "text").text);
}

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

// Made-up but valid tags, for testing without a key. The same photo always gets the same ones.
export function fakeAnswer(photo) {
  const examples = [
    { type: "top", colour: "pink", style: "casual", season: "spring", description: "Fake: soft pink cardigan" },
    { type: "bottom", colour: "navy", style: "dressy", season: "all year", description: "Fake: tailored navy trousers" },
    { type: "shoes", colour: "white", style: "casual", season: "summer", description: "Fake: white canvas trainers" },
    { type: "top", colour: "cream", style: "dressy", season: "winter", description: "Fake: cream satin blouse" },
  ];
  return examples[photo.reduce((sum, byte) => sum + byte, 0) % examples.length];
}
