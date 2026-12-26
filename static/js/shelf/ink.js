/*
  ink.js: keeps the shelf in one ink. The page's ink themes (bone, red, cyan, paper) are the CSS
  variables --bg, --fg and --accent; this file turns a spine color from shelf.json, or a whole
  cover, into tones between them.
*/

// The two inks scripts/spines.py mixes every spine color from.
const NEAR_BLACK = [17, 16, 14];
const BONE = [233, 228, 212];
const MIN_CONTRAST = 4.5; // WCAG's minimum for small text, the same number spines.py uses

function parseHex(hex) {
  const value = parseInt(hex.trim().slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const css = (rgb) => `rgb(${rgb.map(Math.round).join(", ")})`;
const mix = (from, to, amount) => from.map((channel, i) => channel + (to[i] - channel) * amount);

// How bright a color looks, from 0 (black) to 1 (white), the way WCAG measures it.
function luminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const linear = channel / 255;
    return linear <= 0.04045 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

// The current theme's inks. `letters` is the lightest one, for titles on dark spines.
export function readInks() {
  const style = getComputedStyle(document.body);
  const bg = parseHex(style.getPropertyValue("--bg"));
  const fg = parseHex(style.getPropertyValue("--fg"));
  const accent = parseHex(style.getPropertyValue("--accent"));
  const [dark, light] = luminance(bg) < luminance(fg) ? [bg, fg] : [fg, bg];
  const letters = luminance(accent) > luminance(light) ? accent : light;
  return { dark, light, letters, asBuilt: document.body.dataset.palette === "bone" };
}

/*
  A spine's color and lettering in the current ink. Bone is the ink shelf.json was mixed in, so it
  is used as it is. Any other ink keeps how light the spine is, then moves it a little darker or
  lighter if its title would be hard to read (what readable_pair() does in spines.py).
*/
export function spineTone(spine, inks) {
  if (inks.asBuilt) return { color: spine.color, ink: spine.ink };
  const level = (parseHex(spine.color)[0] - NEAR_BLACK[0]) / (BONE[0] - NEAR_BLACK[0]);
  const base = mix(inks.dark, inks.light, Math.max(0, Math.min(1, level)));
  const lightLetters = contrast(base, inks.letters) >= contrast(base, inks.dark);
  const letters = lightLetters ? inks.letters : inks.dark;
  const away = lightLetters ? inks.dark : inks.light;
  let color = base;
  for (let step = 1; step <= 50 && contrast(color, letters) < MIN_CONTRAST; step += 1) {
    color = mix(base, away, step / 50);
  }
  return { color: css(color), ink: css(letters) };
}

// Covers are read back from this one hidden canvas, so the canvases on the shelf are only written to.
const scratch = document.createElement("canvas");
const reader = scratch.getContext("2d", { willReadFrequently: true });

/*
  Draws `image` on `canvas` in the current ink: only how light each pixel is, stretched from the
  cover's own darkest to its lightest, so pale covers still show their type. A cover shaped very
  differently from the book (a square one, say) is shown whole on a band of the spine's color.
*/
export function printCover(canvas, image, width, height, bandColor, inks) {
  canvas.width = scratch.width = width;
  canvas.height = scratch.height = height;
  const cropScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const wholeScale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const scale = cropScale / wholeScale > 1.1 ? wholeScale : cropScale;
  const w = Math.round(image.naturalWidth * scale);
  const h = Math.round(image.naturalHeight * scale);
  const x = Math.round((width - w) / 2);
  const y = Math.round((height - h) / 2);
  reader.drawImage(image, x, y, w, h);

  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const picture = reader.getImageData(left, top, Math.min(w, width), Math.min(h, height));
  const pixels = picture.data;
  const counts = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i += 4) {
    const level = (pixels[i] * 54 + pixels[i + 1] * 183 + pixels[i + 2] * 19) >> 8;
    pixels[i] = level; // kept in the red channel for the second pass
    counts[level] += 1;
  }

  // The darkest and lightest 1% are left out, so one stray pixel can't set the range.
  const stray = pixels.length / 400;
  let low = 0;
  let high = 255;
  for (let seen = counts[0]; seen < stray && low < 254; seen += counts[low]) low += 1;
  for (let seen = counts[255]; seen < stray && high > low + 1; seen += counts[high]) high -= 1;

  const tones = Array.from({ length: 256 }, (_, level) =>
    mix(inks.dark, inks.light, Math.max(0, Math.min(1, (level - low) / (high - low))) * 0.94 + 0.04)
  );
  for (let i = 0; i < pixels.length; i += 4) {
    const tone = tones[pixels[i]];
    pixels[i] = tone[0];
    pixels[i + 1] = tone[1];
    pixels[i + 2] = tone[2];
  }
  const g = canvas.getContext("2d");
  g.fillStyle = bandColor;
  g.fillRect(0, 0, width, height);
  g.putImageData(picture, left, top);
}
