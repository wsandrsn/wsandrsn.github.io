/*
  main.js: starts the shelf and the currently reading book viewer. It loads shelf.json (written by
  scripts/build.py from Wesley's Goodreads export and content/summaries.toml), puts the 3D
  shelf in the Reading card, wires the currently reading titles to open the same way, and keeps the open
  book in step with the address: #book/<id> opens that book, so any one book can be linked to, and
  the phone's back gesture (or the browser's Back button) closes it.

  Without JavaScript none of this runs, and the plain lists of books stay on the page.
*/
import { prefetch, shelfBooks, splitTitle } from "./model.js";
import { frontOf, mountShelf, moveBy } from "./shelf.js";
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

// Opening adds a history entry, so Back closes the book again.
function openFromPage(book) {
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

// What a book flies out of: its front on the shelf, or its title in the currently reading list.
function originOf(book) {
  return frontOf(book) || (book ? readingLinks.get(book.id) || null : null);
}

/*
  Fills in the shelf and the line under it. The line changes as books go by, but a screen reader is
  only told once the shelf has settled (aria-busy).
*/
function startShelf(shelfBox) {
  const stage = shelfBox.querySelector(".shelf-stage");
  const line = shelfBox.querySelector(".shelf-line");
  const title = shelfBox.querySelector(".shelf-title");
  const author = shelfBox.querySelector(".shelf-author");
  shelfBox.hidden = false;
  shelfBox.closest(".card, .panel")?.classList.add("has-shelf");

  stage.addEventListener("shelf:moving", (event) => line.setAttribute("aria-busy", String(event.detail)));
  shelfBox.querySelectorAll("[data-move]").forEach((button) => {
    button.hidden = books.length < 2;
    button.addEventListener("click", () => moveBy(Number(button.dataset.move)));
  });

  // The timeline runs oldest to newest, so the most recently finished book is the last one.
  mountShelf(stage, books, books.length - 1, {
    pick(book) {
      title.textContent = splitTitle(book.title)[0];
      author.textContent = book.author;
      stage.setAttribute("aria-label", `Open ${book.title} by ${book.author}`);
    },
    open: openFromPage,
  });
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
      openFromPage(book);
    });
  });

  mountReader(dialog, { read: books, reading }, { onStep: step, onClose: close, originOf });

  const shelfBox = document.querySelector(".shelf");
  if (books.length && shelfBox) startShelf(shelfBox);

  window.addEventListener("popstate", () => follow());
  window.addEventListener("hashchange", () => follow());
  follow(); // a link to one book opens it right away
}

start().catch((error) => console.warn("Shelf: could not load the books, the list stays.", error));
