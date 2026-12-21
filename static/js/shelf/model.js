/*
  Ported from aloglu/bookshelf, web/src/engine/model.js (the visitor's view only).
  Copyright (c) 2026 Abdullah Aloğlu. MIT License; the full text is in THIRD_PARTY_NOTICES.md.
  Changed for this site: plain functions over the build's shelf.json, the site's one-ink spine colors,
  and no server, sign-in, search, sorting, reading history or notes.

  model.js: a book as the shelf and the open book need it. shelf.json says what a book is (title,
  pages, binding, cover, spine colors); this file adds how big its spine is and what its cover is.
*/

export const EASE = "cubic-bezier(.22, 1, .36, 1)";

// Visitors who ask for less motion, or who paused the art with the "motion" button, get no animations.
export function motionOK() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return !reduced && !document.body.classList.contains("still");
}

// A small, stable hash (FNV-1a), the same one scripts/shelf.py uses. Same text, same number, every time.
export function hash(text) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

export function lastName(author) {
  return (author || "").trim().split(/\s+/).pop();
}

/*
  Spine height. Real sizes are rarely in the catalogs, so a spine is as tall as its title needs,
  between a floor and a ceiling, with a few units of irregularity so no two neighbours line up
  exactly. Hardcovers stand a little taller, as their boards do on a real shelf.
  Goodreads has more bindings than this (Kindle Edition, ebook, Audible Audio...); anything that
  isn't a hardcover stands as a paperback.
*/
const BINDING_HEIGHT = { paperback: 1, hardcover: 1.07 };

export function bindingOf(book) {
  return /hardcover/i.test(book.binding || "") ? "hardcover" : "paperback";
}

export function spineHeight(book) {
  const fit = Math.max(222, Math.min(280, 196 + book.title.length * 3.1));
  return Math.round((fit + (hash(book.id) % 7) - 3) * BINDING_HEIGHT[bindingOf(book)]);
}

// Spine thickness follows the page count: about 0.085 units a page, plus the boards.
// A book without a page count is drawn as if it had 250.
export function spineThickness(pages) {
  return Math.max(18, Math.min(80, Math.round((pages || 250) * 0.085 + 7)));
}

// "Title: A Long Subtitle" -> ["Title", "A Long Subtitle"]. The spine only prints the first part.
export function splitTitle(title) {
  const [main, ...rest] = title.split(/:\s+/);
  return [main, rest.join(": ")];
}

// The books from shelf.json, with what drawing them needs added on.
export function shelfBooks(list) {
  return list.map((book) => ({
    ...book,
    t: spineThickness(book.pages),
    h: spineHeight(book),
    coverUrl: book.cover ? "/" + book.cover : "",
  }));
}

/*
  Without a cover, a book gets a plain cloth binding with its title stamped on, in its spine's color.
  Drawn once per book, on a canvas, so the open book always has a face to draw in glyphs.
*/
const plain = new Map();

function plainCover(book) {
  if (plain.has(book.id)) return plain.get(book.id);
  const canvas = document.createElement("canvas");
  canvas.width = 330;
  canvas.height = 500;
  const g = canvas.getContext("2d");
  g.fillStyle = book.spine.color;
  g.fillRect(0, 0, 330, 500);
  g.strokeStyle = book.spine.ink;
  g.lineWidth = 6;
  g.strokeRect(22, 22, 286, 456);
  g.fillStyle = book.spine.ink;
  g.textAlign = "center";
  // Big, bold type: the glyph view shrinks this to a few dozen characters across.
  g.font = "700 60px Georgia, serif";
  const lines = [""];
  for (const word of splitTitle(book.title)[0].split(/\s+/)) {
    const next = (lines[lines.length - 1] + " " + word).trim();
    if (g.measureText(next).width > 270 && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  lines.slice(0, 5).forEach((line, i) => g.fillText(line, 165, 140 + i * 68));
  plain.set(book.id, canvas);
  return canvas;
}

// Covers are decoded once, up front, so nothing pops in late. Each book's cover is a promise of
// something drawable: its image, or the plain cloth cover if it has none (or it fails to load).
const covers = new Map();

export function coverOf(book) {
  if (!covers.has(book.id)) {
    const ready = new Promise((resolve) => {
      if (!book.coverUrl) return resolve(plainCover(book));
      const image = new Image();
      image.decoding = "async";
      image.onload = () => resolve(image);
      image.onerror = () => resolve(plainCover(book));
      image.src = book.coverUrl;
    });
    covers.set(book.id, ready);
  }
  return covers.get(book.id);
}

// A book about to be opened (a finger on its spine, a neighbour of the open book): start loading now.
export function prefetch(book) {
  if (book) coverOf(book);
}
