/*
  main.js: starts the shelf and the currently reading book viewer. It loads shelf.json (written by
  scripts/build.py from Wesley's Goodreads export and content/summaries.toml), puts the spines in
  the Reading card, wires the currently reading titles to open the same way, and keeps the open
  book in step with the address: #book/<id> opens that book, so any one book can be linked to, and
  the phone's back gesture (or the browser's Back button) closes it.

  Without JavaScript none of this runs, and the plain lists of books stay on the page.
*/
import { motionOK, prefetch, shelfBooks } from "./model.js";
import { markOut, mountShelf, spineOf } from "./shelf.js";
import { closeBook, isOpen, mountReader, openBook, showInHand } from "./reader.js";

const ADDRESS = /^#book\/([A-Za-z0-9_-]+)$/;

let books = [];
let reading = [];
let byId = new Map();
const readingLinks = new Map();

function bookInAddress() {
  const match = ADDRESS.exec(window.location.hash);
  return match ? byId.get(match[1]) || null : null;
}

/*
  Opening and closing take a moment (the book flies), so changes of address are handled one at a
  time, in order. Each one looks at the address as it is when its turn comes.
*/
let queue = Promise.resolve();

function follow(direction) {
  queue = queue.then(async () => {
    const book = bookInAddress();
    if (book && isOpen()) showInHand(book, direction);
    else if (book) await openBook(book);
    else if (isOpen()) await closeBook();
  });
}

// A tap or upward drag on a spine adds a history entry, so Back closes the book again.
function openFromSpine(book, spine, alreadyLifted) {
  if (isOpen()) return;
  markOut(book);
  const go = () => {
    window.history.pushState({ shelf: true }, "", "#book/" + book.id);
    follow();
  };
  if (motionOK() && !alreadyLifted) window.setTimeout(go, 190);
  else go();
}

// Tapping one of the currently reading books opens it in the same 3D viewer.
function openFromReading(book) {
  if (isOpen()) return;
  window.history.pushState({ shelf: true }, "", "#book/" + book.id);
  follow();
}

// Previous and next replace the entry, so Back still goes straight back to the shelf.
function step(book, direction) {
  window.history.replaceState(window.history.state, "", "#book/" + book.id);
  follow(direction);
}

function close() {
  if (window.history.state?.shelf) {
    window.history.back(); // the address change closes the book
  } else {
    // Arrived by a link straight to a book: there is no shelf entry to go back to, so drop the address.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    follow();
  }
}

function originOf(book) {
  return spineOf(book) || (book ? readingLinks.get(book.id) || null : null);
}

async function start() {
  const sourceEl = document.querySelector("[data-shelf]");
  const dialog = document.querySelector("#reader");
  if (!sourceEl || !dialog || typeof dialog.showModal !== "function") return; // very old browsers keep the list

  const response = await fetch(sourceEl.dataset.shelf);
  if (!response.ok) return;
  const data = await response.json();
  books = shelfBooks(data.books || []);
  reading = shelfBooks(data.reading || []);
  if (!books.length && !reading.length) return;
  byId = new Map([...books, ...reading].map((book) => [book.id, book]));

  document.querySelectorAll(".now-title[data-book-id]").forEach((link) => {
    const id = link.dataset.bookId;
    const book = byId.get(id);
    if (!book) return;
    readingLinks.set(id, link);
    link.addEventListener("pointerdown", () => prefetch(book));
    link.addEventListener("click", (event) => {
      // Let modified clicks (new tab/window) follow the Goodreads URL naturally.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0) return;
      event.preventDefault();
      openFromReading(book);
    });
  });

  mountReader(dialog, { read: books, reading }, { onStep: step, onClose: close, originOf });

  if (books.length) {
    const shelfBox = document.querySelector(".shelf");
    if (shelfBox) {
      shelfBox.hidden = false;
      shelfBox.closest(".card, .panel")?.classList.add("has-shelf");
      mountShelf(shelfBox.querySelector(".shelf-row"), books, openFromSpine);
    }
  }

  window.addEventListener("popstate", () => follow());
  window.addEventListener("hashchange", () => follow());
  follow(); // a link to one book opens it right away
}

start().catch((error) => console.warn("Shelf: could not load the books, the list stays.", error));
