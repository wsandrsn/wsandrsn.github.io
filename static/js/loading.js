/*
  loading.js: the loading emblem under the cards, a placeholder for work in progress.

  When the emblem comes into view, a braille spinner turns while the bar creeps toward
  full in uneven steps. It stops one segment short and that last segment blinks: always
  almost there. With reduced motion (or the motion button off) it shows one still frame,
  nine segments of ten.
*/
(() => {
  "use strict";

  const emblem = document.querySelector(".loading");
  if (!emblem) return;
  const spin = emblem.querySelector(".loading-spin");
  const segments = [...emblem.querySelectorAll(".loading-bar i")];
  if (!spin || segments.length < 2) return;

  const body = document.body;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FRAMES = ["\u280B", "\u2819", "\u2839", "\u2838", "\u283C", "\u2834", "\u2826", "\u2827", "\u2807", "\u280F"];
  const STILL_FRAME = "\u283F";
  const TICK = 90; // milliseconds per spinner frame
  const BLINK = 600; // milliseconds per blink of the last segment
  const almost = segments.length - 1;

  let frame = 0;
  let filled = 1;
  let waited = 0;
  let wait = 0;
  let blinkOn = false;
  let visible = typeof IntersectionObserver === "undefined";
  let timer = 0;

  const moving = () => !body.classList.contains("still") && !reducedMotion.matches;
  const nextWait = () => 300 + Math.random() * 900;

  function paint(count) {
    segments.forEach((segment, index) => segment.classList.toggle("on", index < count));
  }

  function tick() {
    frame = (frame + 1) % FRAMES.length;
    spin.textContent = FRAMES[frame];
    waited += TICK;
    if (filled < almost) {
      if (waited >= wait) {
        filled += 1;
        waited = 0;
        wait = nextWait();
        paint(filled);
      }
    } else if (waited >= BLINK) {
      waited = 0;
      blinkOn = !blinkOn;
      paint(blinkOn ? segments.length : almost);
    }
  }

  function showStill() {
    spin.textContent = STILL_FRAME;
    paint(almost);
  }

  function start() {
    if (timer || !visible || !moving() || document.hidden) return;
    paint(Math.min(filled, almost));
    timer = setInterval(tick, TICK);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
  }

  if (moving()) {
    wait = nextWait();
    paint(filled);
  } else {
    showStill();
  }

  // Only animate while the emblem is on screen, so the fill starts when someone can see it.
  if (!visible) {
    new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) start();
      else stop();
    }).observe(emblem);
  }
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
      showStill();
    }
  }).observe(body, { attributes: true, attributeFilter: ["class"] });
})();
