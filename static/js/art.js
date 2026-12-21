/*
  art.js: the moving ASCII art behind the page.

  How it works:
  1. The window is split into a grid of character cells, with an overscan margin
     and two depth layers (far + near) for motion parallax on scroll or drag.
  2. A scene is drawn once into those grids: edge-to-edge blueprint rings and
     axes (far), inner blueprint with real data labels (hiding 0 values), and
     3-level self-similar fractal circuit traces and spires (near).
  3. On arrival, the blueprint assembles out of noise over ~1.5s while a single
     looming pulse expands from behind the name. After arrival, the field stays
     calm with at most one sudden event every 6 to 10 seconds.
  4. Opening a book re-forms the field into the book's cover in glyphs, then
     dissolves back into the blueprint on close.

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
  const REVEAL_MS = 1500; // blueprint assembles out of noise within ~1.5s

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
    // The field's seed comes from Wesley's books and repos when [art] seed = "data" (see scripts/shelf.py).
    seed: parseInt(body.dataset.fieldSeed || body.dataset.seed, 10) || 7,
    motion: saved.get("motion") ? saved.get("motion") === "on" : !reducedMotion.matches,
  };
  if (!PALETTES[state.palette]) state.palette = "bone";
  if (!CHOICES.mode.includes(state.mode)) state.mode = "ascii";

  const numbers = {
    books: parseInt(body.dataset.books, 10) || 0,
    repos: parseInt(body.dataset.repos, 10) || 0,
    pagesYear: parseInt(body.dataset.pagesYear, 10) || 0,
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const clamp01 = (v) => clamp(v, 0, 1);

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

  // Draws the two-layer composition (far vast field + near blueprint/fractals) into
  // overscanned grids of size sceneCols x sceneRows.
  function buildScene(viewCols, viewRows, padX, padY, seed, aspect) {
    const rand = seededRandom(seed);
    const between = (a, b) => a + (b - a) * rand();
    const W = viewCols + padX * 2;
    const H = viewRows + padY * 2;
    // Per cell: brightness, character, texture-field strength, reveal time.
    const near = new Uint8Array(W * H * 4);
    const far = new Uint8Array(W * H * 4);
    for (let i = 3; i < near.length; i += 4) {
      near[i] = 255;
      far[i] = 255;
    }
    const traces = [];
    const tips = [];

    function plotTo(buf, x, y, value, ch, reveal) {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 4;
      let glyph = ch ? glyphCode(ch) : 0;
      const old = buf[i + 1] ? GLYPHS[buf[i + 1] - 1] : "";
      if (buf[i] && LINE_CHARS.has(old) && LINE_CHARS.has(ch) && old !== ch) glyph = glyphCode("┼");
      const v = Math.round(clamp01(value) * 255);
      if (v >= buf[i]) {
        buf[i] = v;
        buf[i + 1] = glyph;
      } else if (glyph === glyphCode("┼")) {
        buf[i + 1] = glyph;
      }
      buf[i + 3] = Math.min(buf[i + 3], Math.round(clamp01(reveal) * 250));
    }

    // The character that best matches a direction on screen (sx right, sy down).
    function slopeChar(sx, sy) {
      const angle = Math.abs(Math.atan2(sy, sx));
      if (angle < 0.39 || angle > 2.75) return "─";
      if (angle > 1.18 && angle < 1.96) return "│";
      return sx * sy > 0 ? "\\" : "/";
    }

    function lineTo(buf, x0, y0, x1, y1, value, r0, r1, ch, gap = 1) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      const glyph = ch || slopeChar(dx * aspect, dy);
      for (let s = 0; s <= steps; s += gap) {
        const t = s / steps;
        plotTo(buf, x0 + dx * t, y0 + dy * t, value, glyph, r0 + (r1 - r0) * t);
      }
    }

    function ringTo(buf, cx, cy, radius, value, r0, r1, start = 0, sweep = Math.PI * 2, gap = 1) {
      const rx = radius / aspect;
      const steps = Math.ceil((rx + radius) * Math.abs(sweep)) + 12;
      let lastKey = "";
      let count = 0;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const a = start + sweep * t;
        const x = Math.round(cx + Math.cos(a) * rx);
        const y = Math.round(cy + Math.sin(a) * radius);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const key = x + "," + y;
        if (key === lastKey) continue;
        lastKey = key;
        if (count++ % gap) continue;
        plotTo(buf, x, y, value, slopeChar(-Math.sin(a), Math.cos(a)), r0 + (r1 - r0) * t);
      }
    }

    function label(x, y, text, value, reveal) {
      [...text.toUpperCase()].forEach((ch, k) => {
        if (ch !== " " && ch in GLYPH_INDEX) plotTo(near, x + k, y, value, ch, reveal);
      });
    }

    const portrait = viewCols * aspect < viewRows;
    const cx = padX + viewCols * 0.5;
    const cy = padY + viewRows * (portrait ? 0.36 : 0.44);
    const R = Math.min(viewRows * 0.28, viewCols * aspect * 0.32);

    // 1. Far layer: vast rings and full-bleed axes running off every edge of the screen.
    const fgFar = 0.42;
    ringTo(far, cx, cy, R * 1.65, fgFar * 0.85, 0.02, 0.35, -Math.PI / 2, Math.PI * 2, 2);
    ringTo(far, cx, cy, R * 2.45, fgFar * 0.72, 0.05, 0.42, 0, Math.PI * 2, 2);
    ringTo(far, cx, cy, R * 3.35, fgFar * 0.58, 0.08, 0.5, 0, Math.PI * 2, 3);
    ringTo(far, cx, cy, R * 4.3, fgFar * 0.45, 0.12, 0.55, 0, Math.PI * 2, 4);

    // Full-bleed cardinal axes and outer meridian rails running off top, bottom, left, right.
    lineTo(far, cx, 0, cx, H - 1, fgFar * 0.75, 0.0, 0.3, "│", 2);
    lineTo(far, 0, cy, W - 1, cy, fgFar * 0.75, 0.0, 0.3, "─", 2);
    const outerSide = (R * 2.15) / aspect;
    lineTo(far, cx - outerSide, 0, cx - outerSide, H - 1, fgFar * 0.55, 0.05, 0.38, "│", 2);
    lineTo(far, cx + outerSide, 0, cx + outerSide, H - 1, fgFar * 0.55, 0.05, 0.38, "│", 2);
    lineTo(far, 0, cy - R * 1.65, W - 1, cy - R * 1.65, fgFar * 0.55, 0.05, 0.38, "─", 2);
    lineTo(far, 0, cy + R * 1.65, W - 1, cy + R * 1.65, fgFar * 0.55, 0.05, 0.38, "─", 2);
    // Long diagonal construction rays extending off all corners.
    const diagSpan = Math.max(W, H) * 1.1;
    lineTo(far, cx - diagSpan / aspect, cy - diagSpan, cx + diagSpan / aspect, cy + diagSpan, fgFar * 0.36, 0.1, 0.48, null, 3);
    lineTo(far, cx + diagSpan / aspect, cy - diagSpan, cx - diagSpan / aspect, cy + diagSpan, fgFar * 0.36, 0.1, 0.48, null, 3);

    // Soft distant texture halo in the far layer.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const hx = (x - cx) * aspect;
        const hy = y - cy;
        const d = Math.sqrt(hx * hx + hy * hy);
        const halo = Math.exp(-Math.pow((d - R * 1.9) / (R * 0.42), 2)) * 0.36;
        const haze = Math.pow(clamp01((y - (padY + viewRows * 0.72)) / (viewRows * 0.32)), 1.8) * 0.3;
        far[(y * W + x) * 4 + 2] = Math.round(clamp01(Math.max(halo, haze)) * 255);
      }
    }

    // 2. Near layer: inner blueprint geometry centered behind the name.
    const g = 0.62;
    ringTo(near, cx, cy, R, g, 0.06, 0.42);
    ringTo(near, cx, cy, R * 0.56, g * 0.9, 0.12, 0.48);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
      const px = cx + (Math.cos(a) * R * 0.5) / aspect;
      const py = cy + Math.sin(a) * R * 0.5;
      ringTo(near, px, py, R * 0.5, g * 0.65, 0.18 + k * 0.03, 0.44 + k * 0.03, 0, Math.PI * 2, 2);
    }
    const side = (R * 1.15) / aspect;
    const top = cy - R * 1.65;
    const bottom = cy + R * 1.65;
    // Inner pillars run off the top and bottom edges so the diagram reads as larger than the viewport.
    lineTo(near, cx - side, 0, cx - side, H - 1, g * 0.85, 0.02, 0.32, "│");
    lineTo(near, cx + side, 0, cx + side, H - 1, g * 0.85, 0.02, 0.32, "│");
    [top, cy, bottom].forEach((y, k) => {
      lineTo(near, 0, y, W - 1, y, g * 0.72, 0.06 * k, 0.36 + 0.06 * k, "─", k === 1 ? 2 : 1);
      for (let x = Math.ceil(cx - side); x <= cx + side; x += 4) plotTo(near, x, y + 1, g * 0.55, "·", 0.35);
    });
    // Hide blueprint numbers when their value is 0.
    if (numbers.books > 0) label(cx - side + 2, top + 1, "FIG. " + numbers.books, 0.68, 0.48);
    label(cx + 2, top - 2, "AXIS", 0.56, 0.42);
    if (numbers.repos > 0) label(cx + side + 2, top, "LV." + numbers.repos, 0.58, 0.52);
    if (numbers.pagesYear > 0) label(cx + side + 2, cy, "PG." + numbers.pagesYear, 0.58, 0.52);
    if (cx - side - 9 >= padX) label(cx - side - 9, cy - 2, "PLANE", 0.5, 0.55);

    // 3. Self-similar 3-level fractal circuit (depth 0 -> 1 -> 2), rooted off the top/right edges.
    const c = 0.9;
    function branchCircuit(x, y, dirX, dirY, len, depth, r0, r1) {
      if (len < 2 || depth > 2) return;
      const run1 = Math.max(2, Math.round(len * 0.48));
      const jog = Math.max(1, Math.round(len * 0.22));
      const run2 = Math.max(2, Math.round(len * 0.42));
      const total = run1 + jog + run2;
      const val = c * (1 - depth * 0.14);
      const path = [];
      let px = x;
      let py = y;
      let n = 0;
      let tap1 = null;
      let tap2 = null;

      const step = (sx, sy, ch) => {
        px += sx;
        py += sy;
        n += 1;
        plotTo(near, px, py, val, ch, r0 + ((r1 - r0) * n) / total);
        path.push([Math.round(px), Math.round(py)]);
      };

      const tap1At = Math.max(1, Math.round(run1 * 0.55));
      for (let k = 0; k < run1; k++) {
        step(dirX, 0, "─");
        if (k + 1 === tap1At) tap1 = [px, py];
      }
      for (let k = 0; k < jog; k++) {
        step(dirX, dirY, dirX * dirY > 0 ? "\\" : "/");
      }
      tap2 = [px, py];
      for (let k = 0; k < run2; k++) {
        step(0, dirY, "│");
      }
      plotTo(near, px, py, Math.min(1, val + 0.1), "o", r1);
      if (path.length > 3) traces.push(path);

      // Two self-similar child branches per level (3 levels total: depth 0, 1, 2).
      if (depth < 2) {
        const childLen = len * 0.58;
        const rMid = r0 + (r1 - r0) * 0.45;
        if (tap1) branchCircuit(tap1[0], tap1[1], dirX, -dirY, childLen, depth + 1, rMid, Math.min(0.95, r1 + 0.08));
        if (tap2) branchCircuit(tap2[0], tap2[1], -dirX, dirY, childLen * 0.9, depth + 1, rMid + 0.05, Math.min(0.98, r1 + 0.12));
      }
    }

    const spineX = Math.round(padX + viewCols * (portrait ? 0.87 : 0.84));
    const spineEnd = Math.round(padY + viewRows * (portrait ? 0.42 : 0.66));
    const barY = Math.round(padY + viewRows * 0.14);
    // Main bus runs off the top edge, crossbar runs off the right edge.
    lineTo(near, spineX, 0, spineX, spineEnd, c, 0.14, 0.44, "│");
    lineTo(near, spineX - 10, barY, W - 1, barY, c * 0.92, 0.18, 0.42, "─");

    const mainBranches = portrait ? 3 : 4;
    for (let k = 0; k < mainBranches; k++) {
      const frac = (k + 0.6) / (mainBranches + 0.4);
      const by = Math.round(barY + frac * (spineEnd - barY - 2));
      const dirX = k % 2 === 0 ? -1 : 1;
      const dirY = k % 2 === 0 ? 1 : -1;
      const len = portrait ? between(8, 12) : between(11, 17);
      branchCircuit(spineX, by, dirX, dirY, len, 0, 0.28 + k * 0.05, 0.72 + k * 0.04);
    }

    if (!portrait) {
      const leftX = Math.round(padX + viewCols * 0.11);
      const leftEnd = Math.round(padY + viewRows * 0.36);
      lineTo(near, leftX, 0, leftX, leftEnd, c * 0.82, 0.18, 0.48, "│");
      lineTo(near, 0, barY + 4, leftX + 6, barY + 4, c * 0.75, 0.2, 0.44, "─");
      for (let k = 0; k < 2; k++) {
        const by = Math.round(padY + viewRows * (0.12 + k * 0.14));
        branchCircuit(leftX, by, k === 0 ? 1 : -1, 1, between(9, 13), 0, 0.32 + k * 0.06, 0.74);
      }
    }

    // 4. Self-similar 3-level fractal spires growing up from the bottom-left edge.
    const ground = padY + viewRows - 1;
    const zoneStart = padX + viewCols * 0.05;
    const zoneEnd = padX + viewCols * (portrait ? 0.42 : 0.28);
    lineTo(near, 0, ground, zoneEnd + 4, ground, 0.48, 0.28, 0.44, "_", 1);

    function branchSpire(x, y, angle, len, depth, r0, r1) {
      if (len < 2.2 || depth > 2) return;
      const dx = (Math.cos(angle) * len) / aspect;
      const dy = Math.sin(angle) * len;
      const x1 = x + dx;
      const y1 = y + dy;
      const steps = Math.max(2, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      const val = 0.94 * (1 - depth * 0.15);
      const ch = depth === 0 && Math.abs(angle + Math.PI / 2) < 0.18 ? "│" : slopeChar(dx * aspect, dy);
      const path = [];

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = Math.round(x + dx * t);
        const py = Math.round(y + dy * t);
        plotTo(near, px, py, val, ch, r0 + (r1 - r0) * t);
        if (depth <= 1) path.push([px, py]);
      }
      if (path.length > 3) traces.push(path);

      if (depth === 0) {
        const tx = Math.round(x1);
        const ty = Math.round(y1);
        plotTo(near, tx - 1, ty + 1, val, "─", 0.9);
        plotTo(near, tx + 1, ty + 1, val, "─", 0.9);
        plotTo(near, tx, ty + 1, val, "┼", 0.9);
        plotTo(near, tx, ty - 1, val, "·", 0.94);
        tips.push([tx, Math.max(0, ty - 1)]);
      }

      // Self-similar recursive branching over 3 levels (depth 0 -> 1 -> 2).
      if (depth < 2) {
        const spread = 0.52 + between(-0.05, 0.05);
        const scale = 0.56;
        for (const frac of [0.46, 0.78]) {
          const bx = x + dx * frac;
          const by = y + dy * frac;
          const childLen = len * scale * (frac > 0.6 ? 0.85 : 1.0);
          const childR0 = r0 + (r1 - r0) * frac;
          const childR1 = Math.min(0.96, childR0 + 0.22);
          branchSpire(bx, by, angle - spread, childLen, depth + 1, childR0, childR1);
          branchSpire(bx, by, angle + spread, childLen, depth + 1, childR0, childR1);
        }
      }
    }

    const spireCount = portrait ? 3 : 5;
    for (let k = 0; k < spireCount; k++) {
      const frac = spireCount === 1 ? 0.5 : k / (spireCount - 1);
      const sx = Math.round(zoneStart + frac * (zoneEnd - zoneStart) + between(-1.5, 1.5));
      const height = Math.max(9, Math.round(viewRows * between(0.2, portrait ? 0.36 : 0.46)));
      const lean = between(-0.07, 0.07);
      // Root stem extends below viewport into overscan so spires run off the bottom edge.
      lineTo(near, sx, H - 1, sx, ground, 0.78, 0.25, 0.35, "│");
      branchSpire(sx, ground, -Math.PI / 2 + lean, height, 0, 0.32 + k * 0.04, 0.86);
    }

    return { near, far, traces, tips, width: W, height: H };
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
uniform sampler2D uScene;   // near layer: r brightness, g glyph+1, b texture, a reveal time
uniform sampler2D uFar;     // far layer: vast outer rings and axes (slower parallax)
uniform sampler2D uLive;    // near-layer live current and sparks
uniform sampler2D uAtlas;   // every character, side by side
uniform vec2 uGrid;         // viewport columns, rows
uniform vec2 uSceneGrid;    // overscanned scene columns, rows
uniform vec2 uPad;          // overscan padding in cells
uniform vec2 uParallax;     // near-layer parallax offset in cells
uniform float uGlyphs;      // how many characters are in the atlas
uniform float uRamp;        // how many of them form the brightness ramp
uniform float uTime;
uniform float uReveal;      // 0 to 1: blueprint assembling out of noise
uniform float uDots;        // 1 = draw dots instead of characters
uniform float uAspect;      // cell width / cell height
uniform vec3 uFg;
uniform vec3 uBg;
uniform vec3 uAccent;
uniform vec3 uPointer;      // x, y in viewport cells, z = strength
uniform vec4 uGlitch;       // band top, band height, sideways shift, strength
uniform vec4 uLoom;         // cx, cy in viewport cells, radius, strength
uniform float uFarDim;      // 1 normally, lower when book cover is open

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Smooth random hills: nearby cells get similar values, which makes the halo drift gently.
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

vec4 cellAt(sampler2D tex, vec2 cell) {
  vec2 clamped = clamp(cell, vec2(0.0), uSceneGrid - 1.0);
  return texture2D(tex, (clamped + 0.5) / uSceneGrid);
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

  // Two-layer parallax: far layer drifts at 0.35x, near layer at 1.0x.
  vec2 nearCell = floor(pos + uPad + uParallax);
  vec2 farCell = floor(pos + uPad + uParallax * 0.35);

  vec4 near = cellAt(uScene, nearCell);
  vec4 far = cellAt(uFar, farCell);
  vec4 live = cellAt(uLive, nearCell);

  float useNear = step(far.r * uFarDim, near.r);
  float rawLevel = max(near.r, far.r * uFarDim);
  float rawGlyph = useNear > 0.5 ? near.g : far.g;
  float rawReveal = useNear > 0.5 ? near.a : far.a;
  float rawTex = max(near.b, far.b * uFarDim);

  // Aesthetic aha: during arrival (~1.5s), scattered noise locks cell-by-cell into the blueprint.
  float threshold = rawReveal * 0.72 + hash(cell * 1.37) * 0.28;
  float settled = uReveal >= 0.999 ? 1.0 : smoothstep(threshold - 0.14, threshold + 0.08, uReveal);
  float level = rawLevel * settled;

  float noiseGate = (1.0 - settled) * (1.0 - uReveal);
  float arrivalNoise = 0.0;
  if (noiseGate > 0.01) {
    float nTick = floor(uTime * 11.0);
    float nHash = hash(cell * 2.13 + nTick);
    arrivalNoise = step(0.58, nHash) * noiseGate * 0.62;
    level = max(level, arrivalNoise);
  }

  // VHS smear: inside a brief glitch band, brightness drags to the right.
  float smear = max(cellAt(uScene, nearCell - vec2(1.0, 0.0)).r * 0.7,
                max(cellAt(uScene, nearCell - vec2(2.0, 0.0)).r * 0.45,
                    cellAt(uScene, nearCell - vec2(3.0, 0.0)).r * 0.25));
  level = max(level, smear * band);

  // Gentle breathing and slow texture drift (no constant random flicker).
  level *= 0.94 + 0.06 * sin(uTime * 0.45 + cell.y * 0.04);
  float drift = noise(farCell * vec2(0.11, 0.19) + vec2(uTime * 0.18, -uTime * 0.12));
  level = max(level, rawTex * uReveal * (0.2 + 0.8 * drift) * 0.55);
  level = max(level, live.r);

  // Arrival looming pulse: one expanding wave from behind the name.
  float loomWave = 0.0;
  if (uLoom.w > 0.001) {
    vec2 ld = (cell + 0.5 - uLoom.xy) * vec2(uAspect, 1.0);
    float lDist = length(ld);
    loomWave = exp(-pow((lDist - uLoom.z) / 3.0, 2.0)) * uLoom.w;
    level = max(level, loomWave * (0.35 + rawLevel * 0.65));
  }

  // Subtle pointer response.
  vec2 delta = (cell + 0.5 - uPointer.xy) * vec2(uAspect, 1.0);
  float dist = length(delta);
  float lens = uPointer.z * (1.0 - smoothstep(3.5, 6.5, dist));
  float halo = uPointer.z * (1.0 - smoothstep(0.0, 0.7, abs(dist - 7.0)));

  float index;
  if (live.g > 0.0) {
    index = floor(live.g * 255.0 + 0.5) - 1.0;
  } else if (rawGlyph > 0.0 && settled > 0.5) {
    index = floor(rawGlyph * 255.0 + 0.5) - 1.0;
  } else if (arrivalNoise > 0.05 && settled <= 0.5) {
    index = 1.0 + floor(hash(cell * 4.3 + floor(uTime * 11.0)) * (uRamp - 1.0));
  } else {
    index = floor(clamp(level, 0.0, 1.0) * (uRamp - 1.0) + 0.5);
  }
  if (lens > 0.01) {
    float tick = floor(uTime * 12.0);
    if (hash(cell + tick) < lens) index = 1.0 + floor(hash(cell * 3.7 + tick) * (uRamp - 1.0));
    level = max(level, lens * (0.3 + 0.6 * hash(cell + floor(uTime * 4.0))));
  }
  if (halo > 0.25 && level < 0.3) {
    index = 1.0;
    level = max(level, halo * 0.45);
  }

  float ca = uGlitch.w * 0.26; // color fringing, only during a brief glitch tear
  float strength = clamp(level * 1.15, 0.0, 1.0);
  vec3 ink;
  if (uDots > 0.5) {
    ink = vec3(dotAt(local + vec2(ca, 0.0), strength), dotAt(local, strength), dotAt(local - vec2(ca, 0.0), strength));
    ink *= step(0.02, strength) * (0.5 + 0.5 * strength);
  } else {
    ink = vec3(glyphAt(index, local + vec2(ca, 0.0)), glyphAt(index, local), glyphAt(index, local - vec2(ca, 0.0))) * strength;
  }
  vec3 color = mix(uBg, uFg, ink);
  float accentMix = clamp(max(live.r * 1.2, loomWave * 0.8), 0.0, 1.0) * 0.85;
  color = mix(color, uAccent, ink.g * accentMix);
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
  let padX = 0;
  let padY = 0;
  let sceneCols = 0;
  let sceneRows = 0;
  let cellW = 9;
  let cellH = 15;
  let aspect = 0.6;
  let sizeKey = "";
  let scene = null;
  let baseNear = null; // the near blueprint cells, kept so a book cover can dissolve back into them
  let live = null;
  let rafId = 0;
  let lastFrame = 0;
  let revealStart = 0;
  let nextEventAt = 0;
  const timeZero = performance.now();
  const pulses = [];
  const sparks = [];
  const pointer = { x: -100, y: -100, last: -1e9 };
  const parallax = { x: 0, y: 0, dragX: 0, dragY: 0 };
  const glitch = { y: 0, h: 0, shift: 0, amount: 0, until: 0 };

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
      "uScene", "uFar", "uLive", "uAtlas", "uGrid", "uSceneGrid", "uPad", "uParallax",
      "uGlyphs", "uRamp", "uTime", "uReveal", "uDots", "uAspect",
      "uFg", "uBg", "uAccent", "uPointer", "uGlitch", "uLoom", "uFarDim",
    ].forEach((name) => {
      uniforms[name] = gl.getUniformLocation(program, name);
    });

    textures.scene = makeTexture(gl.NEAREST);
    textures.far = makeTexture(gl.NEAREST);
    textures.live = makeTexture(gl.NEAREST);
    textures.atlas = makeTexture(gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, textures.atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeAtlas());

    gl.uniform1i(uniforms.uScene, 0);
    gl.uniform1i(uniforms.uFar, 1);
    gl.uniform1i(uniforms.uLive, 2);
    gl.uniform1i(uniforms.uAtlas, 3);
    gl.uniform1f(uniforms.uGlyphs, GLYPHS.length);
    gl.uniform1f(uniforms.uRamp, RAMP.length);
  }

  function uploadScene() {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, textures.scene);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sceneCols, sceneRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene.near);
    gl.bindTexture(gl.TEXTURE_2D, textures.far);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sceneCols, sceneRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene.far);
    gl.bindTexture(gl.TEXTURE_2D, textures.live);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sceneCols, sceneRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, live);
  }

  // Works out the grid for the current window size and redraws the scene.
  function resize() {
    const w = window.innerWidth || canvas.clientWidth;
    const h = window.innerHeight || canvas.clientHeight;
    const key = w + "x" + h;
    if (key === sizeKey) return false;
    sizeKey = key;
    const small = w < 640;
    cellW = small ? 7 : 9;
    cellH = small ? 12 : 15;
    aspect = cellW / cellH;
    const maxPixels = 1600000;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w * h * dpr * dpr > maxPixels) dpr = Math.sqrt(maxPixels / Math.max(1, w * h));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    cols = Math.ceil(w / cellW);
    rows = Math.ceil(h / cellH);
    padX = Math.max(8, Math.round(cols * 0.14));
    padY = Math.max(8, Math.round(rows * 0.14));
    sceneCols = cols + padX * 2;
    sceneRows = rows + padY * 2;
    scene = buildScene(cols, rows, padX, padY, state.seed, aspect);
    baseNear = scene.near.slice();
    if (morph.source && morph.rect) morph.target = coverCells(morph.source, morph.rect);
    morph.dirty = true;
    live = new Uint8Array(sceneCols * sceneRows * 4);
    pulses.length = 0;
    sparks.length = 0;
    uploadScene();
    return true;
  }

  // ------------------------------------------------------------ live effects

  function setLive(x, y, value, glyph) {
    if (x < 0 || y < 0 || x >= sceneCols || y >= sceneRows) return;
    const i = (y * sceneCols + x) * 4;
    const v = Math.round(clamp01(value) * 255);
    if (v > live[i]) live[i] = v;
    if (glyph) live[i + 1] = glyph;
  }

  function spawnPulse() {
    if (!scene.traces.length) return;
    const path = scene.traces[Math.floor(Math.random() * scene.traces.length)];
    pulses.push({ path, at: 0, speed: 12 + Math.random() * 10, tail: 5 + Math.floor(Math.random() * 4) });
  }

  function triggerGlitch(now, y, height, shift) {
    glitch.y = y;
    glitch.h = height;
    glitch.shift = shift;
    glitch.amount = 1;
    glitch.until = now + 110 + Math.random() * 120;
  }

  // At most one sudden event every 6 to 10 seconds after arrival (no constant flicker).
  function scheduleNextEvent(now) {
    nextEventAt = now + 6000 + Math.random() * 4000;
  }

  function updateLive(dt, now, settled) {
    live.fill(0);
    if (settled && now >= nextEventAt) {
      const roll = Math.random();
      if (roll < 0.5 && scene.traces.length) {
        spawnPulse();
      } else if (roll < 0.8 && scene.tips.length) {
        const [x, y] = scene.tips[Math.floor(Math.random() * scene.tips.length)];
        sparks.push({ x, y, life: 0.35 });
      } else {
        triggerGlitch(now, Math.random() * rows, 1 + Math.random() * 3, (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 7));
      }
      scheduleNextEvent(now);
    }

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
  }

  // ------------------------------------------------------------ cover morphing and field API

  // morph.p runs from 0 (blueprint) to 1 (open book cover). Each cell flips at its own
  // moment, row bands first, so the cover tears in like a VHS tracking line.
  const morph = {
    p: 0,
    goal: 0,
    from: 0,
    start: 0,
    duration: 900,
    source: null,
    rect: null,
    target: null,
    order: null,
    dim: 1,
    dirty: false,
  };

  // Samples a local cover (<img> or <canvas>) into the near glyph grid inside rect (CSS pixels).
  function coverCells(source, rect) {
    const target = new Uint8Array(sceneCols * sceneRows * 4);
    for (let i = 0; i < target.length; i += 4) {
      target[i] = Math.round(baseNear[i] * 0.22); // the blueprint stays, faintly, around the cover
      target[i + 1] = baseNear[i + 1];
      target[i + 2] = Math.round(baseNear[i + 2] * 0.3);
      target[i + 3] = 0;
    }
    const x0 = padX + Math.round(rect.x / cellW);
    const y0 = padY + Math.round(rect.y / cellH);
    const w = Math.max(1, Math.round(rect.w / cellW));
    const h = Math.max(1, Math.round(rect.h / cellH));
    const sample = document.createElement("canvas");
    sample.width = w;
    sample.height = h;
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // Stretch each cover's own darkest to lightest so pale covers still show their type and art.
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
    let mean = 0;
    for (let k = 0; k < w * h; k++) mean += (lights[k] - darkest) / range;
    const invert = mean / (w * h) > 0.55;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx = x0 + x;
        const gy = y0 + y;
        if (gx < 0 || gy < 0 || gx >= sceneCols || gy >= sceneRows) continue;
        const stretched = (lights[y * w + x] - darkest) / range;
        const light = invert ? 1 - stretched : stretched;
        const i = (gy * sceneCols + gx) * 4;
        target[i] = Math.round((0.06 + 0.9 * Math.pow(light, 1.4)) * 255);
        target[i + 1] = 0; // let brightness pick the character from the ramp
        target[i + 2] = 0;
      }
    }
    return target;
  }

  function makeOrder() {
    const order = new Float32Array(sceneCols * sceneRows);
    const random = seededRandom(state.seed + 99);
    const bands = [];
    for (let y = 0; y < sceneRows; y += 1 + Math.floor(random() * 4)) bands.push([y, random()]);
    let band = 0;
    for (let y = 0; y < sceneRows; y++) {
      while (band + 1 < bands.length && bands[band + 1][0] <= y) band++;
      for (let x = 0; x < sceneCols; x++) order[y * sceneCols + x] = 0.7 * bands[band][1] + 0.3 * random();
    }
    return order;
  }

  function writeMorph() {
    const cells = scene.near;
    const p = morph.p;
    for (let c = 0; c < sceneCols * sceneRows; c++) {
      const i = c * 4;
      const t = morph.order ? morph.order[c] : 0;
      const useCover = morph.target && p > t;
      const from = useCover ? morph.target : baseNear;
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
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sceneCols, sceneRows, gl.RGBA, gl.UNSIGNED_BYTE, cells);
    }
  }

  function stepMorph(now) {
    if (morph.p === morph.goal && !morph.dirty) return;
    morph.dirty = false;
    if (!state.motion || !rafId) {
      morph.p = morph.goal; // reduced motion or still mode: swap at once, no glitch
    } else {
      const k = clamp01((now - morph.start) / morph.duration);
      morph.p = morph.from + (morph.goal - morph.from) * k;
      if (Math.random() < 0.3) {
        triggerGlitch(now, Math.random() * rows, 1 + Math.random() * 4, (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 12));
      }
    }
    writeMorph();
    if (morph.p === 0 && morph.goal === 0) morph.source = morph.target = morph.rect = null;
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

  window.hubField = {
    // Re-forms the field into a loaded cover (<img> or <canvas>) inside rect (CSS pixels).
    showCover(source, rect) {
      if (!scene || !baseNear) return;
      morph.source = source;
      morph.rect = rect;
      morph.target = coverCells(source, rect);
      morph.order = makeOrder();
      goTo(1);
    },
    // Dissolves the cover back into the blueprint.
    clear() {
      if (morph.source || morph.p > 0) goTo(0);
    },
    // Grid geometry for tracker.js (visitor finger and camera tracking).
    sample() {
      if (!scene) return null;
      return { cols, rows, cellW, cellH };
    },
    // 1 is the full blueprint; lower values quiet it behind an open window.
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

  function loomOrigin() {
    const nameEl = document.querySelector(".name");
    if (nameEl) {
      const r = nameEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return [(r.left + r.width * 0.5) / cellW, (r.top + r.height * 0.5) / cellH];
      }
    }
    return [cols * 0.5, rows * (cols * aspect < rows ? 0.24 : 0.28)];
  }

  function updateParallax() {
    if (!state.motion || morph.goal > 0 || morph.p > 0.01) {
      parallax.x += (0 - parallax.x) * 0.18;
      parallax.y += (0 - parallax.y) * 0.18;
      return;
    }
    const scrollY = clamp((window.scrollY / Math.max(1, cellH)) * 0.34, -padY * 0.72, padY * 0.72);
    const targetX = clamp(parallax.dragX, -padX * 0.72, padX * 0.72);
    const targetY = clamp(scrollY + parallax.dragY, -padY * 0.72, padY * 0.72);
    parallax.x += (targetX - parallax.x) * 0.14;
    parallax.y += (targetY - parallax.y) * 0.14;
  }

  function render(now) {
    const moving = state.motion;
    const colors = PALETTES[state.palette];
    const elapsed = now - revealStart;
    const reveal = moving ? 1 - Math.pow(1 - clamp01(elapsed / REVEAL_MS), 3) : 1;
    const strength = moving ? clamp01(1 - (now - pointer.last - 700) / 800) : 0;

    // One looming pulse expands outward from behind the name on arrival.
    let loomX = cols * 0.5;
    let loomY = rows * 0.26;
    let loomR = 0;
    let loomStrength = 0;
    if (moving && elapsed >= 0 && elapsed < REVEAL_MS) {
      [loomX, loomY] = loomOrigin();
      const p = clamp01(elapsed / REVEAL_MS);
      const maxR = Math.hypot(cols * aspect, rows) * 0.85;
      loomR = p * maxR;
      loomStrength = Math.sin(p * Math.PI) * (1 - p * 0.3);
    }

    const farDim = morph.p > 0 ? Math.max(0.18, 1 - morph.p * 0.82) * morph.dim : morph.dim;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures.scene);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures.far);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, textures.live);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sceneCols, sceneRows, gl.RGBA, gl.UNSIGNED_BYTE, live);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, textures.atlas);

    gl.uniform2f(uniforms.uGrid, cols, rows);
    gl.uniform2f(uniforms.uSceneGrid, sceneCols, sceneRows);
    gl.uniform2f(uniforms.uPad, padX, padY);
    gl.uniform2f(uniforms.uParallax, moving ? parallax.x : 0, moving ? parallax.y : 0);
    gl.uniform1f(uniforms.uTime, moving ? (now - timeZero) / 1000 : 0);
    gl.uniform1f(uniforms.uReveal, reveal);
    gl.uniform1f(uniforms.uDots, state.mode === "dots" ? 1 : 0);
    gl.uniform1f(uniforms.uAspect, aspect);
    gl.uniform3f(uniforms.uFg, colors.fg[0] / 255, colors.fg[1] / 255, colors.fg[2] / 255);
    gl.uniform3f(uniforms.uBg, colors.bg[0] / 255, colors.bg[1] / 255, colors.bg[2] / 255);
    gl.uniform3f(uniforms.uAccent, colors.accent[0] / 255, colors.accent[1] / 255, colors.accent[2] / 255);
    gl.uniform3f(uniforms.uPointer, pointer.x, pointer.y, strength);
    gl.uniform4f(uniforms.uGlitch, glitch.y, glitch.h, glitch.shift, moving ? glitch.amount : 0);
    gl.uniform4f(uniforms.uLoom, loomX, loomY, loomR, loomStrength);
    gl.uniform1f(uniforms.uFarDim, farDim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Without WebGL: draw one still frame with plain canvas text.
  function renderFallback() {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const colors = PALETTES[state.palette];
    const w = window.innerWidth || canvas.clientWidth;
    const h = window.innerHeight || canvas.clientHeight;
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
        const i = ((y + padY) * sceneCols + (x + padX)) * 4;
        const vn = scene.near[i] / 255;
        const vf = scene.far[i] / 255;
        const v = Math.max(vn, vf);
        if (v < 0.05) continue;
        const code = vn >= vf ? scene.near[i + 1] : scene.far[i + 1];
        ctx.globalAlpha = Math.min(1, v * 1.15);
        ctx.fillText(code ? GLYPHS[code - 1] : RAMP[Math.round(v * (RAMP.length - 1))], x * cw, y * ch);
      }
    }
    ctx.globalAlpha = 1;
  }

  function renderStill() {
    if (!scene) return;
    stepMorph(performance.now());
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
    updateParallax();
    updateLive(dt, now, now - revealStart >= REVEAL_MS);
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
      revealStart = Math.min(revealStart, performance.now() - REVEAL_MS - 100); // don't replay arrival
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
      const w = Math.max(1, window.innerWidth || canvas.clientWidth);
      const h = Math.max(1, window.innerHeight || canvas.clientHeight);
      pointer.x = (event.clientX / w) * cols;
      pointer.y = (event.clientY / h) * rows;
      pointer.last = performance.now();
      // Pointer position / drag drives subtle horizontal & vertical depth parallax.
      const nx = (event.clientX / w - 0.5) * 2;
      const ny = (event.clientY / h - 0.5) * 2;
      parallax.dragX = nx * padX * 0.55;
      parallax.dragY = ny * padY * 0.35;
    };
    window.addEventListener("pointermove", track, { passive: true });
    window.addEventListener("pointerdown", track, { passive: true });

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (resize() && !rafId) renderStill();
      }, 150);
    });
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", () => {
      if (!document.hidden) start();
    });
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
    scheduleNextEvent(revealStart + REVEAL_MS);
    if (gl && state.motion) start();
    else renderStill();
  } catch (error) {
    console.warn("Art layer turned off:", error);
    canvas.remove(); // the page works fine without it
  }
})();
