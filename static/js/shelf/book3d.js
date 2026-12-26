/*
  book3d.js: the interactive 3D book box inside the reader dialog.

  Each book is drawn with six CSS 3D faces (front cover, back cover, spine, and
  three page edges) inside a perspective stage. Only one 3D book exists at a
  time, and all motion uses CSS transforms and opacity so it stays smooth on an
  iPhone inside Instagram's browser.
*/
import { EASE, lastName, motionOK, splitTitle } from "./model.js";

const REST_X = 4;
const REST_Y = -18;
const MAX_TILT_X = 24;
const FLIP_MS = 420;
const FLIGHT_IN_MS = 520;
const FLIGHT_OUT_MS = 420;
const SHELF_Y = 12; // the angle the picked book rests at on the shelf (REST in shelf.js)
const LIST_Y = 72; // flying from the currently reading list, it starts half turned

let stageEl = null;
let bookEl = null;
let coverImg = null;
let coverGen = null;
let onCloseCb = null;

let rotX = REST_X;
let rotY = REST_Y;
let velX = 0;
let velY = 0;
let bookW = 180;
let bookH = 270;
let bookD = 24;
let rafId = 0;
let lastFrame = 0;
let flipState = null; // { fromX, fromY, toX, toY, start }
let active = false;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

// Nearest angle congruent to `target` (mod 360) relative to `current`.
function nearestAngle(current, target) {
  const delta = (((target - current) % 360) + 540) % 360 - 180;
  return current + delta;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function applyPose(offsetY = 0) {
  if (!bookEl) return;
  bookEl.style.transform =
    `translate3d(0, ${offsetY.toFixed(1)}px, 0) ` +
    `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
}

export function stopMotion() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  velX = 0;
  velY = 0;
  flipState = null;
}

function tick(now) {
  rafId = 0;
  if (!active || document.hidden) {
    stopMotion();
    return;
  }

  if (flipState) {
    const progress = clamp((now - flipState.start) / FLIP_MS, 0, 1);
    const eased = easeOutCubic(progress);
    rotX = flipState.fromX + (flipState.toX - flipState.fromX) * eased;
    rotY = flipState.fromY + (flipState.toY - flipState.fromY) * eased;
    applyPose();
    if (progress < 1) {
      rafId = requestAnimationFrame(tick);
    } else {
      flipState = null;
    }
    return;
  }

  const dt = Math.min(48, Math.max(8, now - lastFrame));
  lastFrame = now;
  const step = dt / 16.67;
  rotY += velY * step;
  rotX = clamp(rotX + velX * step, -MAX_TILT_X, MAX_TILT_X);
  const decay = Math.pow(0.92, step);
  velY *= decay;
  velX *= decay;
  applyPose();

  if (Math.abs(velY) > 0.04 || Math.abs(velX) > 0.04) {
    rafId = requestAnimationFrame(tick);
  } else {
    velX = 0;
    velY = 0;
  }
}

function startLoop() {
  if (rafId || !active || !motionOK()) return;
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);
}

// Thickness in pixels, scaled from the same page-count formula the spines use.
export function bookThickness(book) {
  return Math.max(14, Math.min(58, Math.round((book.t || 28) * 0.72)));
}

export function sizeBook(book, source) {
  if (!stageEl || !bookEl) return;
  const hasImage = source && source instanceof HTMLImageElement && source.naturalWidth > 0;
  const rawRatio = hasImage ? source.naturalWidth / Math.max(1, source.naturalHeight) : 0.66;
  const ratio = clamp(rawRatio, 0.58, 0.82);

  const stageW = stageEl.clientWidth || 320;
  const pageH = stageEl.parentElement?.clientHeight || window.innerHeight || 600;
  const stacked = window.innerWidth < 720;
  const availH = stacked ? Math.round(pageH * 0.56) : pageH - 36;
  const maxW = clamp(stageW - 68, 96, 224);
  const maxH = clamp(availH, 120, 326);

  let h = maxH;
  let w = h * ratio;
  if (w > maxW) {
    w = maxW;
    h = w / ratio;
  }
  bookW = Math.round(w);
  bookH = Math.round(h);
  const depth = (bookD = bookThickness(book));

  bookEl.style.setProperty("--bw", bookW + "px");
  bookEl.style.setProperty("--bh", bookH + "px");
  bookEl.style.setProperty("--bd", depth + "px");
  bookEl.querySelector(".face-spine")?.classList.toggle("thin", depth < 20);
}

export function fillBook(book, source) {
  if (!bookEl) return;
  const [mainTitle] = splitTitle(book.title);
  bookEl.style.setProperty("--c", book.spine.color);
  bookEl.style.setProperty("--ink", book.spine.ink);

  const hasPhoto = Boolean(book.coverUrl && source instanceof HTMLImageElement && source.naturalWidth > 0);
  if (hasPhoto) {
    coverImg.src = book.coverUrl;
    coverImg.alt = `${book.title} cover`;
    coverImg.hidden = false;
    coverGen.hidden = true;
  } else {
    coverImg.removeAttribute("src");
    coverImg.hidden = true;
    coverGen.hidden = false;
    coverGen.querySelector(".gen-title").textContent = mainTitle;
    coverGen.querySelector(".gen-author").textContent = book.author || "";
  }

  bookEl.querySelector(".face-spine .st").textContent = mainTitle;
  bookEl.querySelector(".face-spine .sa").textContent = lastName(book.author);

  bookEl.querySelector(".back-title").textContent = mainTitle;
  bookEl.querySelector(".back-author").textContent = book.author || "";
  const metaParts = [
    book.pages ? `${book.pages} pages` : "",
    book.year ? String(book.year) : "",
    book.binding || "",
  ].filter(Boolean);
  bookEl.querySelector(".back-meta").textContent = metaParts.join(" / ");

  sizeBook(book, source);
}

export function resetPose() {
  stopMotion();
  if (motionOK()) {
    rotX = REST_X;
    rotY = REST_Y;
  } else {
    rotX = 0;
    rotY = 0;
  }
  bookEl?.setAttribute("aria-pressed", "false");
  applyPose();
}

export function flipBook() {
  if (!bookEl || !active) return;
  stopMotion();
  const normalized = ((rotY % 360) + 360) % 360;
  const showingBack = normalized > 90 && normalized < 270;
  const frontY = motionOK() ? REST_Y : 0;
  const backY = motionOK() ? REST_Y + 180 : 180;
  const targetY = nearestAngle(rotY, showingBack ? frontY : backY);
  const targetX = motionOK() ? REST_X : 0;
  bookEl.setAttribute("aria-pressed", showingBack ? "false" : "true");

  if (!motionOK()) {
    rotX = targetX;
    rotY = targetY;
    applyPose();
    return;
  }

  flipState = {
    fromX: rotX,
    fromY: rotY,
    toX: targetX,
    toY: targetY,
    start: performance.now(),
  };
  startLoop();
}

/*
  Where the flight starts or ends. On the shelf the book is the size of its front there and faces
  out; from the currently reading list it is a small book, half turned.
*/
function originTransform(originEl, fromShelf, targetY) {
  if (!originEl?.isConnected || !stageEl) return null;
  const from = originEl.getBoundingClientRect();
  const to = stageEl.getBoundingClientRect();
  if (!from.width || !from.height || !to.width || !to.height) return null;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const scale = fromShelf ? clamp(from.height / Math.max(1, bookH), 0.25, 1.4) : 0.48;
  const angleX = fromShelf ? 0 : 6;
  // The front sits half a thickness toward the visitor; stepping back by that much lands it exactly on the shelf's.
  const back = fromShelf ? (-bookD / 2) * scale : 0;
  return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, ${back.toFixed(1)}px) scale(${scale.toFixed(3)}) rotateX(${angleX}deg) rotateY(${targetY.toFixed(1)}deg)`;
}

function settled(animation) {
  return animation.finished.catch(() => {});
}

// The shelf's one-ink print of the cover lies over the real one and fades out as the book leaves the
// shelf (or in, as it returns). Only its opacity moves. `print` is a canvas, or null for a plain cover.
function fadePrint(print, from, to, duration) {
  if (!print) return () => {};
  print.className = "book-ink-print";
  bookEl.querySelector(".face-front").append(print);
  print.animate([{ opacity: from }, { opacity: to }], { duration, easing: "ease-in-out", fill: "forwards" });
  return () => print.remove();
}

export async function flyIn(originEl, { fromShelf, print }) {
  active = true;
  resetPose();
  if (!motionOK() || !bookEl) return;
  const startPose = originTransform(originEl, fromShelf, fromShelf ? SHELF_Y : LIST_Y);
  if (!startPose) return;
  const endPose = `translate3d(0, 0, 0) scale(1) rotateX(${REST_X}deg) rotateY(${REST_Y}deg)`;
  const removePrint = fadePrint(print, 1, 0, FLIGHT_IN_MS);
  const anim = bookEl.animate(
    [
      { transform: startPose, opacity: fromShelf ? 1 : 0.72 },
      { transform: endPose, opacity: 1 },
    ],
    { duration: FLIGHT_IN_MS, easing: EASE }
  );
  await settled(anim);
  removePrint();
  applyPose();
}

export async function flyOut(originEl, { fromShelf, print }) {
  stopMotion();
  active = false;
  if (!motionOK() || !bookEl) return;
  const endY = nearestAngle(rotY, fromShelf ? SHELF_Y : LIST_Y);
  const endPose = originTransform(originEl, fromShelf, endY);
  if (!endPose) return;
  const startPose = `translate3d(0, 0, 0) scale(1) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
  const removePrint = fadePrint(print, 0, 1, FLIGHT_OUT_MS * 0.7);
  const anim = bookEl.animate(
    [
      { transform: startPose, opacity: 1 },
      { transform: endPose, opacity: fromShelf ? 1 : 0.65 },
    ],
    { duration: FLIGHT_OUT_MS, easing: "cubic-bezier(.5, 0, .3, 1)", fill: "forwards" }
  );
  await settled(anim);
  anim.cancel();
  removePrint();
}

export function setActive(isActive) {
  active = isActive;
  if (!isActive) stopMotion();
}

export function mountBook3D(stage, { onClose }) {
  stageEl = stage;
  bookEl = stage.querySelector(".book3d");
  coverImg = stage.querySelector(".book-cover-img");
  coverGen = stage.querySelector(".book-cover-gen");
  onCloseCb = onClose;

  let dragging = false;
  let pointerId = null;
  let onBook = false;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let moved = false;
  let closingSwipe = false;
  let suppressClickUntil = 0;

  stageEl.addEventListener("pointerdown", (event) => {
    if (!active || event.button > 0) return;
    stopMotion();
    dragging = true;
    pointerId = event.pointerId;
    onBook = Boolean(event.target.closest(".book3d"));
    startX = lastX = event.clientX;
    startY = lastY = event.clientY;
    lastMoveTime = performance.now();
    moved = false;
    closingSwipe = false;
    try {
      stageEl.setPointerCapture(pointerId);
    } catch {
      // Synthetic pointer events in tests may not have an active pointerId.
    }
  });

  stageEl.addEventListener("pointermove", (event) => {
    if (!dragging || event.pointerId !== pointerId) return;
    const now = performance.now();
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    const totalX = event.clientX - startX;
    const totalY = event.clientY - startY;
    lastX = event.clientX;
    lastY = event.clientY;

    if (!moved && Math.hypot(totalX, totalY) > 6) {
      moved = true;
    }
    if (!moved) return;

    // A steep downward drag pulls the book down to close it.
    if (totalY > 36 && totalY > Math.abs(totalX) * 1.7) {
      closingSwipe = true;
      applyPose(Math.min(120, totalY * 0.55));
      return;
    }

    closingSwipe = false;
    if (!motionOK()) return;

    const dt = Math.max(8, now - lastMoveTime);
    lastMoveTime = now;
    const dRotY = dx * 0.65;
    const dRotX = -dy * 0.25;
    rotY += dRotY;
    rotX = clamp(rotX + dRotX, -MAX_TILT_X, MAX_TILT_X);

    const scale = 16.67 / dt;
    velY = velY * 0.4 + dRotY * scale * 0.6;
    velX = velX * 0.4 + dRotX * scale * 0.6;
    applyPose();
  });

  const finishDrag = (event) => {
    if (!dragging || event.pointerId !== pointerId) return;
    dragging = false;
    suppressClickUntil = performance.now() + 400;
    try {
      stageEl.releasePointerCapture(pointerId);
    } catch {
      // Ignore if capture was already released.
    }
    pointerId = null;

    const totalX = event.clientX - startX;
    const totalY = event.clientY - startY;

    if (!moved) {
      if (onBook) flipBook();
      else onCloseCb?.();
      return;
    }

    if (closingSwipe && totalY > 80 && totalY > Math.abs(totalX) * 1.5) {
      applyPose(0);
      onCloseCb?.();
      return;
    }

    applyPose(0);
    if (motionOK() && (Math.abs(velY) > 0.12 || Math.abs(velX) > 0.12)) {
      startLoop();
    }
  };

  stageEl.addEventListener("pointerup", finishDrag);
  stageEl.addEventListener("pointercancel", () => {
    if (!dragging) return;
    dragging = false;
    pointerId = null;
    applyPose(0);
  });

  bookEl.addEventListener("click", () => {
    if (!active || performance.now() < suppressClickUntil) return;
    flipBook();
  });

  bookEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      flipBook();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopMotion();
  });
  window.addEventListener("pagehide", stopMotion);
}
