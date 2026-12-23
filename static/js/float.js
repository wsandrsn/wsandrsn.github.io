/*
  float.js: the circuit drawing bounces around the screen like an old DVD screensaver.

  - It travels in a straight line at a steady speed and bounces off the edges of the
    window, gliding behind the cards so it never covers text.
  - Each bounce shifts its ink to another of the page's tones, and a clean corner hit
    makes it flare for a moment.
  - It holds still under a finger or mouse so it's easy to tap.
  - With reduced motion (or the motion button off) it stays put.
*/
(() => {
  "use strict";

  const box = document.querySelector(".floaters");
  if (!box) return;
  const body = document.body;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const key = ((parseInt(body.dataset.seed, 10) || 7) * 7 + 13) & 255;
  const TONES = ["var(--fg)", "var(--dim)", "var(--accent)"];
  const EDGE = 6; // pixels kept clear of the window edges
  const CORNER = 0.25; // seconds between the two wall hits that count as a corner

  // Reverses the scrambling done in scripts/build.py.
  function unscramble(text) {
    try {
      const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
      const raw = atob(b64);
      const bytes = Uint8Array.from(raw, (ch, i) => ch.charCodeAt(0) ^ ((key + 31 * i) & 255));
      return new TextDecoder().decode(bytes);
    } catch (error) {
      return "";
    }
  }

  box.classList.add("is-floating");

  const items = [...box.querySelectorAll(".floater")].map((el, index) => ({
    el,
    x: EDGE,
    y: EDGE,
    dx: 1,
    dy: 1,
    w: 66,
    h: 66,
    tone: index % TONES.length,
    wallX: -Infinity,
    wallY: -Infinity,
    held: false,
    releaseTimer: 0,
    flareTimer: 0,
  }));

  const moving = () => !body.classList.contains("still") && !reducedMotion.matches;
  const clamp = (v, lo, hi) => (hi < lo ? lo : Math.max(lo, Math.min(hi, v)));

  let width = 0;
  let height = 0;
  let speed = 0;

  // Window size, drawing sizes, and speed: calm on a phone, a little quicker on a big screen.
  function measure() {
    width = document.documentElement.clientWidth || window.innerWidth;
    height = window.innerHeight;
    speed = clamp(Math.min(width, height) * 0.1, 36, 80); // pixels a second along each axis
    items.forEach((item) => {
      const rect = item.el.getBoundingClientRect();
      item.w = rect.width || item.w;
      item.h = rect.height || item.h;
    });
  }

  const maxX = (item) => Math.max(EDGE, width - item.w - EDGE);
  const maxY = (item) => Math.max(EDGE, height - item.h - EDGE);

  function place() {
    measure();
    items.forEach((item) => {
      item.x = EDGE + Math.random() * (maxX(item) - EDGE);
      item.y = EDGE + Math.random() * (maxY(item) - EDGE);
      item.dx = Math.random() < 0.5 ? -1 : 1;
      item.dy = Math.random() < 0.5 ? -1 : 1;
    });
  }

  function draw(item) {
    item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0)`;
  }

  function flare(item) {
    clearTimeout(item.flareTimer);
    item.el.classList.add("is-flare");
    item.flareTimer = setTimeout(() => item.el.classList.remove("is-flare"), 1600);
  }

  // A wall hit: shift to the next tone, and flare if the other wall was hit just before (a corner).
  function bounce(item, seconds, axis) {
    item.tone = (item.tone + 1) % TONES.length;
    item.el.style.color = TONES[item.tone];
    const other = axis === "x" ? item.wallY : item.wallX;
    if (axis === "x") item.wallX = seconds;
    else item.wallY = seconds;
    if (seconds - other < CORNER) flare(item);
  }

  function move(item, dt, seconds) {
    item.x += item.dx * speed * dt;
    item.y += item.dy * speed * dt;
    if (maxX(item) > EDGE && (item.x <= EDGE || item.x >= maxX(item))) {
      item.dx = item.x <= EDGE ? 1 : -1;
      item.x = clamp(item.x, EDGE, maxX(item));
      bounce(item, seconds, "x");
    }
    if (maxY(item) > EDGE && (item.y <= EDGE || item.y >= maxY(item))) {
      item.dy = item.y <= EDGE ? 1 : -1;
      item.y = clamp(item.y, EDGE, maxY(item));
      bounce(item, seconds, "y");
    }
  }

  let rafId = 0;
  let last = 0;
  function step(now) {
    rafId = requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    items.forEach((item) => {
      if (!item.held) move(item, dt, now / 1000);
      draw(item);
    });
  }

  function start() {
    if (rafId || !moving() || document.hidden) return;
    last = performance.now();
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // Tiles hold still under a finger or mouse so they're easy to hit.
  items.forEach((item) => {
    const hold = () => {
      clearTimeout(item.releaseTimer);
      item.held = true;
    };
    const release = () => {
      clearTimeout(item.releaseTimer);
      item.releaseTimer = setTimeout(() => {
        item.held = false;
      }, 700);
    };
    item.el.addEventListener("pointerenter", hold);
    item.el.addEventListener("pointerdown", hold);
    item.el.addEventListener("pointerleave", release);
    item.el.addEventListener("pointerup", release);
    item.el.addEventListener("pointercancel", release);
  });

  box.addEventListener("click", (event) => {
    const tile = event.target.closest(".floater-image");
    if (!tile || !tile.dataset.k) return;
    const destination = unscramble(tile.dataset.k);
    if (destination.startsWith("https://")) window.location.href = destination;
  });

  place();
  items.forEach(draw);
  start();

  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", () => {
    if (!document.hidden) start();
  });
  new MutationObserver(() => (moving() ? start() : stop())).observe(body, {
    attributes: true,
    attributeFilter: ["class"],
  });

  // On resize (or when a phone's toolbar slides away) keep every drawing inside the window.
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      measure();
      items.forEach((item) => {
        item.x = clamp(item.x, EDGE, maxX(item));
        item.y = clamp(item.y, EDGE, maxY(item));
        draw(item);
      });
    }, 120);
  });
})();
