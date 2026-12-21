/*
  tracker.js: blob tracking over the ASCII field, in the TouchDesigner spirit.
  Tracking boxes with IDs, trails and coordinate readouts follow whatever
  moves: by default the page itself (the field's pulses, sparks, glitches and
  plot-in) and visitors' fingers. The camera is used only after a visitor taps
  the camera toggle; frames stay on the device, in memory, and are never
  recorded, saved or uploaded. The camera stops when the page is hidden or a
  view opens over the toggle.

  The pipeline (frame differencing, dilation, flood fill, nearest-centroid
  matching and corner-tick boxes) is ported from Abhishekjawahar/Blobtracker:
    Copyright (c) 2026 Abhishek Jawahar. MIT License.
    Full text: THIRD_PARTY_NOTICES.md
  Changed here: it runs on the field's glyph grid (a few thousand cells, not
  video pixels), the flood fill uses a moving index instead of queue.shift(),
  and the overlays follow the site's active ink palette.
*/
(() => {
  "use strict";

  const canvas = document.getElementById("tracks");
  if (!canvas || !window.hubField) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const body = document.body;
  const lens = document.querySelector(".lens canvas");
  const lensCtx = lens ? lens.getContext("2d") : null;
  const camButton = document.querySelector(".cam");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const TRAIL_LENGTH = 36; // positions kept per tracked blob
  const MATCH_DISTANCE = 5; // in cells: further than this is a new blob
  const MOTION_THRESHOLD = 0.12; // how much a cell must change to count as motion
  const MAX_BOXES = 9;

  let ink = { box: "#e9e4d4", trail: "rgba(233, 228, 212, 0.35)", text: "#e9e4d4", overlap: "#ffffff" };
  let previous = null;
  let trails = {};
  let nextId = 1;
  let rafId = 0;
  let lastStep = 0;
  const fingers = []; // recent finger (or mouse) positions in CSS pixels
  const camera = { stream: null, video: null, grab: null, starting: false, cancelled: false };

  function readInk() {
    const style = getComputedStyle(body);
    const fg = style.getPropertyValue("--fg").trim() || "#e9e4d4";
    const rule = style.getPropertyValue("--rule").trim() || "rgba(233, 228, 212, 0.35)";
    const accent = style.getPropertyValue("--accent").trim() || "#ffffff";
    ink = { box: fg, trail: rule, text: fg, overlap: accent };
  }

  const moving = () => !body.classList.contains("still") && !reducedMotion.matches;

  // ------------------------------------------------------------ what to watch

  // The page's own motion: the field's live layer, its plot-in, and glitch tears.
  function pageLevels(sample, now) {
    const { cols, rows, cells, live, reveal, glitch } = sample;
    const levels = new Float32Array(cols * rows);
    for (let c = 0; c < cols * rows; c++) {
      const i = c * 4;
      const shown = cells[i + 3] / 255 <= reveal ? 1 : 0;
      levels[c] = Math.max(live[i] / 255, (cells[i] / 255) * shown * 0.5);
    }
    if (glitch && glitch.amount > 0) {
      const shift = Math.round(glitch.shift);
      for (let y = Math.max(0, Math.floor(glitch.y)); y < Math.min(rows, glitch.y + glitch.h); y++) {
        for (let x = 0; x < cols; x++) {
          const from = Math.min(cols - 1, Math.max(0, x - shift));
          levels[y * cols + x] = cells[(y * cols + from) * 4] / 255;
        }
      }
    }
    addFingers(levels, sample, now);
    return levels;
  }

  function addFingers(levels, sample, now) {
    const { cols, rows, cellW, cellH } = sample;
    while (fingers.length && now - fingers[0].t > 400) fingers.shift();
    for (const finger of fingers) {
      const fade = 1 - (now - finger.t) / 400;
      const fx = Math.floor(finger.x / cellW);
      const fy = Math.floor(finger.y / cellH);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const x = fx + dx;
          const y = fy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          levels[y * cols + x] = Math.max(levels[y * cols + x], fade);
        }
      }
    }
  }

  // The camera's motion, scaled to the same grid and mirrored like a selfie.
  function cameraLevels(sample) {
    const { cols, rows } = sample;
    const video = camera.video;
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    camera.grab.width = cols;
    camera.grab.height = rows;
    const grabCtx = camera.grab.getContext("2d", { willReadFrequently: true });
    const scale = Math.max(cols / video.videoWidth, rows / video.videoHeight);
    const w = video.videoWidth * scale;
    const h = video.videoHeight * scale;
    grabCtx.setTransform(-1, 0, 0, 1, cols, 0);
    grabCtx.drawImage(video, (cols - w) / 2, (rows - h) / 2, w, h);
    const pixels = grabCtx.getImageData(0, 0, cols, rows).data;
    const levels = new Float32Array(cols * rows);
    for (let c = 0; c < cols * rows; c++) {
      const p = c * 4;
      levels[c] = (0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]) / 255;
    }
    return levels;
  }

  // ------------------------------------------------------------ the Blobtracker pipeline

  // 1. Frame differencing: a cell is "moving" if it changed enough since the last frame.
  function motionMask(current, before, threshold) {
    const mask = new Uint8Array(current.length);
    for (let i = 0; i < current.length; i++) mask[i] = Math.abs(current[i] - before[i]) > threshold ? 1 : 0;
    return mask;
  }

  // 2. Dilation: grow each moving cell a little so nearby bits join into one blob.
  function dilate(mask, w, h, radius) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1;
          }
        }
      }
    }
    return out;
  }

  // 3. Flood fill: every connected patch of moving cells becomes one blob with a box.
  function findBlobs(mask, w, h, minArea) {
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    const blobs = [];
    for (let start = 0; start < w * h; start++) {
      if (!mask[start] || visited[start]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let minX = w, maxX = 0, minY = h, maxY = 0, area = 0;
      while (head < tail) {
        const index = queue[head++];
        const x = index % w;
        const y = (index - x) / w;
        area++;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        const neighbors = [x > 0 ? index - 1 : -1, x < w - 1 ? index + 1 : -1, index - w, index + w];
        for (const n of neighbors) {
          if (n < 0 || n >= w * h || visited[n] || !mask[n]) continue;
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (area < minArea) continue;
      blobs.push({
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
        cx: (minX + maxX + 1) / 2,
        cy: (minY + maxY + 1) / 2,
        area,
      });
    }
    return blobs.sort((a, b) => b.area - a.area).slice(0, MAX_BOXES);
  }

  // 4. Nearest-centroid matching: a blob keeps its ID if it is close to where an ID was last seen.
  function matchBlobs(blobs) {
    const updated = {};
    const used = new Set();
    for (const blob of blobs) {
      let bestId = null;
      let bestDistance = MATCH_DISTANCE;
      for (const [id, trail] of Object.entries(trails)) {
        if (used.has(id)) continue;
        const last = trail[trail.length - 1];
        const distance = Math.hypot(blob.cx - last.x, blob.cy - last.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestId = id;
        }
      }
      if (bestId === null) bestId = String(nextId++);
      used.add(bestId);
      const trail = trails[bestId] || [];
      trail.push({ x: blob.cx, y: blob.cy });
      if (trail.length > TRAIL_LENGTH) trail.shift();
      updated[bestId] = trail;
      blob.id = bestId;
    }
    trails = updated;
  }

  // ------------------------------------------------------------ drawing

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function clearAll() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (lensCtx && lens) {
      const size = lens.clientWidth || 104;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (lens.width !== Math.round(size * dpr)) lens.width = lens.height = Math.round(size * dpr);
      lensCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lensCtx.clearRect(0, 0, size, size);
      drawLensFrame(size, "STILL");
    }
  }

  function drawLensFrame(size, label) {
    if (!lensCtx) return;
    const r = size / 2;
    lensCtx.strokeStyle = ink.trail;
    lensCtx.lineWidth = 1;
    lensCtx.beginPath();
    lensCtx.moveTo(r, 6);
    lensCtx.lineTo(r, size - 6);
    lensCtx.moveTo(6, r);
    lensCtx.lineTo(size - 6, r);
    lensCtx.stroke();
    for (let a = 0; a < 24; a++) {
      const angle = (a / 24) * Math.PI * 2;
      const inner = a % 6 === 0 ? r - 9 : r - 5;
      lensCtx.beginPath();
      lensCtx.moveTo(r + Math.cos(angle) * inner, r + Math.sin(angle) * inner);
      lensCtx.lineTo(r + Math.cos(angle) * (r - 2), r + Math.sin(angle) * (r - 2));
      lensCtx.stroke();
    }
    lensCtx.font = '8px ui-monospace, Menlo, "DejaVu Sans Mono", monospace';
    lensCtx.textAlign = "center";
    lensCtx.fillStyle = ink.text;
    lensCtx.fillText(label, r, size - 22);
  }

  // The round lens at the top of the column: a small radar of everything being tracked.
  function drawLens(blobs, sample) {
    if (!lensCtx || !lens) return;
    const size = lens.clientWidth;
    if (!size) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (lens.width !== Math.round(size * dpr)) lens.width = lens.height = Math.round(size * dpr);
    lensCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lensCtx.clearRect(0, 0, size, size);
    const lead = blobs[0];
    drawLensFrame(size, lead ? "ID " + lead.id.padStart(3, "0") : "IDLE");
    const r = size / 2;
    const sx = (size - 16) / sample.cols;
    const sy = (size - 16) / sample.rows;
    lensCtx.fillStyle = ink.box;
    for (const blob of blobs) {
      const x = 8 + blob.cx * sx;
      const y = 8 + blob.cy * sy;
      if (Math.hypot(x - r, y - r) > r - 4) continue;
      lensCtx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }

  function draw(blobs, sample) {
    const { cellW, cellH } = sample;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;

    ctx.strokeStyle = ink.trail;
    for (const trail of Object.values(trails)) {
      if (trail.length < 2) continue;
      ctx.beginPath();
      trail.forEach((point, k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, point.x * cellW, point.y * cellH));
      ctx.stroke();
    }

    ctx.font = '9px ui-monospace, Menlo, "DejaVu Sans Mono", monospace';
    ctx.textBaseline = "bottom";
    blobs.forEach((blob, k) => {
      const x = Math.round(blob.x * cellW) + 0.5;
      const y = Math.round(blob.y * cellH) + 0.5;
      const w = Math.max(10, Math.round(blob.w * cellW));
      const h = Math.max(10, Math.round(blob.h * cellH));
      const hit = blobs.some((other, j) => j !== k && overlaps(blob, other));
      ctx.strokeStyle = hit ? ink.overlap : ink.box;
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 2; // corner ticks, as in Blobtracker
      for (const [cx, cy, dx, dy] of [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * 5, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * 5);
        ctx.stroke();
      }
      ctx.lineWidth = 1;
      ctx.fillStyle = hit ? ink.overlap : ink.text;
      ctx.fillText("ID " + blob.id.padStart(3, "0") + (hit ? "  OVERLAP" : ""), x, y - 2);
      ctx.textBaseline = "top";
      ctx.fillText(`x${Math.round(blob.cx * cellW)} y${Math.round(blob.cy * cellH)}`, x, y + h + 2);
      ctx.textBaseline = "bottom";
    });
    drawLens(blobs, sample);
  }

  // ------------------------------------------------------------ the loop

  function step(now) {
    rafId = requestAnimationFrame(step);
    if (now - lastStep < 50) return; // about 20 updates a second is plenty
    lastStep = now;
    if (document.documentElement.classList.contains("book-deep")) {
      if (previous) {
        previous = null;
        clearAll();
      }
      return;
    }
    const sample = window.hubField.sample(now);
    if (!sample) return;
    const current = (camera.stream && cameraLevels(sample)) || pageLevels(sample, now);
    if (previous && previous.length === current.length) {
      const threshold = camera.stream ? 0.09 : MOTION_THRESHOLD;
      const mask = dilate(motionMask(current, previous, threshold), sample.cols, sample.rows, 1);
      const blobs = findBlobs(mask, sample.cols, sample.rows, camera.stream ? 6 : 3);
      matchBlobs(blobs);
      draw(blobs, sample);
      // Slow decay, as in Blobtracker, so sudden movement fades cleanly.
      for (let i = 0; i < current.length; i++) previous[i] = previous[i] * 0.5 + current[i] * 0.5;
    } else {
      previous = current.slice();
    }
  }

  function start() {
    if (rafId || document.hidden || !moving()) return;
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // ------------------------------------------------------------ fingers and camera

  function trackFinger(event) {
    fingers.push({ x: event.clientX, y: event.clientY, t: performance.now() });
    if (fingers.length > 40) fingers.shift();
  }

  function setCamLabel(text) {
    const label = camButton && camButton.querySelector(".cam-state");
    if (label) label.textContent = text;
  }

  function cameraFailureLabel(error) {
    const name = error && error.name;
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
      return "camera blocked";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "no camera";
    }
    return "camera unavailable";
  }

  async function cameraOn() {
    if (camera.starting || !moving()) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (camButton) camButton.setAttribute("aria-pressed", "false");
      setCamLabel("camera unavailable");
      return;
    }
    camera.starting = true;
    camera.cancelled = false;
    let stream = null;
    let video = null;
    let aborted = false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false,
      });
      if (camera.cancelled || document.hidden) {
        aborted = true;
        throw new Error("page left while the camera was starting");
      }
      camera.stream = stream;
      video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.className = "cam-video";
      video.srcObject = stream;
      document.body.append(video);
      camera.video = video;
      await video.play();
      if (camera.cancelled || document.hidden) {
        aborted = true;
        throw new Error("page left while the camera was starting");
      }
      camera.grab = document.createElement("canvas");
      previous = null;
      if (camButton) camButton.setAttribute("aria-pressed", "true");
      setCamLabel("camera on");
    } catch (error) {
      if (stream) stream.getTracks().forEach((track) => track.stop()); // never leave a half-started camera running
      if (video) video.remove();
      if (camera.stream === stream) camera.stream = null;
      if (camera.video === video) camera.video = null;
      if (camButton) camButton.setAttribute("aria-pressed", "false");
      setCamLabel(aborted || camera.cancelled || document.hidden ? "camera off" : cameraFailureLabel(error));
    } finally {
      camera.starting = false;
      camera.cancelled = false;
    }
  }

  function cameraOff() {
    if (camera.starting) camera.cancelled = true;
    if (camera.stream) camera.stream.getTracks().forEach((track) => track.stop());
    if (camera.video) camera.video.remove();
    camera.stream = camera.video = camera.grab = null;
    previous = null;
    if (camButton) camButton.setAttribute("aria-pressed", "false");
    setCamLabel("camera off");
  }

  function syncMotion() {
    readInk();
    if (camButton) camButton.hidden = !moving();
    if (moving()) {
      start();
    } else {
      cameraOff();
      stop();
      clearAll();
    }
  }

  if (camButton) {
    camButton.addEventListener("click", () => (camera.stream || camera.starting ? cameraOff() : cameraOn()));
  }

  // Open views cover the toggle, so opening one turns the camera off rather than leaving it running out of reach.
  window.addEventListener("hashchange", () => {
    if (window.location.hash.length > 1) cameraOff();
  });
  document.addEventListener("shelf:open", cameraOff);
  document.addEventListener("window:open", cameraOff);
  window.addEventListener("pointerdown", trackFinger, { passive: true });
  window.addEventListener("pointermove", trackFinger, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cameraOff(); // never leave the camera running behind the visitor's back
      stop();
    } else {
      start();
    }
  });
  window.addEventListener("pagehide", () => {
    cameraOff();
    stop();
  });
  window.addEventListener("pageshow", () => {
    if (!document.hidden) start();
  });

  new MutationObserver(() => syncMotion()).observe(body, {
    attributes: true,
    attributeFilter: ["class", "data-palette"],
  });
  if (reducedMotion.addEventListener) reducedMotion.addEventListener("change", syncMotion);

  syncMotion();
})();
