// The only tags the helper may return. Keep in step with app.js in the main folder.
export const ALLOWED = {
  type: ["top", "bottom", "shoes"],
  colour: [
    "white", "cream", "beige", "brown", "grey", "black", "red", "burgundy", "pink", "orange",
    "yellow", "green", "blue", "navy", "purple", "teal", "khaki", "hot pink", "gold", "silver", "multicolour",
  ],
  style: ["casual", "dressy"],
  season: ["all year", "spring", "summer", "autumn", "winter"],
};
export const DESCRIPTION_MAX = 120;

// Claude can also answer "none", for a photo without a top, bottom or shoes.
export const SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string", enum: [...ALLOWED.type, "none"] },
    colour: { type: "string", enum: ALLOWED.colour },
    style: { type: "string", enum: ALLOWED.style },
    season: { type: "string", enum: ALLOWED.season },
    description: { type: "string" },
  },
  required: ["type", "colour", "style", "season", "description"],
  additionalProperties: false,
};

// Returns clean tags, or null if anything isn't on the list.
export function cleanTags(answer) {
  if (typeof answer !== "object" || answer === null) return null;
  const tags = {};
  for (const [name, values] of Object.entries(ALLOWED)) {
    if (!values.includes(answer[name])) return null;
    tags[name] = answer[name];
  }
  if (typeof answer.description !== "string") return null;
  tags.description = answer.description.replace(/\s+/g, " ").trim().slice(0, DESCRIPTION_MAX);
  return tags.description ? tags : null;
}
