/*
  design/prototype/field.js: a throwaway copy of static/js/art.js for the
  Phase 1 prototype. Three changes, each marked "PROTOTYPE":
  1. the seed comes from Wesley's data (window.PROTO.seed),
  2. the blueprint labels show real numbers,
  3. window.protoField can re-form the field into a book cover and back.
  Not deployed. Phase 2 and Phase 4 will make these changes in art.js itself.

  art.js: the moving ASCII art behind the page.

  How it works:
  1. The window is split into a grid of character cells, like a terminal.
  2. A scene is drawn once into that grid: blueprint geometry, circuit traces,
     spires and a sunburst. Each cell stores four numbers: how bright it is,
     which exact character it wants (if any), which layer it belongs to, and
     when it appears, so the drawing plots itself in when the page loads.
  3. Every frame, a small WebGL program (a "shader") turns each cell into a
     character or a dot and adds the live effects: current running along the
     circuits, glitch tears, color fringing, a scanner sweep, and a lens that
     scrambles characters around the cursor.

  The page's real content is plain HTML on top, so everything still works if
  this file never runs. All of the art is generated here in code.
*/
(() => {
  "use strict";

  let canvas = document.getElementById("art");
  if (!canvas) return;
  const body = document.body;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FONT = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "DejaVu Sans Mono", monospace';

  // ------------------------------------------------------------ characters

  const RAMP = " .,:-=+*xX#%@"; // from empty to brightest
  const EXTRA = "─│┼┌┐└┘├┤┬┴/\\o·|_<>[]";
  const LABEL = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.:/#()";
  const GLYPHS = [...new Set([...RAMP, ...EXTRA, ...LABEL])];
  const GLYPH_INDEX = {};
  GLYPHS.forEach((ch, i) => {
    GLYPH_INDEX[ch] = i;
  });
  const LINE_CHARS = new Set(["─", "│"]);
  const glyphCode = (ch) => (ch in GLYPH_INDEX ? GLYPH_INDEX[ch] + 1 : 0); // 0 means "use the ramp"

  // ------------------------------------------------------------ settings

  const PALETTES = {
    bone: { fg: [233, 228, 212], bg: [5, 5, 5], accent: [255, 255, 255] },
    red: { fg: [255, 74, 61], bg: [7, 0, 0], accent: [255, 217, 210] },
    cyan: { fg: [127, 233, 255], bg: [0, 7, 10], accent: [233, 253, 255] },
    paper: { fg: [20, 20, 20], bg: [235, 229, 214], accent: [179, 38, 30] },
  };
  const CHOICES = { palette: Object.keys(PALETTES), mode: ["ascii", "dots"] };

  const saved = {
    get(key) {
      try {
        return window.localStorage.getItem("hub-" + key);
      } catch (error) {
        return null; // storage can be blocked; the defaults still work
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem("hub-" + key, value);
      } catch (error) {
        /* storage blocked: the choice just won't be remembered */
      }
    },
  };

  const state = {
    palette: saved.get("palette") || body.dataset.palette || "bone",
    mode: saved.get("mode") || body.dataset.mode || "ascii",
    seed: window.PROTO ? window.PROTO.seed : parseInt(body.dataset.seed, 10) || 7, // PROTOTYPE 1
    motion: saved.get("motion") ? saved.get("motion") === "on" : !reducedMotion.matches,
  };
  if (!PALETTES[state.palette]) state.palette = "bone";
  if (!CHOICES.mode.includes(state.mode)) state.mode = "ascii";

  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // A random number generator that gives the same sequence for the same seed,
  // so the composition stays the same between visits.
  function seededRandom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------------ the scene

  // Draws the whole composition into a cols x rows grid.
  // Returns the cell data plus the paths that live current can run along.
  function buildScene(cols, rows, seed, aspect) {
    const rand = seededRandom(seed);
    const between = (a, b) => a + (b - a) * rand();
    const int = (a, b) => Math.floor(between(a, b + 1));
    // Per cell: brightness, character, texture-field strength, reveal time.
    // (The `layer` arguments below just label which part of the drawing a call belongs to.)
    const cells = new Uint8Array(cols * rows * 4);
    for (let i = 3; i < cells.length; i += 4) cells[i] = 255;
    const traces = [];
    const tips = [];

    function plot(x, y, value, ch, layer, reveal) {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      const i = (y * cols + x) * 4;
      let glyph = ch ? glyphCode(ch) : 0;
      const old = cells[i + 1] ? GLYPHS[cells[i + 1] - 1] : "";
      if (cells[i] && LINE_CHARS.has(old) && LINE_CHARS.has(ch) && old !== ch) glyph = glyphCode("┼");
      const v = Math.round(clamp01(value) * 255);
      if (v >= cells[i]) {
        cells[i] = v;
        cells[i + 1] = glyph;
      } else if (glyph === glyphCode("┼")) {
        cells[i + 1] = glyph;
      }
      cells[i + 3] = Math.min(cells[i + 3], Math.round(clamp01(reveal) * 250));
    }

    // The character that best matches a direction on screen (sx right, sy down).
    function slopeChar(sx, sy) {
      const angle = Math.abs(Math.atan2(sy, sx));
      if (angle < 0.39 || angle > 2.75) return "─";
      if (angle > 1.18 && angle < 1.96) return "│";
      return sx * sy > 0 ? "\\" : "/";
    }

    // A straight line. r0 and r1 are when its two ends appear (0 = first, 1 = last).
    function line(x0, y0, x1, y1, value, layer, r0, r1, ch, gap = 1) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      const glyph = ch || slopeChar(dx * aspect, dy);
      for (let s = 0; s <= steps; s += gap) {
        const t = s / steps;
        plot(x0 + dx * t, y0 + dy * t, value, glyph, layer, r0 + (r1 - r0) * t);
      }
    }

    // A circle (or part of one) that looks round even though cells are taller than wide.
    function ring(cx, cy, radius, value, layer, r0, r1, start = 0, sweep = Math.PI * 2, gap = 1) {
      const rx = radius / aspect;
      const steps = Math.ceil((rx + radius) * Math.abs(sweep)) + 8;
      let lastKey = "";
      let count = 0;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const a = start + sweep * t;
        const x = Math.round(cx + Math.cos(a) * rx);
        const y = Math.round(cy + Math.sin(a) * radius);
        const key = x + "," + y;
        if (key === lastKey) continue;
        lastKey = key;
        if (count++ % gap) continue;
        plot(x, y, value, slopeChar(-Math.sin(a), Math.cos(a)), layer, r0 + (r1 - r0) * t);
      }
    }

    // A curl that winds outward from its center, like ink filigree.
    function spiral(x0, y0, size, turns, dir, value, r0, r1) {
      const steps = Math.ceil(turns * 48);
      let prev = null;
      let lastKey = "";
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const a = dir * t * turns * Math.PI * 2;
        const r = size * Math.pow(t, 1.3);
        const x = x0 + (Math.cos(a) * r) / aspect;
        const y = y0 + Math.sin(a) * r;
        if (prev) {
          const key = Math.round(x) + "," + Math.round(y);
          if (key !== lastKey) {
            plot(x, y, value, slopeChar((x - prev[0]) * aspect, y - prev[1]), 5, r0 + (r1 - r0) * t);
            lastKey = key;
          }
        }
        prev = [x, y];
      }
      plot(x0, y0, value, "o", 5, r0);
    }

    function label(x, y, text, value, reveal) {
      [...text.toUpperCase()].forEach((ch, k) => {
        if (ch !== " " && ch in GLYPH_INDEX) plot(x + k, y, value, ch, 6, reveal);
      });
    }

    // A circuit trace: a straight run, a 45 degree jog, another straight run, then a pad.
    function trace(x, y, dirX, run1, jog, dirY, run2, value, r0, r1) {
      const path = [];
      const total = Math.max(1, run1 + jog + run2);
      let px = x;
      let py = y;
      let n = 0;
      const step = (sx, sy, ch) => {
        px += sx;
        py += sy;
        n += 1;
        plot(px, py, value, ch, 2, r0 + ((r1 - r0) * n) / total);
        path.push([Math.round(px), Math.round(py)]);
      };
      for (let k = 0; k < run1; k++) step(dirX, 0, "─");
      for (let k = 0; k < jog; k++) step(dirX, dirY, dirX * dirY > 0 ? "\\" : "/");
      for (let k = 0; k < run2; k++) step(0, dirY, "│");
      plot(px, py, value + 0.15, "o", 2, r1);
      if (path.length > 3) traces.push(path);
    }

    const W = cols;
    const H = rows;
    const portrait = W * aspect < H; // screen taller than wide

    // 1. Blueprint geometry, centered behind the name.
    const cx = W * 0.5;
    const cy = H * (portrait ? 0.42 : 0.47);
    const R = Math.min(H * 0.27, W * aspect * 0.3); // base radius, measured in rows
    const g = 0.58;
    ring(cx, cy, R * 1.4, g * 0.8, 1, 0.02, 0.3, -Math.PI / 2, Math.PI * 2, 2);
    ring(cx, cy, R, g, 1, 0.05, 0.35);
    ring(cx, cy, R * 0.55, g, 1, 0.1, 0.4);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
      const px = cx + (Math.cos(a) * R * 0.5) / aspect;
      const py = cy + Math.sin(a) * R * 0.5;
      ring(px, py, R * 0.5, g * 0.7, 1, 0.15 + k * 0.03, 0.35 + k * 0.03);
    }
    const side = (R * 1.15) / aspect; // pillar distance from the center, in columns
    const top = cy - R * 1.65;
    const bottom = cy + R * 1.65;
    line(cx - side, top, cx - side, bottom, g, 1, 0, 0.25, "│");
    line(cx + side, top, cx + side, bottom, g, 1, 0, 0.25, "│");
    [top, cy, bottom].forEach((y, k) => {
      line(cx - side - 4, y, cx + side + 4, y, g * 0.9, 1, 0.05 * k, 0.3 + 0.05 * k, "─");
      for (let x = Math.ceil(cx - side); x <= cx + side; x += 4) plot(x, y + 1, g * 0.6, "·", 1, 0.3);
    });
    line(cx - side, top, cx, bottom, g * 0.55, 1, 0.2, 0.5);
    line(cx + side, top, cx, bottom, g * 0.55, 1, 0.2, 0.5);
    line(cx - side, bottom, cx, top, g * 0.55, 1, 0.25, 0.55);
    line(cx + side, bottom, cx, top, g * 0.55, 1, 0.25, 0.55);
    line(cx, top - 2, cx, bottom + 2, g * 0.7, 1, 0, 0.3, "│", 2);
    // PROTOTYPE 2: books read, repos, pages read this year
    const numbers = window.PROTO ? window.PROTO.numbers : { books: 1, repos: 0, pagesThisYear: 0 };
    label(cx - side + 2, top + 1, "FIG. " + numbers.books, 0.65, 0.45);
    label(cx + 2, top - 2, "AXIS", 0.55, 0.4);
    label(cx + side + 2, top, "LV." + numbers.repos, 0.55, 0.5);
    label(cx + side + 2, cy, "PG." + numbers.pagesThisYear, 0.55, 0.5);
    if (cx - side - 9 >= 0) label(cx - side - 9, cy - 2, "PLANE", 0.5, 0.55);
    spiral(cx + side + 6, cy + R * 0.9, R * 0.35, 1.6, 1, 0.6, 0.4, 0.7);
    spiral(cx - side - 6, cy - R * 0.9, R * 0.3, 1.4, -1, 0.6, 0.4, 0.7);

    // 2. A circuit: a spine with a crossbar near the top, and traces branching off it.
    const c = 0.92;
    const spineX = Math.round(W * (portrait ? 0.86 : 0.84));
    const spineEnd = Math.round(H * (portrait ? 0.34 : 0.62));
    const barY = Math.round(H * 0.14);
    line(spineX, 0, spineX, spineEnd, c, 2, 0.15, 0.45, "│");
    line(spineX - 12, barY, spineX + 10, barY, c, 2, 0.2, 0.4, "─");
    const traceCount = portrait ? 7 : 12;
    for (let k = 0; k < traceCount; k++) {
      if (rand() < 0.35) {
        const x = spineX + int(-11, 9);
        trace(x, barY, rand() < 0.5 ? -1 : 1, int(0, 3), int(1, 3), rand() < 0.7 ? 1 : -1, int(3, 10), c, 0.3, 0.7);
      } else {
        const y = int(barY + 2, Math.max(barY + 3, spineEnd - 2));
        const dirX = rand() < 0.6 ? -1 : 1;
        const dirY = rand() < 0.5 ? -1 : 1;
        const run1 = int(3, 14);
        const jog = int(1, 4);
        const run2 = int(2, 9);
        trace(spineX, y, dirX, run1, jog, dirY, run2, c, 0.35, 0.8);
        if (rand() < 0.35) trace(spineX, y + 2, dirX, run1 + 2, jog, dirY, run2, c * 0.9, 0.4, 0.85); // a parallel bus line
      }
    }
    if (!portrait) {
      const leftX = Math.round(W * 0.1);
      const leftEnd = Math.round(H * 0.3);
      line(leftX, 0, leftX, leftEnd, c * 0.8, 2, 0.2, 0.5, "│");
      for (let k = 0; k < 5; k++) {
        trace(leftX, int(2, leftEnd - 1), rand() < 0.5 ? -1 : 1, int(2, 8), int(1, 3), rand() < 0.5 ? -1 : 1, int(2, 6), c * 0.85, 0.3, 0.75);
      }
    }

    // 3. Spires growing up from the bottom left, with thorns, beads and a cross on top.
    const ground = H - 1;
    const zoneStart = W * 0.03;
    const zoneEnd = W * (portrait ? 0.45 : 0.3);
    for (let x = Math.floor(zoneStart) - 2; x <= zoneEnd + 3; x++) {
      if (rand() < 0.8) plot(x, ground, 0.5, "_", 3, 0.3);
    }
    const spireCount = portrait ? 5 : 8;
    for (let k = 0; k < spireCount; k++) {
      const x = Math.round(between(zoneStart, zoneEnd));
      const height = Math.max(4, Math.round(H * between(0.12, portrait ? 0.38 : 0.5)));
      const topY = ground - height;
      const value = 0.95;
      const path = [];
      for (let y = ground; y >= topY; y--) {
        const f = (ground - y) / height; // 0 at the ground, 1 at the tip
        plot(x, y, value, "│", 3, 0.35 + 0.55 * f);
        path.push([x, y]);
        if (y < ground - 1 && y > topY + 1 && rand() < 0.22) {
          const dir = rand() < 0.5 ? -1 : 1;
          const len = int(1, 3);
          for (let j = 1; j <= len; j++) plot(x + dir * j, y - j, value * 0.8, dir < 0 ? "\\" : "/", 3, 0.4 + 0.55 * f);
        }
        if (rand() < 0.05) plot(x, y, value, "o", 3, 0.35 + 0.55 * f);
      }
      plot(x - 1, topY + 1, value, "─", 3, 0.92);
      plot(x + 1, topY + 1, value, "─", 3, 0.92);
      plot(x, topY + 1, value, "┼", 3, 0.92);
      plot(x, topY - 1, value, "·", 3, 0.95);
      tips.push([x, Math.max(0, topY - 1)]);
      traces.push(path); // current can climb the spires too
    }
    for (let k = 0; k < (portrait ? 3 : 5); k++) {
      ring(between(zoneStart, zoneEnd), ground - between(1, H * 0.12), between(1.5, 3.5), 0.5, 3, 0.45, 0.7, between(0, Math.PI * 2), Math.PI * between(0.8, 1.4));
    }

    // 4. A sunburst at the bottom right.
    const sunX = W * (portrait ? 0.72 : 0.74);
    const sunY = H * (portrait ? 0.82 : 0.8);
    ring(sunX, sunY, 1.2, 0.9, 4, 0.5, 0.6);
    plot(sunX, sunY, 0.95, "@", 4, 0.5);
    const rays = portrait ? 14 : 22;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * Math.PI * 2 + between(-0.08, 0.08);
      const len = between(2.5, portrait ? 6 : 8);
      const x0 = sunX + (Math.cos(a) * 2.2) / aspect;
      const y0 = sunY + Math.sin(a) * 2.2;
      const x1 = sunX + (Math.cos(a) * len) / aspect;
      const y1 = sunY + Math.sin(a) * len;
      line(x0, y0, x1, y1, 0.85, 4, 0.55, 0.85);
      if (rand() < 0.4) plot(x1, y1, 0.9, "·", 4, 0.88);
    }
    if (!portrait) spiral(W * 0.62, H * 0.93, R * 0.25, 1.3, 1, 0.55, 0.5, 0.75);

    // 5. A soft field of texture under the lines: a halo around the blueprint,
    // haze rising off the ground, and a glow around the sun. The shader makes it
    // drift and shimmer, which gives the dense, living ASCII grain.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const hx = (x - cx) * aspect;
        const hy = y - cy;
        const d = Math.sqrt(hx * hx + hy * hy);
        const halo = Math.exp(-Math.pow((d - R * 1.75) / (R * 0.32), 2)) * 0.55;
        const haze = Math.pow(clamp01((y - H * 0.68) / (H * 0.32)), 1.6) * 0.5;
        const sx = (x - sunX) * aspect;
        const sy = y - sunY;
        const glow = Math.exp(-(sx * sx + sy * sy) / 30) * 0.75;
        cells[(y * W + x) * 4 + 2] = Math.round(clamp01(Math.max(halo, haze, glow)) * 255);
      }
    }

    return { cells, traces, tips };
  }

  // ------------------------------------------------------------ the shader

  const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uScene;   // r: brightness, g: character + 1, b: texture field, a: reveal time
uniform sampler2D uLive;    // r: current and sparks, g: character + 1
uniform sampler2D uAtlas;   // every character, side by side
uniform vec2 uGrid;         // columns, rows
uniform float uGlyphs;      // how many characters are in the atlas
uniform float uRamp;        // how many of them form the brightness ramp
uniform float uTime;
uniform float uReveal;      // 0 to 1: how much of the drawing has plotted in
uniform float uDots;        // 1 = draw dots instead of characters
uniform float uAspect;      // cell width / cell height
uniform vec3 uFg;
uniform vec3 uBg;
uniform vec3 uAccent;
uniform vec3 uPointer;      // x, y in cells, z = strength
uniform vec4 uGlitch;       // band top, band height, sideways shift, strength
uniform float uScan;        // the scanner's column

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Smooth random hills: nearby cells get similar values, which makes the grain drift.
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

vec4 cellAt(sampler2D tex, vec2 cell) {
  return texture2D(tex, (cell + 0.5) / uGrid);
}

float glyphAt(float index, vec2 local) {
  vec2 uv = vec2((index + clamp(local.x, 0.02, 0.98)) / uGlyphs, clamp(local.y, 0.0, 1.0));
  return texture2D(uAtlas, uv).r;
}

float dotAt(vec2 local, float level) {
  vec2 p = (local - 0.5) * vec2(uAspect, 1.0);
  float radius = 0.5 * uAspect * sqrt(level);
  return 1.0 - smoothstep(radius - 0.05, radius + 0.02, length(p));
}

void main() {
  vec2 pos = vUv * uGrid;
  float band = step(uGlitch.x, pos.y) * step(pos.y, uGlitch.x + uGlitch.y) * uGlitch.w;
  pos.x -= band * uGlitch.z;
  vec2 cell = floor(pos);
  vec2 local = fract(pos);

  vec4 scene = cellAt(uScene, cell);
  vec4 live = cellAt(uLive, cell);
  float shown = step(scene.a, uReveal);
  float level = scene.r * shown;

  // VHS smear: inside a glitch band, brightness drags to the right
  float smear = max(cellAt(uScene, cell - vec2(1.0, 0.0)).r * 0.7,
                max(cellAt(uScene, cell - vec2(2.0, 0.0)).r * 0.45,
                    cellAt(uScene, cell - vec2(3.0, 0.0)).r * 0.25));
  level = max(level, smear * band);

  level *= 0.86 + 0.14 * hash(cell + floor(uTime * 9.0));          // flicker
  level *= 0.9 + 0.1 * sin(uTime * 0.7 + cell.y * 0.05);           // slow breathing
  float drift = noise(cell * vec2(0.11, 0.19) + vec2(uTime * 0.35, -uTime * 0.22));
  level = max(level, scene.b * uReveal * (0.15 + 0.85 * drift) * 0.62);      // texture field
  level = max(level, step(0.988, hash(cell * 1.31 + floor(uTime * 0.6))) * 0.16);  // dust
  level += exp(-abs(pos.x - uScan) * 0.8) * (scene.r * shown * 0.55 + 0.04);      // scanner
  level = max(level, live.r);

  vec2 delta = (cell + 0.5 - uPointer.xy) * vec2(uAspect, 1.0);
  float dist = length(delta);
  float lens = uPointer.z * (1.0 - smoothstep(3.5, 6.5, dist));
  float halo = uPointer.z * (1.0 - smoothstep(0.0, 0.7, abs(dist - 7.0)));

  float index;
  if (live.g > 0.0) {
    index = floor(live.g * 255.0 + 0.5) - 1.0;
  } else if (scene.g > 0.0 && shown > 0.5) {
    index = floor(scene.g * 255.0 + 0.5) - 1.0;
  } else {
    index = floor(clamp(level, 0.0, 1.0) * (uRamp - 1.0) + 0.5);
  }
  if (lens > 0.01) {
    float tick = floor(uTime * 16.0);
    if (hash(cell + tick) < lens) index = 1.0 + floor(hash(cell * 3.7 + tick) * (uRamp - 1.0));
    level = max(level, lens * (0.3 + 0.7 * hash(cell + floor(uTime * 5.0))));
  }
  if (halo > 0.25 && level < 0.3) {
    index = 1.0;
    level = max(level, halo * 0.5);
  }

  float ca = uGlitch.w * 0.28;   // color fringing, only while a glitch tears through
  float strength = clamp(level * 1.15, 0.0, 1.0);
  vec3 ink;
  if (uDots > 0.5) {
    ink = vec3(dotAt(local + vec2(ca, 0.0), strength), dotAt(local, strength), dotAt(local - vec2(ca, 0.0), strength));
    ink *= step(0.02, strength) * (0.5 + 0.5 * strength);
  } else {
    ink = vec3(glyphAt(index, local + vec2(ca, 0.0)), glyphAt(index, local), glyphAt(index, local - vec2(ca, 0.0))) * strength;
  }
  vec3 color = mix(uBg, uFg, ink);
  color = mix(color, uAccent, ink.g * clamp(live.r * 1.2, 0.0, 1.0) * 0.85);
  gl_FragColor = vec4(color, 1.0);
}`;

  // Draws every character once into a strip that the shader looks them up in.
  function makeAtlas() {
    const gw = 24;
    const gh = 40;
    const atlas = document.createElement("canvas");
    atlas.width = gw * GLYPHS.length;
    atlas.height = gh;
    const ctx = atlas.getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, atlas.width, atlas.height);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.round(gh * 0.72)}px ${FONT}`;
    const mid = gh / 2;
    const half = gw / 2;
    GLYPHS.forEach((ch, k) => {
      const left = k * gw;
      const seg = (x0, y0, x1, y1) => {
        ctx.beginPath();
        ctx.moveTo(left + x0, y0);
        ctx.lineTo(left + x1, y1);
        ctx.stroke();
      };
      // Line characters are drawn by hand so they touch the cell edges and join up.
      switch (ch) {
        case "─": seg(0, mid, gw, mid); break;
        case "│": seg(half, 0, half, gh); break;
        case "┼": seg(0, mid, gw, mid); seg(half, 0, half, gh); break;
        case "┌": seg(half, mid, gw, mid); seg(half, mid, half, gh); break;
        case "┐": seg(0, mid, half, mid); seg(half, mid, half, gh); break;
        case "└": seg(half, mid, gw, mid); seg(half, 0, half, mid); break;
        case "┘": seg(0, mid, half, mid); seg(half, 0, half, mid); break;
        case "├": seg(half, 0, half, gh); seg(half, mid, gw, mid); break;
        case "┤": seg(half, 0, half, gh); seg(0, mid, half, mid); break;
        case "┬": seg(0, mid, gw, mid); seg(half, mid, half, gh); break;
        case "┴": seg(0, mid, gw, mid); seg(half, 0, half, mid); break;
        case "/": seg(gw, 0, 0, gh); break;
        case "\\": seg(0, 0, gw, gh); break;
        case "·":
          ctx.beginPath();
          ctx.arc(left + half, mid, 2.4, 0, Math.PI * 2);
          ctx.fill();
          break;
        default:
          ctx.fillText(ch, left + half, mid + 1);
      }
    });
    return atlas;
  }

  // ------------------------------------------------------------ runtime state

  let gl = null;
  let program = null;
  let uniforms = {};
  let textures = {};
  let cols = 0;
  let rows = 0;
  let cellW = 9;
  let cellH = 15;
  let aspect = 0.6;
  let sizeKey = "";
  let scene = null;
  let live = null;
  let base = null;
  let rafId = 0;
  let lastFrame = 0;
  let revealStart = 0;
  const timeZero = performance.now();
  const pulses = [];
  const sparks = [];
  const pointer = { x: -100, y: -100, last: -1e9 };
  const glitch = { y: 0, h: 0, shift: 0, amount: 0, until: 0, next: performance.now() + 2500 };

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function makeTexture(filter) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  function setupGL() {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);

    const buffer = gl.createBuffer(); // one big triangle that covers the screen
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    [
      "uScene", "uLive", "uAtlas", "uGrid", "uGlyphs", "uRamp", "uTime", "uReveal", "uDots",
      "uAspect", "uFg", "uBg", "uAccent", "uPointer", "uGlitch", "uScan",
    ].forEach((name) => {
      uniforms[name] = gl.getUniformLocation(program, name);
    });

    textures.scene = makeTexture(gl.NEAREST);
    textures.live = makeTexture(gl.NEAREST);
    textures.atlas = makeTexture(gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, textures.atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeAtlas());

    gl.uniform1i(uniforms.uScene, 0);
    gl.uniform1i(uniforms.uLive, 1);
    gl.uniform1i(uniforms.uAtlas, 2);
    gl.uniform1f(uniforms.uGlyphs, GLYPHS.length);
    gl.uniform1f(uniforms.uRamp, RAMP.length);
  }

  function uploadScene() {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, textures.scene);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene.cells);
    gl.bindTexture(gl.TEXTURE_2D, textures.live);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, live);
  }

  // Works out the grid for the current window size and redraws the scene.
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const key = w + "x" + h;
    if (key === sizeKey) return false;
    sizeKey = key;
    const small = w < 640;
    cellW = small ? 7 : 9;
    cellH = small ? 12 : 15;
    aspect = cellW / cellH;
    const dpr = Math.min(window.devicePixelRatio || 1, w > 1200 ? 1.5 : 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    cols = Math.ceil(w / cellW);
    rows = Math.ceil(h / cellH);
    scene = buildScene(cols, rows, state.seed, aspect);
    base = scene.cells.slice(); // PROTOTYPE 3: the blueprint, kept so a cover can dissolve back into it
    if (morph.source) morph.target = coverCells(morph.source, morph.rect);
    morph.dirty = true;
    live = new Uint8Array(cols * rows * 4);
    pulses.length = 0;
    sparks.length = 0;
    uploadScene();
    return true;
  }

  // ------------------------------------------------------------ live effects

  function setLive(x, y, value, glyph) {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    const i = (y * cols + x) * 4;
    const v = Math.round(clamp01(value) * 255);
    if (v > live[i]) live[i] = v;
    if (glyph) live[i + 1] = glyph;
  }

  function spawnPulse() {
    if (!scene.traces.length) return;
    const path = scene.traces[Math.floor(Math.random() * scene.traces.length)];
    pulses.push({ path, at: 0, speed: 9 + Math.random() * 16, tail: 4 + Math.floor(Math.random() * 6) });
  }

  function triggerGlitch(now, y, height, shift) {
    glitch.y = y;
    glitch.h = height;
    glitch.shift = shift;
    glitch.amount = 1;
    glitch.until = now + 90 + Math.random() * 160;
  }

  function updateLive(dt, now, revealed) {
    live.fill(0);
    if (revealed && pulses.length < Math.min(18, scene.traces.length) && Math.random() < dt * 4) spawnPulse();
    for (let p = pulses.length - 1; p >= 0; p--) {
      const pulse = pulses[p];
      pulse.at += pulse.speed * dt;
      const head = Math.floor(pulse.at);
      if (head - pulse.tail >= pulse.path.length) {
        pulses.splice(p, 1);
        continue;
      }
      for (let k = 0; k <= pulse.tail; k++) {
        const index = head - k;
        if (index < 0 || index >= pulse.path.length) continue;
        const [x, y] = pulse.path[index];
        setLive(x, y, Math.pow(1 - k / (pulse.tail + 1), 1.6), 0);
      }
    }
    if (revealed && scene.tips.length && Math.random() < dt * 1.5) {
      const [x, y] = scene.tips[Math.floor(Math.random() * scene.tips.length)];
      sparks.push({ x, y, life: 0.25 });
    }
    for (let s = sparks.length - 1; s >= 0; s--) {
      const spark = sparks[s];
      spark.life -= dt;
      if (spark.life <= 0) {
        sparks.splice(s, 1);
        continue;
      }
      setLive(spark.x, spark.y, 1, glyphCode("*"));
      setLive(spark.x - 1, spark.y, 0.6, glyphCode("-"));
      setLive(spark.x + 1, spark.y, 0.6, glyphCode("-"));
    }
    if (now > glitch.until) glitch.amount = 0;
    if (now > glitch.next) {
      triggerGlitch(now, Math.random() * rows, 1 + Math.random() * 5, (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 10));
      glitch.next = now + 2200 + Math.random() * 4300;
    }
  }


  // ------------------------------------------------------------ PROTOTYPE 3: the field becomes a cover

  // morph.p runs from 0 (blueprint) to 1 (cover). Each cell flips at its own
  // moment, row bands first, so the cover tears in like a bad VHS tracking line.
  const morph = { p: 0, goal: 0, from: 0, start: 0, duration: 1000, source: null, rect: null, target: null, order: null, tint: null, dim: 1 };

  // Samples a cover (an <img> or <canvas>) into the glyph grid inside rect (CSS pixels).
  function coverCells(source, rect) {
    const target = new Uint8Array(cols * rows * 4);
    for (let i = 0; i < target.length; i += 4) {
      target[i] = Math.round(base[i] * 0.22); // the blueprint stays, faintly, around the cover
      target[i + 1] = base[i + 1];
      target[i + 2] = Math.round(base[i + 2] * 0.3);
      target[i + 3] = 0;
    }
    const x0 = Math.round(rect.x / cellW);
    const y0 = Math.round(rect.y / cellH);
    const w = Math.max(1, Math.round(rect.w / cellW));
    const h = Math.max(1, Math.round(rect.h / cellH));
    const sample = document.createElement("canvas");
    sample.width = w;
    sample.height = h;
    const ctx = sample.getContext("2d");
    ctx.drawImage(source, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // Stretch each cover's own darkest to lightest, so pale covers still show their type and pictures.
    const lights = new Float32Array(w * h);
    let darkest = 1;
    let lightest = 0;
    for (let k = 0; k < w * h; k++) {
      const p = k * 4;
      lights[k] = (0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]) / 255;
      darkest = Math.min(darkest, lights[k]);
      lightest = Math.max(lightest, lights[k]);
    }
    const range = Math.max(0.15, lightest - darkest);
    // On a black page a pale cover reads best as its ink: its type and pictures become the glyphs.
    let mean = 0;
    for (let k = 0; k < w * h; k++) mean += (lights[k] - darkest) / range;
    const invert = mean / (w * h) > 0.55;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx = x0 + x;
        const gy = y0 + y;
        if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
        const stretched = (lights[y * w + x] - darkest) / range;
        const light = invert ? 1 - stretched : stretched;
        const i = (gy * cols + gx) * 4;
        target[i] = Math.round((0.06 + 0.9 * Math.pow(light, 1.4)) * 255);
        target[i + 1] = 0; // let the brightness pick the character from the ramp
        target[i + 2] = 0;
      }
    }
    return target;
  }

  function makeOrder() {
    const order = new Float32Array(cols * rows);
    const random = seededRandom(state.seed + 99);
    const bands = [];
    for (let y = 0; y < rows; y += 1 + Math.floor(random() * 4)) bands.push([y, random()]);
    let band = 0;
    for (let y = 0; y < rows; y++) {
      while (band + 1 < bands.length && bands[band + 1][0] <= y) band++;
      for (let x = 0; x < cols; x++) order[y * cols + x] = 0.7 * bands[band][1] + 0.3 * random();
    }
    return order;
  }

  function writeMorph() {
    const cells = scene.cells;
    const p = morph.p;
    for (let c = 0; c < cols * rows; c++) {
      const i = c * 4;
      const t = morph.order ? morph.order[c] : 0;
      const useCover = morph.target && p > t;
      const from = useCover ? morph.target : base;
      const dim = useCover ? 1 : morph.dim;
      cells[i] = Math.round(from[i] * dim);
      cells[i + 1] = from[i + 1];
      cells[i + 2] = Math.round(from[i + 2] * dim);
      cells[i + 3] = from[i + 3];
      if (morph.target && p > 0 && p < 1 && Math.abs(p - t) < 0.05) {
        cells[i] = 230; // the tearing edge
        cells[i + 1] = glyphCode("#");
      }
    }
    if (gl) {
      gl.bindTexture(gl.TEXTURE_2D, textures.scene);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, cells);
    }
  }

  function stepMorph(now) {
    if (morph.p === morph.goal && !morph.dirty) return;
    morph.dirty = false;
    if (!state.motion || !rafId) {
      morph.p = morph.goal; // reduced motion or no animation loop: swap at once, no glitch
    } else {
      const k = clamp01((now - morph.start) / morph.duration);
      morph.p = morph.from + (morph.goal - morph.from) * k;
      if (Math.random() < 0.35) triggerGlitch(now, Math.random() * rows, 1 + Math.random() * 4, (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 14));
    }
    writeMorph();
    if (morph.p === 0 && morph.goal === 0) morph.source = morph.target = morph.tint = null;
  }

  function goTo(goal) {
    morph.from = morph.p;
    morph.goal = goal;
    morph.start = performance.now();
    morph.dirty = true;
    if (!rafId) {
      stepMorph(performance.now());
      renderStill();
    }
  }

  window.protoField = {
    // source: a loaded <img> or <canvas>; rect: where it sits on screen; tint: [r, g, b] or null
    showCover(source, rect, tint) {
      if (!scene) return;
      morph.source = source;
      morph.rect = rect;
      morph.target = coverCells(source, rect);
      morph.order = makeOrder();
      morph.tint = tint;
      goTo(1);
    },
    clear() {
      if (morph.source) goTo(0);
    },
    // What the field shows right now, cell by cell, for tracker.js to watch for motion.
    sample(now) {
      if (!scene) return null;
      const reveal = state.motion ? 1 - Math.pow(1 - clamp01((now - revealStart) / 3200), 3) : 1;
      return { cols, rows, cellW, cellH, cells: scene.cells, live, reveal, glitch: state.motion ? glitch : null };
    },
    // 1 is the full blueprint; lower values quiet it behind a shelf or a window
    dim(amount) {
      morph.dim = amount;
      morph.dirty = true;
      if (!rafId && scene) {
        stepMorph(performance.now());
        renderStill();
      }
    },
  };

  // ------------------------------------------------------------ drawing

  function render(now) {
    const moving = state.motion;
    const colors = PALETTES[state.palette];
    const reveal = moving ? 1 - Math.pow(1 - clamp01((now - revealStart) / 3200), 3) : 1;
    const strength = moving ? clamp01(1 - (now - pointer.last - 700) / 800) : 0;
    const scan = moving ? (((now - timeZero) / 9000) % 1) * (cols + 40) - 20 : -1000;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures.scene);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures.live);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, live);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, textures.atlas);

    gl.uniform2f(uniforms.uGrid, cols, rows);
    gl.uniform1f(uniforms.uTime, moving ? (now - timeZero) / 1000 : 0);
    gl.uniform1f(uniforms.uReveal, reveal);
    gl.uniform1f(uniforms.uDots, state.mode === "dots" ? 1 : 0);
    gl.uniform1f(uniforms.uAspect, aspect);
    const fg = morph.tint ? colors.fg.map((v, k) => v + (morph.tint[k] - v) * morph.p) : colors.fg;
    gl.uniform3f(uniforms.uFg, fg[0] / 255, fg[1] / 255, fg[2] / 255);
    gl.uniform3f(uniforms.uBg, colors.bg[0] / 255, colors.bg[1] / 255, colors.bg[2] / 255);
    gl.uniform3f(uniforms.uAccent, colors.accent[0] / 255, colors.accent[1] / 255, colors.accent[2] / 255);
    gl.uniform3f(uniforms.uPointer, pointer.x, pointer.y, strength);
    gl.uniform4f(uniforms.uGlitch, glitch.y, glitch.h, glitch.shift, moving ? glitch.amount : 0);
    gl.uniform1f(uniforms.uScan, scan);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Without WebGL: draw one still frame with plain canvas text.
  function renderFallback() {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const colors = PALETTES[state.palette];
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.fillStyle = `rgb(${colors.bg.join(",")})`;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = `rgb(${colors.fg.join(",")})`;
    ctx.font = `${cellH - 2}px ${FONT}`;
    ctx.textBaseline = "top";
    const cw = w / cols;
    const ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        const v = scene.cells[i] / 255;
        if (v < 0.05) continue;
        const code = scene.cells[i + 1];
        ctx.globalAlpha = Math.min(1, v * 1.15);
        ctx.fillText(code ? GLYPHS[code - 1] : RAMP[Math.round(v * (RAMP.length - 1))], x * cw, y * ch);
      }
    }
    ctx.globalAlpha = 1;
  }

  function renderStill() {
    if (!scene) return;
    stepMorph(performance.now()); // a resize marks the cover dirty; redraw it, not the bare blueprint
    if (!gl) {
      renderFallback();
      return;
    }
    live.fill(0);
    render(performance.now());
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    if (now - lastFrame < 32) return; // about 30 frames a second is plenty
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    updateLive(dt, now, now - revealStart > 2600);
    stepMorph(now);
    render(now);
  }

  function start() {
    if (rafId || !gl || !state.motion || document.hidden) return;
    lastFrame = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function applyMotion() {
    body.classList.toggle("still", !state.motion);
    if (state.motion) {
      revealStart = Math.min(revealStart, performance.now() - 4000); // don't replay the plot-in
      start();
    } else {
      stop();
      renderStill();
    }
  }

  // ------------------------------------------------------------ controls and input

  function setupControls() {
    const box = document.querySelector(".controls");
    if (!box) return;
    box.hidden = false;
    const setLabel = (key, text) => {
      const el = box.querySelector(`[data-label="${key}"]`);
      if (el) el.textContent = text;
    };
    const refresh = () => {
      setLabel("mode", state.mode);
      setLabel("palette", state.palette);
      setLabel("motion", state.motion ? "on" : "off");
    };
    box.addEventListener("click", (event) => {
      const button = event.target.closest("[data-toggle]");
      if (!button) return;
      const key = button.dataset.toggle;
      if (key === "motion") {
        state.motion = !state.motion;
        saved.set("motion", state.motion ? "on" : "off");
        applyMotion();
      } else {
        const list = CHOICES[key];
        state[key] = list[(list.indexOf(state[key]) + 1) % list.length];
        saved.set(key, state[key]);
        body.dataset[key] = state[key];
        if (!rafId) renderStill();
      }
      refresh();
    });
    refresh();
  }

  function setupInput() {
    const track = (event) => {
      pointer.x = (event.clientX / Math.max(1, canvas.clientWidth)) * cols;
      pointer.y = (event.clientY / Math.max(1, canvas.clientHeight)) * rows;
      pointer.last = performance.now();
    };
    window.addEventListener("pointermove", track, { passive: true });
    window.addEventListener(
      "pointerdown",
      (event) => {
        track(event);
        const target = event.target;
        if (!state.motion || !scene || (target instanceof Element && target.closest("a, button, iframe"))) return;
        triggerGlitch(performance.now(), pointer.y - 2, 4, (Math.random() < 0.5 ? -1 : 1) * 8);
        for (let k = 0; k < 4; k++) spawnPulse();
      },
      { passive: true }
    );
    let lastScroll = window.scrollY;
    window.addEventListener(
      "scroll",
      () => {
        const delta = window.scrollY - lastScroll;
        lastScroll = window.scrollY;
        const now = performance.now();
        if (state.motion && Math.abs(delta) > 40 && now > glitch.until + 400) {
          triggerGlitch(now, Math.random() * rows, 1 + Math.random() * 3, Math.sign(delta) * Math.min(12, Math.abs(delta) / 12));
        }
      },
      { passive: true }
    );
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (resize() && !rafId) renderStill();
      }, 150);
    });
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    const onMotionSetting = () => {
      if (saved.get("motion")) return; // a choice made with the button wins
      state.motion = !reducedMotion.matches;
      applyMotion();
    };
    if (reducedMotion.addEventListener) reducedMotion.addEventListener("change", onMotionSetting);
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      stop();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      setupGL();
      uploadScene();
      if (state.motion) start();
      else renderStill();
    });
  }

  // ------------------------------------------------------------ start up

  try {
    body.dataset.palette = state.palette;
    body.dataset.mode = state.mode;
    body.classList.toggle("still", !state.motion);
    const options = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" };
    gl = canvas.getContext("webgl", options) || canvas.getContext("experimental-webgl", options);
    if (gl) {
      try {
        setupGL();
      } catch (error) {
        // The shader didn't compile on this device. A canvas can't switch from
        // WebGL to plain drawing, so swap in a fresh one for the still fallback.
        console.warn("Art layer: WebGL setup failed, using the still fallback.", error);
        gl = null;
        const fresh = canvas.cloneNode(false);
        canvas.replaceWith(fresh);
        canvas = fresh;
      }
    }
    resize();
    setupControls();
    setupInput();
    revealStart = performance.now();
    if (gl && state.motion) start();
    else renderStill();
  } catch (error) {
    console.warn("Art layer turned off:", error);
    canvas.remove(); // the page works fine without it
  }
})();
