// Suggests a piece's colours from its cut-out, on this device: each spot on the clothes gets the closest colour below,
// and the most common ones win. Gold and silver can't be told from yellow and grey in a photo, so they're never suggested.

const COLOUR_SAMPLES = {
  white: ["#f6f6f5", "#e8e8ea", "#dadbdf"],
  cream: ["#f6ecd6", "#e9dcc0"],
  beige: ["#d9c3a5", "#c4a987"],
  brown: ["#8a6248", "#5e3f2c", "#3f2a20", "#a9744a"],
  grey: ["#a9a9ae", "#808084", "#5f6065"],
  black: ["#2b2a2e", "#161616", "#3b3a3d"],
  red: ["#c94f55", "#c01f2a", "#e0333a"],
  burgundy: ["#74223a", "#551528"],
  pink: ["#f0b3c4", "#e79aae", "#f7d3da", "#d48a9c"],
  "hot pink": ["#e6297e", "#ff4fa0", "#d6186f", "#a8286c", "#8c2059"],
  orange: ["#eda46c", "#e8762a", "#d9601a"],
  yellow: ["#f3d97c", "#f2c931"],
  green: ["#8fb58c", "#3f8a4a", "#2b5a34", "#6b9b3a", "#46622f", "#5b7f3f"],
  khaki: ["#8a8455", "#6b6a45", "#a39b72", "#59553a"],
  teal: ["#1f7f80", "#125557", "#3fa8a4"],
  blue: ["#8db4dc", "#5a82b4", "#2f62c0", "#6f8fae", "#b9d3ec", "#4a6588"],
  navy: ["#34466b", "#1d2740", "#26304a"],
  purple: ["#ab91cc", "#6b3fa0", "#4a2a6b", "#cbb8e2"],
};
// Folds and shine make one colour look like its neighbour, so the second of a pair has to cover a lot to count.
const LOOKALIKES = [
  "black grey", "grey white", "white cream", "cream beige", "beige brown", "blue navy", "red burgundy", "pink hot pink",
  "teal green", "teal blue", "black navy", "khaki green", "khaki beige", "khaki brown", "khaki grey", "brown burgundy", "orange brown",
  "orange red", "orange beige", "yellow cream", "yellow beige", "black brown", "blue grey", "purple blue", "purple navy", "purple grey",
  "pink white", "pink beige", "pink red", "black burgundy", "grey beige", "hot pink red", "hot pink burgundy", "black khaki", "orange yellow",
  "beige white", "blue white", "purple pink", "green grey", "black green", "black teal", "navy teal", "grey navy", "pink purple", "purple burgundy",
];
const SAMPLE_SIDE = 120;

// Colours as [lightness, a, b] (CIELAB), where distances are close to what the eye sees.
function toLab(red, green, blue) {
  const [r, g, b] = [red, green, blue].map((value) => {
    const part = value / 255;
    return part > 0.04045 ? ((part + 0.055) / 1.055) ** 2.4 : part / 12.92;
  });
  const [x, y, z] = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089,
  ].map((value) => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const labSamples = Object.entries(COLOUR_SAMPLES).flatMap(([name, samples]) => samples.map((hex) =>
  ({ name, lab: toLab(...[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))) })));

function closestColour(red, green, blue) {
  const lab = toLab(red, green, blue);
  let best = null;
  let least = Infinity;
  for (const sample of labSamples) {
    // Light and shadow change the lightness most, so it counts for less.
    const distance = 0.6 * (lab[0] - sample.lab[0]) ** 2 + (lab[1] - sample.lab[1]) ** 2 + (lab[2] - sample.lab[2]) ** 2;
    if (distance < least) [least, best] = [distance, sample.name];
  }
  return best;
}

// The colours of a piece with a cut-out, the most common first. At most three.
async function findColours({ photo: original, cutout: sticker, mask }) {
  const picture = await loadImage(mask ? original : sticker);
  const scale = SAMPLE_SIDE / Math.max(picture.naturalWidth, picture.naturalHeight);
  const canvas = createCanvas(picture.naturalWidth * scale, picture.naturalHeight * scale);
  const { width, height } = canvas;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, width, height);
  if (mask) {
    context.globalCompositeOperation = "destination-in";
    context.drawImage(await loadImage(mask), 0, 0, width, height);
  }
  const { data } = context.getImageData(0, 0, width, height);

  // Stay away from the edge, where the background (or a sticker's white outline) shines through.
  const inside = (rim) => {
    const spots = [];
    for (let y = rim; y < height - rim; y++) {
      for (let x = rim; x < width - rim; x++) {
        const i = y * width + x;
        if ([i, i - rim, i + rim, i - rim * width, i + rim * width].every((spot) => data[spot * 4 + 3] > 245)) spots.push(i * 4);
      }
    }
    return spots;
  };
  let spots = inside(3);
  if (spots.length < 100) spots = inside(1); // thin straps and heels
  if (!spots.length) return [];

  const counts = {};
  for (const i of spots) {
    const name = closestColour(data[i], data[i + 1], data[i + 2]);
    counts[name] = (counts[name] ?? 0) + 1;
  }
  const found = [];
  for (const [name, amount] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    const lookalike = found.some((other) => LOOKALIKES.includes(`${other} ${name}`) || LOOKALIKES.includes(`${name} ${other}`));
    if (!found.length || amount / spots.length >= (lookalike ? 0.34 : 0.1)) found.push(name);
  }
  return found.slice(0, 3);
}
