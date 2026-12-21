/*
  main.js: starts the shelf. It loads shelf.json (written by scripts/build.py from Wesley's
  Goodreads export), puts the spines in the Reading card, and keeps the open book in step with
  the address: #book/<id> opens that book, so any one book can be linked to, and the phone's back
  gesture (or the browser's Back button) closes it.

  Without JavaScript none of this runs, and the plain list of finished books stays on the page.
*/
import { motionOK, shelfBooks } from "./model.js";
import { mountShelf } from "./shelf.js";
import { closeBook, isOpen, mountReader, openBook, showInHand } from "./reader.js";

const ADDRESS = /^#book\/([A-Za-z0-9_-]+)$/;

let books = [];
let byId = new Map();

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

// A tap on a spine adds a history entry, so Back closes the book again.
function open(book, spine) {
  if (isOpen()) return;
  spine.classList.add("out"); // the slide-out, before the book comes off the shelf
  const go = () => {
    window.history.pushState({ shelf: true }, "", "#book/" + book.id);
    follow();
  };
  if (motionOK()) window.setTimeout(go, 220);
  else go();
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

async function start() {
  const box = document.querySelector("[data-shelf]");
  const dialog = document.querySelector("#reader");
  if (!box || !dialog || typeof dialog.showModal !== "function") return; // very old browsers keep the list

  const response = await fetch(box.dataset.shelf);
  if (!response.ok) return;
  const data = await response.json();
  books = shelfBooks(data.books || []);
  if (!books.length) return;
  byId = new Map(books.map((book) => [book.id, book]));

  mountReader(dialog, books, { onStep: step, onClose: close });
  // The shelf takes the plain list's place.
  box.hidden = false;
  box.closest(".card, .panel")?.classList.add("has-shelf");
  mountShelf(box.querySelector(".shelf-row"), books, open);

  window.addEventListener("popstate", () => follow());
  window.addEventListener("hashchange", () => follow());
  follow(); // a link to one book opens it right away
}

start().catch((error) => console.warn("Shelf: could not load the books, the list stays.", error));
