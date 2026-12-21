/*
  Ported from aloglu/bookshelf, web/src/engine/shelf.js (the visitor's view only).
  Copyright (c) 2026 Abdullah Aloğlu. MIT License; the full text is in THIRD_PARTY_NOTICES.md.
  Changed for this site: one row that scrolls sideways inside the Reading card instead of shelves that
  fill the screen, the site's one-ink spines, and no search, sorting, hiding or choosing several books.

  shelf.js: the read shelf, one spine per book, oldest on the left. Each spine is a real <button>,
  so a keyboard, a screen reader and a finger all open a book the same way.
*/
import { lastName, prefetch, splitTitle } from "./model.js";

// Model units to pixels: the tallest spines come out about 150px high on a phone.
const SCALE = 0.5;
// Narrower than this (in pixels), a spine has no room for the author's name.
const THIN = 15;

const slots = new Map(); // book id -> its spine's <button>

function makeSpine(book) {
  const slot = document.createElement("button");
  slot.type = "button";
  slot.className = "slot";
  slot.dataset.id = book.id;
  slot.book = book;
  const thickness = Math.round(book.t * SCALE);
  slot.style.setProperty("--t", thickness + "px");
  slot.classList.toggle("thin", thickness < THIN);
  slot.style.setProperty("--h", Math.round(book.h * SCALE) + "px");
  // Colors measured from the cover at build time (scripts/spines.py); the browser never samples them.
  slot.style.setProperty("--c", book.spine.color);
  slot.style.setProperty("--ink", book.spine.ink);
  slot.setAttribute("aria-label", `${book.title} by ${book.author}`);

  const spine = document.createElement("span");
  spine.className = "spine";
  spine.setAttribute("aria-hidden", "true");
  const title = document.createElement("span");
  title.className = "st";
  title.textContent = splitTitle(book.title)[0];
  const author = document.createElement("span");
  author.className = "sa";
  author.textContent = lastName(book.author);
  spine.append(title, author);
  slot.append(spine);
  slots.set(book.id, slot);
  return slot;
}

export function spineOf(book) {
  return book ? slots.get(book.id) || null : null;
}

// The spine of the open book stands out of the row, as if half pulled from the shelf.
let outSlot = null;
export function markOut(book) {
  outSlot?.classList.remove("out");
  outSlot = spineOf(book);
  outSlot?.classList.add("out");
}

// Scroll the row (only the row, never the page) so a book's spine is in view.
export function showSpine(book, smooth) {
  const slot = spineOf(book);
  const row = slot?.parentElement;
  if (!slot || !row) return;
  const left = slot.offsetLeft - (row.clientWidth - slot.offsetWidth) / 2;
  row.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
}

// Maximum horizontal distance (in CSS pixels) from a tap to a spine edge that still counts as tapping it.
const TAP_REACH = 48;

/*
  Picks the visible spine in `row` nearest a tap's horizontal position `clientX`.
  Spines stay drawn at their real page-count thickness, so thin books can be under 20px wide;
  picking the nearest spine lets a finger anywhere in the shelf band (including above a short
  spine or on a 1px seam) open the book it aimed at.
*/
export function nearestSpine(row, clientX) {
  const rowRect = row.getBoundingClientRect();
  let best = null;
  let bestEdge = TAP_REACH;
  let bestCenter = Infinity;
  for (const slot of row.querySelectorAll(".slot")) {
    const rect = slot.getBoundingClientRect();
    if (rect.right <= rowRect.left || rect.left >= rowRect.right) continue;
    const edge = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0;
    const center = Math.abs(clientX - (rect.left + rect.width / 2));
    if (edge < bestEdge || (edge === bestEdge && center < bestCenter)) {
      best = slot;
      bestEdge = edge;
      bestCenter = center;
    }
  }
  return best;
}

/*
  Fills `row` with the books' spines and calls onOpen(book, spine) when one is tapped.
  The row starts scrolled to its right end, where the newest books are.
*/
export function mountShelf(row, books, onOpen) {
  row.replaceChildren(...books.map(makeSpine));
  let startX = 0;
  let startY = 0;
  let dragged = false;

  // A finger on the shelf, before the tap ends: prefetch the spine it is closest to.
  row.addEventListener("pointerdown", (event) => {
    startX = event.clientX;
    startY = event.clientY;
    dragged = false;
    const slot = event.target.closest(".slot") || nearestSpine(row, event.clientX);
    prefetch(slot?.book);
  });
  row.addEventListener("pointermove", (event) => {
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 10) dragged = true;
  });
  row.addEventListener("click", (event) => {
    if (dragged) {
      dragged = false;
      return;
    }
    const direct = event.target.closest(".slot");
    // Keyboard activation (detail === 0) always uses the focused button; pointer taps fall back to nearestSpine.
    const slot = direct || (event.detail > 0 ? nearestSpine(row, event.clientX) : null);
    if (slot) onOpen(slot.book, slot);
  });
  row.scrollLeft = row.scrollWidth;
}
