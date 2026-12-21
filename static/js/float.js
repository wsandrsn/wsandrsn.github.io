/*
  float.js: parks the line drawings in the margins off the column and lets them drift.

  - On wide screens, drawings drift in the left and right margins outside the column.
  - On phones, drawings park in the open bands above the name and below the cards,
    never crossing over text.
  - Tiles stop under a finger or mouse so they are easy to tap.
  - With reduced motion (or the motion button off) they stay put.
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

  // Keep up to 4 drawings, always keeping any drawing that carries a link or is the circuit.
  const drawings = [...box.querySelectorAll(".floater-image")];
  const keep = window.innerWidth < 600 ? 4 : drawings.length;
  drawings
    .filter((el) => !leadsSomewhere(el) && !el.classList.contains("floater-circuit"))
    .sort(() => Math.random() - 0.5)
    .slice(Math.max(0, keep - drawings.filter((el) => leadsSomewhere(el) || el.classList.contains("floater-circuit")).length))
    .forEach((el) => el.remove());

  box.classList.add("is-floating");

  // Put the linked drawing (or the circuit) first so it sits in the top band on phones.
  const ordered = [...box.querySelectorAll(".floater")].sort((a, b) => {
    const score = (el) => (leadsSomewhere(el) ? 2 : el.classList.contains("floater-circuit") ? 1 : 0);
    return score(b) - score(a);
  });

  const items = ordered.map((el) => ({
    el,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    w: 0,
    h: 0,
    zone: { x0: 4, y0: 4, x1: 100, y1: 100 },
    phase: Math.random() * Math.PI * 2,
    held: false,
    releaseTimer: 0,
  }));

  const moving = () => !body.classList.contains("still") && !reducedMotion.matches;
  const clamp = (v, lo, hi) => (hi < lo ? lo : Math.max(lo, Math.min(hi, v)));
  const overlaps = (a, b) => !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);

  function computeZones() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const center = document.querySelector(".column") || document.querySelector(".plate");
    const colRect = center ? center.getBoundingClientRect() : null;
    const leftSpace = colRect ? colRect.left : 0;
    const rightSpace = colRect ? w - colRect.right : 0;
    const wide = Boolean(colRect && leftSpace >= 116 && rightSpace >= 116);

    box.classList.toggle("is-narrow", !wide);

    if (wide) {
      return {
        wide: true,
        zones: [
          { x0: 12, x1: colRect.left - 18, y0: 12, y1: h - 18 },
          { x0: colRect.right + 18, x1: w - 12, y0: 12, y1: h - 82 },
        ],
      };
    }

    // Narrow screens: park in document coordinates above the name (flanking the lens)
    // and in the open band below the cards, never over text.
    const sy = window.scrollY;
    const lens = document.querySelector(".lens");
    const nameEl = document.querySelector(".name");
    const footer = document.querySelector(".footer");
    const lensR = lens ? lens.getBoundingClientRect() : null;
    const nameR = nameEl ? nameEl.getBoundingClientRect() : null;
    const colBottom = colRect ? colRect.bottom + sy : h * 0.7;
    const nameTop = nameR ? nameR.top + sy : 156;
    const lensLeft = lensR ? lensR.left : w * 0.35;
    const lensRight = lensR ? lensR.right : w * 0.65;
    const footerTop = footer ? footer.getBoundingClientRect().top + sy : colBottom + 90;
    const bandTop = Math.max(colBottom + 8, footerTop - 86);
    const bandBottom = Math.max(bandTop + 76, footerTop - 6);

    return {
      wide: false,
      zones: [
        { x0: 10, x1: Math.max(82, lensLeft - 10), y0: 12, y1: Math.max(92, nameTop - 10) },
        { x0: Math.min(w - 82, lensRight + 10), x1: w - 10, y0: 12, y1: Math.max(92, nameTop - 10) },
        { x0: 14, x1: Math.floor(w * 0.48), y0: bandTop, y1: bandBottom },
        { x0: Math.ceil(w * 0.52), x1: w - 14, y0: bandTop, y1: bandBottom },
      ],
    };
  }

  function place() {
    const { wide, zones } = computeZones();
    const placed = [];

    items.forEach((item, index) => {
      const rect = item.el.getBoundingClientRect();
      item.w = Math.max(44, rect.width || 66);
      item.h = Math.max(44, rect.height || 66);
      const z = zones[index % zones.length];
      item.zone = z;

      const maxX = Math.max(z.x0, z.x1 - item.w);
      const maxY = Math.max(z.y0, z.y1 - item.h);

      let spot = { x: (z.x0 + maxX) / 2, y: (z.y0 + maxY) / 2, w: item.w, h: item.h };
      if (wide) {
        for (let tries = 0; tries < 60; tries++) {
          const candidate = {
            x: z.x0 + Math.random() * Math.max(1, maxX - z.x0),
            y: z.y0 + Math.random() * Math.max(1, maxY - z.y0),
            w: item.w,
            h: item.h,
          };
          if (!placed.some((other) => overlaps(candidate, other))) {
            spot = candidate;
            break;
          }
        }
      }

      item.x = clamp(spot.x, z.x0, maxX);
      item.y = clamp(spot.y, z.y0, maxY);
      const speed = wide ? 4 + Math.random() * 6 : 1.5 + Math.random() * 2;
      const angle = Math.random() * Math.PI * 2;
      item.vx = Math.cos(angle) * speed;
      item.vy = Math.sin(angle) * speed;
      placed.push({ x: item.x, y: item.y, w: item.w, h: item.h });
    });
  }

  function draw(item, seconds) {
    const bob = moving() ? Math.sin(seconds * 0.65 + item.phase) * 3 : 0;
    const tilt = moving() ? Math.sin(seconds * 0.3 + item.phase) * 2.2 : 0;
    const minY = item.zone.y0;
    const maxY = Math.max(minY, item.zone.y1 - item.h);
    const py = clamp(item.y + bob, minY, maxY);
    item.el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
  }

  let rafId = 0;
  let last = 0;
  function step(now) {
    rafId = requestAnimationFrame(step);
    if (now - last < 32) return; // about 30 frames a second
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    items.forEach((item) => {
      if (!item.held) {
        const z = item.zone;
        const maxX = Math.max(z.x0, z.x1 - item.w);
        const maxY = Math.max(z.y0, z.y1 - item.h);
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        if (item.x <= z.x0 || item.x >= maxX) {
          item.vx *= -1;
          item.x = clamp(item.x, z.x0, maxX);
        }
        if (item.y <= z.y0 || item.y >= maxY) {
          item.vy *= -1;
          item.y = clamp(item.y, z.y0, maxY);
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
  const relayout = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      place();
      items.forEach((item) => draw(item, performance.now() / 1000));
    }, 150);
  };
  window.addEventListener("resize", relayout);

  const column = document.querySelector(".column");
  if (column && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(relayout).observe(column);
  }
})();
