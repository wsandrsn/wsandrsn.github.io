/*
  Ported from aloglu/bookshelf, web/src/engine/reader.js (the visitor's view only).
  Copyright (c) 2026 Abdullah Aloğlu. MIT License; the full text is in THIRD_PARTY_NOTICES.md.
  Changed for this site: a flat 2D flight instead of the 3D one, the cover drawn in glyphs instead of
  a cover plate, a native <dialog>, and no editing, reading log, notes, search links or menus.

  reader.js: the open book. It comes out of its spine's place on the shelf, shows the cover and the
  title page, steps to the previous or next book, and goes back into its gap when it is closed.
  The open book is a modal dialog: focus moves into it, and back to the spine when it closes.
*/
import { EASE, coverOf, lastName, motionOK, prefetch, splitTitle } from "./model.js";
import { markOut, showSpine, spineOf } from "./shelf.js";

let dialog = null;
let page = null; // the part that flies in from the shelf and can be swiped
let slotEl = null; // where the ASCII field re-forms into the open book's cover
let books = [];
let current = null;
let currentSource = null;
let busy = false; // a flight in or out is under way (main.js lets one finish before the next starts)

const $ = (selector) => dialog.querySelector(selector);

// "2026-10-18" -> "2026.10.18": the gallery's date style.
const dotted = (date) => (date || "").replaceAll("-", ".");

function addFact(list, label, value) {
  if (!value) return;
  const term = document.createElement("dt");
  term.textContent = label;
  const detail = document.createElement("dd");
  detail.textContent = value;
  list.append(term, detail);
}

// Write one book into the dialog: folio, title page, facts, caption.
function fill(book) {
  current = book;
  const index = books.indexOf(book);
  const pad = String(books.length).length;
  $(".reader-count").textContent = `${String(index + 1).padStart(pad, "0")} / ${books.length}`;
  const [title, subtitle] = splitTitle(book.title);
  $("#reader-title").textContent = title;
  $(".reader-sub").textContent = subtitle;
  $(".reader-sub").hidden = !subtitle;
  $(".reader-author").textContent = book.author;
  const facts = $(".facts");
  facts.replaceChildren();
  addFact(facts, "Pages", book.pages);
  addFact(facts, "Published", book.year);
  addFact(facts, "Binding", book.binding);
  addFact(facts, book.date_kind === "read" ? "Read" : "Shelved", dotted(book.date));
  const link = $(".reader-link a");
  link.href = book.url || "";
  link.parentElement.hidden = !book.url;
  $(".reader-caption").textContent = `${lastName(book.author)}  ${book.year || ""}`.trim();
  markOut(book);
  showSpine(book, false);
  // The neighbours are the likeliest next books.
  prefetch(books[index + 1]);
  prefetch(books[index - 1]);
  drawCover(book);
}

function coverRect(source) {
  // Walk offsetParent up to `dialog` instead of calling getBoundingClientRect() on `slotEl`,
  // because `page` may be mid-flight under a transform, and subtract `page` scroll so a
  // scrolled short viewport keeps the cover aligned with its slot.
  const dialogRect = dialog.getBoundingClientRect();
  const slotW = slotEl.clientWidth;
  const slotH = slotEl.clientHeight;
  if (!slotW || !slotH) return null;
  let ox = 0;
  let oy = 0;
  for (let el = slotEl; el && el !== dialog; el = el.offsetParent) {
    ox += el.offsetLeft;
    oy += el.offsetTop;
  }
  const slotX = dialogRect.left + ox - page.scrollLeft;
  const slotY = dialogRect.top + oy - page.scrollTop;
  const ratio = (source.naturalWidth || source.width) / Math.max(1, source.naturalHeight || source.height);
  const w = Math.min(slotW, slotH * ratio);
  const h = w / ratio;
  return { x: slotX + (slotW - w) / 2, y: slotY + (slotH - h) / 2, w, h };
}

async function drawCover(book) {
  currentSource = null;
  const source = await coverOf(book);
  if (current !== book || !dialog.open) return; // stepped on, or closed, while the cover loaded
  currentSource = source;
  const rect = coverRect(source);
  if (rect) window.hubField?.showCover(source, rect);
}

/*
  The flight, flattened from the original's 3D path: the page starts as the spine, standing where it
  stands on the shelf (thin, and as tall as the spine), and grows into the open book.
*/
function spinePose(book) {
  const spine = spineOf(book);
  if (!spine?.isConnected) return null;
  const from = spine.getBoundingClientRect();
  const to = page.getBoundingClientRect();
  if (!from.width || !to.width) return null;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`;
}

function settled(animation) {
  return animation.finished.catch(() => {});
}

// Opens the dialog on `book`. Called by the address (#book/<id>), never directly by a tap.
export async function openBook(book) {
  if (dialog.open) return showInHand(book);
  busy = true;
  document.documentElement.classList.add("book-open");
  dialog.showModal();
  $(".close").focus({ preventScroll: true });
  fill(book);
  document.dispatchEvent(new CustomEvent("shelf:open", { detail: { book } }));
  const pose = motionOK() && spinePose(book);
  if (pose) {
    dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE });
    await settled(page.animate([{ transform: pose, opacity: 0.6 }, { transform: "none", opacity: 1 }], { duration: 480, easing: EASE }));
  }
  // Once the book is out, the page behind it steps away and only the field is left around it.
  document.documentElement.classList.add("book-deep");
  busy = false;
}

// Next and previous swap the book in your hands: the page slides a little and fades through.
function showInHand(book, direction) {
  if (book === current) return;
  const from = books.indexOf(current);
  fill(book);
  if (motionOK()) {
    const sign = direction || (books.indexOf(book) > from ? 1 : -1);
    page.animate([{ opacity: 0.15, transform: `translateX(${sign * 14}px)` }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE });
  }
}

// Put back: the page shrinks into its spine's gap on the shelf, then the dialog closes.
export async function closeBook() {
  if (!dialog.open) return;
  busy = true;
  const book = current;
  document.documentElement.classList.remove("book-deep"); // the shelf comes back for the book to go into
  const pose = motionOK() && spinePose(book);
  if (pose) {
    dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 360, delay: 60, easing: "ease-in", fill: "forwards" });
    await settled(page.animate([{ transform: "none", opacity: 1 }, { transform: pose, opacity: 0.6 }], { duration: 380, easing: "cubic-bezier(.5, 0, .3, 1)", fill: "forwards" }));
  }
  dialog.close();
  dialog.getAnimations().forEach((a) => a.cancel());
  page.getAnimations().forEach((a) => a.cancel());
  currentSource = null;
  window.hubField?.clear();
  markOut(null);
  document.documentElement.classList.remove("book-open");
  current = null;
  busy = false;
  // Focus goes back to the spine of the book that was open, scrolling to it if a link opened the book.
  spineOf(book)?.focus();
  document.dispatchEvent(new CustomEvent("shelf:close", { detail: { book } }));
}

export function isOpen() {
  return !!dialog?.open;
}

export function currentBook() {
  return current;
}

/*
  Wires up the <dialog> already in the page. The reader doesn't change the address itself:
  `onStep(book)` and `onClose()` ask main.js to, and the address change opens or closes the book.
*/
export function mountReader(el, list, { onStep, onClose }) {
  dialog = el;
  books = list;
  page = $(".reader-page");
  slotEl = $(".glyph-slot");

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    if (!dialog.open || !currentSource) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!dialog.open || !currentSource) return;
      const rect = coverRect(currentSource);
      if (rect) window.hubField?.showCover(currentSource, rect);
    }, 180);
  });

  const step = (direction) => {
    if (!current || busy) return;
    const index = books.indexOf(current);
    onStep(books[(index + direction + books.length) % books.length], direction);
  };

  $(".close").addEventListener("click", onClose);
  dialog.querySelectorAll("[data-step]").forEach((button) => button.addEventListener("click", () => step(Number(button.dataset.step))));
  // Escape fires "cancel"; the dialog would close itself, but closing goes through the address instead.
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    onClose();
  });
  // A tap on the dark space around the page, outside every control, also puts the book back.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) onClose();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.target.closest("a")) return;
    if (event.key === "ArrowRight") step(1);
    if (event.key === "ArrowLeft") step(-1);
  });

  // A swipe across the page steps to the next or previous book.
  let startX = null;
  let startY = 0;
  page.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    startX = event.clientX;
    startY = event.clientY;
  });
  page.addEventListener("pointerup", (event) => {
    if (startX === null) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    startX = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  });
  page.addEventListener("pointercancel", () => (startX = null));
  page.addEventListener(
    "scroll",
    () => {
      if (!dialog.open || !currentSource || busy) return;
      const rect = coverRect(currentSource);
      if (rect) window.hubField?.showCover(currentSource, rect);
    },
    { passive: true }
  );
}

export { showInHand };
