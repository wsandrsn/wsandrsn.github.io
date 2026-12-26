/*
  Ported from aloglu/bookshelf, web/src/engine/reader.js (the visitor's view only).
  Copyright (c) 2026 Abdullah Aloğlu. MIT License; the full text is in THIRD_PARTY_NOTICES.md.
  Changed for this site: a CSS 3D book box over the WebGL ASCII field's cover morph, a native
  <dialog> with summary/note layout, and no editing, reading log, search links or menus.

  reader.js: the open book. It flies out of its front on the shelf (or its reading list item) to
  the center, turning in 3D, shows the title, author, and summary, steps to the
  previous or next book, and returns to its place in reverse when closed.
*/
import {
  fillBook,
  flyIn,
  flyOut,
  mountBook3D,
  resetPose,
  setActive,
  sizeBook,
  stopMotion,
} from "./book3d.js";
import { EASE, coverOf, lastName, motionOK, prefetch, splitTitle } from "./model.js";
import { focusShelf, frontOf, markOut, printOf, putBack, showOnShelf } from "./shelf.js";

let dialog = null;
let page = null;
let stageEl = null;
let titlepageEl = null;
let readList = [];
let readingList = [];
let originResolver = null;
let current = null;
let currentSource = null;
let busy = false;

const $ = (selector) => dialog.querySelector(selector);

// "2026-10-18" -> "2026.10.18": the gallery's date style.
const dotted = (date) => (date || "").replaceAll("-", ".");

function listOf(book) {
  return readingList.includes(book) ? readingList : readList;
}

function addFact(list, label, value) {
  if (!value) return;
  const term = document.createElement("dt");
  term.textContent = label;
  const detail = document.createElement("dd");
  detail.textContent = value;
  list.append(term, detail);
}

// Write one book into the dialog: folio, 3D faces, summary/note, facts, caption.
function fill(book) {
  current = book;
  const list = listOf(book);
  const index = list.indexOf(book);
  const pad = String(list.length).length;
  const prefix = list === readingList ? "reading  " : "";
  $(".reader-count").textContent = `${prefix}${String(index + 1).padStart(pad, "0")} / ${list.length}`;

  const [title, subtitle] = splitTitle(book.title);
  $("#reader-title").textContent = title;
  $(".reader-sub").textContent = subtitle;
  $(".reader-sub").hidden = !subtitle;
  $(".reader-author").textContent = book.author;

  // Summary and optional personal note from content/summaries.toml.
  const note = (book.note || "").trim();
  const summary = (book.summary || "").trim();
  const takeBox = $(".reader-take");
  const aboutBox = $(".reader-about");
  const notesBox = $(".reader-notes");
  $(".reader-note").textContent = note;
  takeBox.hidden = !note;
  $(".reader-summary").textContent = summary;
  aboutBox.hidden = !summary;
  notesBox.hidden = !note && !summary;

  const facts = $(".facts");
  facts.replaceChildren();
  addFact(facts, "Pages", book.pages);
  addFact(facts, "Published", book.year);
  addFact(facts, "Binding", book.binding);
  if (book.date_kind === "reading") {
    addFact(facts, "Status", "Reading");
  } else {
    addFact(facts, book.date_kind === "read" ? "Read" : "Shelved", dotted(book.date));
  }

  const link = $(".reader-link a");
  link.href = book.url || "";
  link.parentElement.hidden = !book.url;
  $(".reader-caption").textContent = `${lastName(book.author)}  ${book.year || ""}`.trim();

  if (list === readList) {
    showOnShelf(book);
    markOut(book);
  } else {
    markOut(null);
  }

  // Paint the 3D book faces immediately with spine colors, then swap in the cover image once decoded.
  fillBook(book, null);
  prefetch(list[(index + 1) % list.length]);
  prefetch(list[(index - 1 + list.length) % list.length]);
  drawCover(book);
}

// Compute the screen rectangle behind .book-stage where the ASCII field re-forms into the cover.
function coverRect(source) {
  const dialogRect = dialog.getBoundingClientRect();
  const slotW = stageEl.clientWidth;
  const slotH = stageEl.clientHeight;
  if (!slotW || !slotH) return null;
  let ox = 0;
  let oy = 0;
  for (let el = stageEl; el && el !== dialog; el = el.offsetParent) {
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
  fillBook(book, source);
  const rect = coverRect(source);
  if (rect) window.hubField?.showCover(source, rect);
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
  page.scrollTop = 0;
  fill(book);
  document.dispatchEvent(new CustomEvent("shelf:open", { detail: { book } }));

  const origin = originResolver ? originResolver(book) : frontOf(book);
  if (motionOK()) {
    dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: EASE });
    titlepageEl.animate(
      [
        { opacity: 0, transform: "translateY(14px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 360, delay: 90, easing: EASE, fill: "backwards" }
    );
    await flyIn(origin, { fromShelf: Boolean(frontOf(book)), print: printOf(book) });
  } else {
    setActive(true);
    resetPose();
  }

  // Once the book is out, the page behind it steps away and only the field is left around it.
  document.documentElement.classList.add("book-deep");
  busy = false;
}

// Next and previous swap the book in your hands.
function showInHand(book, direction) {
  if (book === current) return;
  const list = listOf(book);
  const from = list.indexOf(current);
  page.scrollTop = 0;
  fill(book);
  resetPose();
  if (motionOK()) {
    const sign = direction || (list.indexOf(book) > from ? 1 : -1);
    page.animate(
      [
        { opacity: 0.2, transform: `translateX(${sign * 14}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 280, easing: EASE }
    );
  }
}

// Put back: the 3D book returns to its place in reverse, then the dialog closes.
export async function closeBook() {
  if (!dialog.open) return;
  busy = true;
  const book = current;
  const origin = originResolver ? originResolver(book) : frontOf(book);
  const fromShelf = Boolean(frontOf(book));
  document.documentElement.classList.remove("book-deep"); // the shelf comes back for the book to go into

  if (motionOK()) {
    const titleAnim = titlepageEl.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 220,
      easing: "ease-in",
      fill: "forwards",
    });
    const dialogAnim = dialog.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 320,
      delay: 80,
      easing: "ease-in",
      fill: "forwards",
    });
    putBack(240); // it shows in its place again just as it lands
    await Promise.all([flyOut(origin, { fromShelf, print: printOf(book) }), settled(titleAnim), settled(dialogAnim)]);
  } else {
    stopMotion();
    setActive(false);
  }

  dialog.close();
  dialog.getAnimations().forEach((a) => a.cancel());
  page.getAnimations().forEach((a) => a.cancel());
  titlepageEl.getAnimations().forEach((a) => a.cancel());
  currentSource = null;
  window.hubField?.clear();
  markOut(null);
  document.documentElement.classList.remove("book-open");
  current = null;
  busy = false;
  if (fromShelf) focusShelf();
  else origin?.focus();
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
export function mountReader(el, collections, { onStep, onClose, originOf }) {
  dialog = el;
  readList = collections.read || [];
  readingList = collections.reading || [];
  originResolver = originOf || null;
  page = $(".reader-page");
  stageEl = $(".book-stage");
  titlepageEl = $(".titlepage");

  mountBook3D(stageEl, { onClose });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    if (!dialog.open || !current) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!dialog.open || !current) return;
      sizeBook(current, currentSource);
      if (currentSource) {
        const rect = coverRect(currentSource);
        if (rect) window.hubField?.showCover(currentSource, rect);
      }
    }, 180);
  });

  const step = (direction) => {
    if (!current || busy) return;
    const list = listOf(current);
    if (list.length < 2) return;
    const index = list.indexOf(current);
    onStep(list[(index + direction + list.length) % list.length], direction);
  };

  $(".close").addEventListener("click", onClose);
  dialog
    .querySelectorAll("[data-step]")
    .forEach((button) => button.addEventListener("click", () => step(Number(button.dataset.step))));

  // Escape fires "cancel"; the dialog would close itself, but closing goes through the address instead.
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    onClose();
  });

  // A tap on the dark space around the page, outside every control, also puts the book back.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target === page) onClose();
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.target.closest("a")) return;
    if (event.key === "ArrowRight") step(1);
    if (event.key === "ArrowLeft") step(-1);
  });

  // Swipe down on the bar or summary (when scrolled to top) closes the book; horizontal swipe steps.
  let startX = null;
  let startY = 0;
  let startScrollTop = 0;
  dialog.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || event.target.closest(".book-stage")) return;
    startX = event.clientX;
    startY = event.clientY;
    startScrollTop = page.scrollTop;
  });
  dialog.addEventListener("pointerup", (event) => {
    if (startX === null) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    startX = null;
    if (startScrollTop <= 2 && dy > 80 && dy > Math.abs(dx) * 1.5) {
      onClose();
    } else if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      step(dx < 0 ? 1 : -1);
    }
  });
  dialog.addEventListener("pointercancel", () => {
    startX = null;
  });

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
