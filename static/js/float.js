/*
  float.js: scatters the links and drawings at random spots and lets them drift.

  - Every visit gets a new random layout.
  - Tiles drift slowly, bounce off the edges, and stop while a finger or mouse
    is on them, so they're easy to tap.
  - With reduced motion (or the motion button off) they stay put.
  - Without JavaScript the links just sit in a row at the top of the page.
*/
(() => {
  "use strict";

  const box = document.querySelector(".floaters");
  if (!box) return;
  const body = document.body;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const key = ((parseInt(body.dataset.seed, 10) || 7) * 7 + 13) & 255;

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

  const leadsSomewhere = (el) => Boolean(el.dataset.k) && unscramble(el.dataset.k).startsWith("https://");

  // On small screens, show fewer drawings so the links stay easy to find.
  const drawings = [...box.querySelectorAll(".floater-image")];
  const keep = window.innerWidth < 600 ? 4 : drawings.length;
  drawings
    .filter((el) => !leadsSomewhere(el))
    .sort(() => Math.random() - 0.5)
    .slice(Math.max(0, keep - drawings.filter(leadsSomewhere).length))
    .forEach((el) => el.remove());

  box.classList.add("is-floating");
  const items = [...box.querySelectorAll(".floater")].map((el) => ({
    el,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    w: 0,
    h: 0,
    phase: Math.random() * Math.PI * 2,
    held: false,
    releaseTimer: 0,
  }));

  const moving = () => !body.classList.contains("still") && !reducedMotion.matches;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const overlaps = (a, b) => !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);

  // Picks a random spot for each tile, trying not to land on another tile or on the name.
  function place() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const blocked = [];
    const center = document.querySelector(".column") || document.querySelector(".plate");
    if (center) {
      const r = center.getBoundingClientRect();
      if (r.bottom > 0 && r.top < h && w > 540) blocked.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    items.forEach((item) => {
      const rect = item.el.getBoundingClientRect();
      item.w = rect.width;
      item.h = rect.height;
      let spot = null;
      for (let tries = 0; tries < 80; tries++) {
        spot = {
          x: 6 + Math.random() * Math.max(1, w - item.w - 12),
          y: 6 + Math.random() * Math.max(1, h - item.h - 12),
          w: item.w,
          h: item.h,
        };
        if (!blocked.some((other) => overlaps(spot, other))) break;
      }
      item.x = spot.x;
      item.y = spot.y;
      const speed = 5 + Math.random() * 9; // pixels per second: a slow drift
      const angle = Math.random() * Math.PI * 2;
      item.vx = Math.cos(angle) * speed;
      item.vy = Math.sin(angle) * speed;
      blocked.push(spot);
    });
  }

  function draw(item, seconds) {
    const bob = moving() ? Math.sin(seconds * 0.8 + item.phase) * 4 : 0;
    const tilt = moving() ? Math.sin(seconds * 0.35 + item.phase) * 3 : 0;
    item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${(item.y + bob).toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
  }

  let rafId = 0;
  let last = 0;
  function step(now) {
    rafId = requestAnimationFrame(step);
    if (now - last < 32) return; // about 30 frames a second
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const w = window.innerWidth;
    const h = window.innerHeight;
    items.forEach((item) => {
      if (!item.held) {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        if (item.x < 4 || item.x > w - item.w - 4) {
          item.vx *= -1;
          item.x = clamp(item.x, 4, Math.max(4, w - item.w - 4));
        }
        if (item.y < 4 || item.y > h - item.h - 4) {
          item.vy *= -1;
          item.y = clamp(item.y, 4, Math.max(4, h - item.h - 4));
        }
      }
      draw(item, now / 1000);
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
  items.forEach((item) => draw(item, 0));
  start();

  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", () => {
    if (!document.hidden) start();
  });
  new MutationObserver(() => {
    if (moving()) {
      start();
    } else {
      stop();
      items.forEach((item) => draw(item, 0));
    }
  }).observe(body, { attributes: true, attributeFilter: ["class"] });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      items.forEach((item) => {
        const rect = item.el.getBoundingClientRect();
        item.w = rect.width;
        item.h = rect.height;
        item.x = clamp(item.x, 4, Math.max(4, w - item.w - 4));
        item.y = clamp(item.y, 4, Math.max(4, h - item.h - 4));
        draw(item, performance.now() / 1000);
      });
    }, 150);
  });
})();
