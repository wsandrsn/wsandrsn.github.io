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

/*
  Fills `row` with the books' spines and calls onOpen(book, spine) when one is tapped.
  The row starts scrolled to its right end, where the newest books are.
*/
export function mountShelf(row, books, onOpen) {
  row.replaceChildren(...books.map(makeSpine));
  // A finger on a spine, before the tap ends: its cover will be needed in a moment.
  row.addEventListener("pointerdown", (event) => prefetch(event.target.closest(".slot")?.book));
  row.addEventListener("click", (event) => {
    const slot = event.target.closest(".slot");
    if (slot) onOpen(slot.book, slot);
  });
  row.scrollLeft = row.scrollWidth;
}
