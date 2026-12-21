/*
  glyphs.js: draws a book's cover as text, the way the field behind the page draws everything:
  a grid of characters, denser where the cover has more going on, all in the site's one ink.
  Plain 2D canvas; the page keeps exactly one WebGL context (the field's).
*/

// From empty to full: the more a patch of cover stands out, the denser its character.
const RAMP = " .,:;-=+*xX#@";
const CELL_W = 7; // CSS pixels per character
const CELL_H = 12;

/*
  Shrink the cover to one pixel per character, and score each one by how far it is from the
  cover's usual brightness (its median). The cover's background, light or dark, falls away to
  blank space, and what is printed on it (type, pictures, rules) is drawn in glyphs.
*/
function contrastGrid(source, cols, rows) {
  const small = document.createElement("canvas");
  small.width = cols;
  small.height = rows;
  const g = small.getContext("2d", { willReadFrequently: true });
  g.drawImage(source, 0, 0, cols, rows);
  const { data } = g.getImageData(0, 0, cols, rows);
  const light = new Float32Array(cols * rows);
  for (let i = 0; i < light.length; i++) {
    light[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  }
  const median = Float32Array.from(light).sort()[Math.floor(light.length / 2)];
  const distance = light.map((value) => Math.abs(value - median));
  // Stretch to the strongest difference, so a quiet cover still shows; a floor keeps flat noise quiet.
  const strongest = Math.max(0.15, ...distance);
  return distance.map((value) => value / strongest);
}

let drawing = 0; // which drawing is current, so a newer one stops an older animation

/*
  Draws `source` (an image or canvas) into `canvas`, as large as fits, centered, in `ink`.
  With motion on, the characters arrive in a scattered order over about half a second,
  flickering through random glyphs before they settle.
*/
export function drawGlyphCover(canvas, source, ink, animate) {
  const id = ++drawing;
  // The layout size, not getBoundingClientRect(): the page may be mid-flight, scaled by a transform.
  const box = { width: canvas.clientWidth, height: canvas.clientHeight };
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(box.width * ratio));
  canvas.height = Math.max(1, Math.round(box.height * ratio));
  const g = canvas.getContext("2d");
  g.setTransform(ratio, 0, 0, ratio, 0, 0);

  const sourceW = source.naturalWidth || source.width;
  const sourceH = source.naturalHeight || source.height;
  const fit = Math.min(box.width / sourceW, box.height / sourceH);
  const cols = Math.max(4, Math.floor((sourceW * fit) / CELL_W));
  const rows = Math.max(4, Math.floor((sourceH * fit) / CELL_H));
  const left = (box.width - cols * CELL_W) / 2;
  const top = (box.height - rows * CELL_H) / 2;
  const light = contrastGrid(source, cols, rows);

  // Every cell gets a moment (0 to 1) when it settles; random, so the cover assembles like static clearing.
  const settleAt = Array.from(light, () => Math.random());
  const charFor = (value) => RAMP[Math.min(RAMP.length - 1, Math.floor(value * RAMP.length))];

  function paint(progress) {
    g.clearRect(0, 0, box.width, box.height);
    g.fillStyle = ink;
    g.font = `${CELL_H - 1}px ui-monospace, Menlo, Consolas, monospace`;
    g.textBaseline = "top";
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        let char = charFor(light[i]);
        if (settleAt[i] > progress) {
          // Not settled yet: blank, or a flicker of noise just before it lands.
          if (settleAt[i] - progress > 0.15 || char === " ") continue;
          char = RAMP[1 + Math.floor(Math.random() * (RAMP.length - 1))];
        }
        if (char !== " ") g.fillText(char, left + col * CELL_W, top + row * CELL_H);
      }
    }
  }

  if (!animate) {
    paint(1);
    return;
  }
  const start = performance.now();
  const DURATION = 650;
  const frame = (now) => {
    if (id !== drawing) return;
    const progress = Math.min(1, (now - start) / DURATION);
    paint(progress);
    if (progress < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// Stops any drawing in progress and empties the canvas.
export function clearGlyphCover(canvas) {
  drawing++;
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
}
