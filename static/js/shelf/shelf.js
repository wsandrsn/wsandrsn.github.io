/*
  The engine is ported from the Shelf() function in goodreads-shelf.html, Wesley's own file.
  What a spine says (short title, last name) is from aloglu/bookshelf, web/src/engine/shelf.js,
  Copyright (c) 2026 Abdullah Aloğlu. MIT License; the full text is in THIRD_PARTY_NOTICES.md.

  shelf.js: the read shelf as a row of 3D books, oldest to newest. The picked book turns to face
  out and the others stand spine out. A drag, a swipe, a sideways wheel, the arrow keys or a tap
  moves along; a tap on the picked book opens it. Enough books go round and round as a ring.

  `pos` is where the shelf is and `goal` is where it is going, both counted in books. In a ring they
  can run past either end, and mod() says which book that is.
*/
import { readInks, printCover, spineTone } from "./ink.js";
import { coverOf, lastName, motionOK, splitTitle } from "./model.js";

const PERSPECTIVE = 1100; // the same number as .shelf-stage in site.css
const TALLEST = 303; // the tallest book, in model units (see spineHeight in model.js)
const HEADROOM = 20; // pixels kept free above the tallest book
const FACE_RATIO = 0.66; // a cover's width for its height
const GAP = 6; // pixels between spines
const REST = (12 * Math.PI) / 180; // the picked book keeps a sliver of its spine in view
const FORWARD = 26; // how far the picked book steps out of the row
const SPARE = 8; // sets of faces kept for books just out of view, so a small move redraws nothing
const MAX_PIXEL_RATIO = 2; // covers are never drawn finer than this
const NEAR_VIEW = "300px"; // covers start loading when the shelf is this close to the screen

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mod = (value, size) => ((value % size) + size) % size;

let stage = null;
let books = [];
let onPick = null;
let onOpen = null;

let inks = null;
let scale = 1; // model units to pixels
let wide = 0; // the stage's width
let spinePitch = 40; // an average spine and its gap
let ring = false;

let pos = 0;
let goal = 0;
let speed = 0; // books a second
let frame = 0;
let lastFrame = 0;
let drag = null;
let slid = false; // the last touch was a drag, so its click doesn't count
let wheelTimer = 0;
let picked = -1;

const pool = []; // sets of faces, reused as books come into view
const setOf = new Map(); // book number -> its set of faces
let shown = []; // what is in view: { index, set, x, width }, in no particular order
let held = null; // the set whose book is in the reader's hands
let nearView = false;
let printTimer = 0;

const bookNumber = (index) => mod(index, books.length);
const inRange = (index) => (ring ? index : clamp(index, 0, books.length - 1));
const spineWidth = (book) => book.t * scale;
const faceHeight = (book) => book.h * scale;
const faceWidth = (book) => faceHeight(book) * FACE_RATIO;

// ------------------------------------------------------------ a book's faces

function div(className, ...children) {
  const element = document.createElement("div");
  element.className = className;
  element.append(...children);
  return element;
}

// Writes a style only when it changed, so books that stand still cost nothing.
function write(element, name, value) {
  const last = (element.written ||= {});
  if (last[name] === value) return;
  last[name] = value;
  element.style[name] = value;
}

function makeSet() {
  const set = {
    number: -1,
    printed: false,
    cover: document.createElement("canvas"),
    title: div("gen-title"),
    author: div("tiny gen-author"),
    spineTitle: div("st"),
    spineAuthor: div("sa"),
    frontShade: div("side-shade"),
    spineShade: div("side-shade"),
  };
  set.plain = div("book-cover-gen", set.title, set.author);
  set.front = div("side side-front", set.plain, set.cover, div("book-crease"), set.frontShade);
  set.spine = div("side side-spine", set.spineTitle, set.spineAuthor, set.spineShade);
  set.pages = div("side side-pages");
  set.back = div("side side-back", div("side-frame"));
  set.sides = [set.back, set.pages, set.front, set.spine];
  for (const side of set.sides) side.hidden = true;
  stage.append(...set.sides);
  pool.push(set);
  return set;
}

// A set for a book coming into view: its own from last time, a new one, or the farthest one not in use.
function takeSet(number, inUse) {
  const own = setOf.get(number);
  if (own) return own;
  const idle = pool.filter((set) => !inUse.has(set) && set !== held);
  let set = idle.find((one) => one.number < 0);
  if (!set) {
    if (idle.length < SPARE) set = makeSet();
    else set = idle.reduce((far, one) => (distance(one.number) > distance(far.number) ? one : far));
  }
  setOf.delete(set.number);
  set.number = number;
  setOf.set(number, set);
  dress(set);
  return set;
}

function distance(number) {
  const away = Math.abs(number - (ring ? mod(pos, books.length) : pos));
  return ring ? Math.min(away, books.length - away) : away;
}

// Everything but the cover: sizes, words and colors. The cover follows when there is time (see printNext).
function dress(set) {
  const book = books[set.number];
  const thickness = spineWidth(book);
  const height = faceHeight(book);
  const width = faceWidth(book);
  const [title] = splitTitle(book.title);
  const tone = spineTone(book.spine, inks);
  for (const side of set.sides) {
    const sideWidth = side === set.front || side === set.back ? width : thickness;
    side.style.width = sideWidth.toFixed(2) + "px";
    side.style.height = height.toFixed(2) + "px";
    side.style.marginLeft = (-sideWidth / 2).toFixed(2) + "px";
    side.style.setProperty("--c", tone.color);
    side.style.setProperty("--ink", tone.ink);
  }
  set.spine.classList.toggle("thin", thickness < 21);
  set.title.textContent = set.spineTitle.textContent = title;
  set.author.textContent = book.author;
  set.spineAuthor.textContent = lastName(book.author);
  set.cover.hidden = true;
  set.plain.hidden = Boolean(book.coverUrl); // a cover on its way shows plain cloth, not a second design
  set.band = tone.color;
  set.printed = !book.coverUrl;
}

async function print(set) {
  const number = set.number;
  const book = books[number];
  set.printed = true;
  const image = await coverOf(book);
  if (set.number !== number || !set.printed) return; // the set moved on to another book, or was redressed
  if (!(image instanceof HTMLImageElement)) {
    set.plain.hidden = false; // the cover file would not load
    return;
  }
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const width = Math.round(Math.min(faceWidth(book) * ratio, image.naturalWidth));
  printCover(set.cover, image, width, Math.round(width / FACE_RATIO), set.band, inks);
  set.cover.hidden = false;
}

// One cover at a time, the closest book first, with a breath between them so scrolling stays smooth.
function printNext() {
  printTimer = 0;
  if (!nearView || document.hidden) return;
  const waiting = shown.filter(({ set }) => !set.printed);
  if (!waiting.length) return;
  waiting.sort((a, b) => Math.abs(a.index - pos) - Math.abs(b.index - pos));
  print(waiting[0].set);
  printTimer = setTimeout(printNext, 40);
}

// ------------------------------------------------------------ placing the books

// How far a book has turned to face out (0 to 1), its angle, and the room it takes in the row.
function poseAt(index) {
  const book = books[bookNumber(index)];
  const near = clamp(1 - Math.abs(index - pos), 0, 1);
  const turned = near * near * (3 - 2 * near);
  const angle = Math.PI / 2 + (REST - Math.PI / 2) * turned;
  const width =
    faceWidth(book) * Math.cos(angle) + spineWidth(book) * Math.sin(angle) + GAP + turned * 16;
  return { turned, angle, width };
}

function put(index, pose, x, inUse) {
  const number = bookNumber(index);
  if (inUse.has(setOf.get(number))) return; // a small ring never shows one book twice
  const set = takeSet(number, inUse);
  inUse.add(set);
  shown.push({ index, set, x, width: pose.width });

  const book = books[number];
  const width = faceWidth(book);
  const thickness = spineWidth(book);
  const cos = Math.cos(pose.angle);
  const sin = Math.sin(pose.angle);
  // Pushed back so that every book's nearest edge stands at the front of the shelf.
  const depth = pose.turned * FORWARD - (width / 2) * sin - (thickness / 2) * cos;
  const where =
    `translate3d(${x.toFixed(2)}px, 0, ${depth.toFixed(2)}px) ` +
    `rotateY(${((pose.angle * 180) / Math.PI).toFixed(2)}deg) `;
  const layer = String(500 - Math.min(480, Math.round(Math.abs(index - pos) * 10)));

  // Each side: how it is turned on the box, how far out it sits, and which way it faces (x and z).
  const sides = [
    [set.front, 0, thickness / 2, sin, cos],
    [set.spine, -90, width / 2, -cos, sin],
    [set.pages, 90, width / 2, cos, -sin],
    [set.back, 180, thickness / 2, -sin, -cos],
  ];
  for (const [side, turn, out, faceX, faceZ] of sides) {
    // Only sides that face the visitor are drawn. Browsers disagree about that at the edges, so it is worked out here.
    const visible = -(x + faceX * out) * faceX + (PERSPECTIVE - depth - faceZ * out) * faceZ > 1;
    if (side.hidden === visible) side.hidden = !visible;
    if (!visible) continue;
    write(side, "zIndex", layer);
    write(side, "transform", `${where}rotateY(${turn}deg) translateZ(${out.toFixed(2)}px)`);
  }
  // Sides turned away from the visitor fall into shade.
  write(set.frontShade, "opacity", (0.66 * (1 - pose.turned)).toFixed(3));
  write(set.spineShade, "opacity", (0.45 * pose.turned).toFixed(3));
}

function place() {
  const count = books.length;
  if (!count || !wide) return;
  shown = [];
  const inUse = new Set();
  const edge = wide / 2 + TALLEST * scale * FACE_RATIO * 0.6;
  const base = ring ? Math.floor(pos) : clamp(Math.floor(pos), 0, count - 1);
  const part = pos - base;

  if (ring) {
    // Outward from the two books the shelf is between, until the row runs past both edges.
    const first = poseAt(base);
    const second = poseAt(base + 1);
    const step = (first.width + second.width) / 2;
    put(base, first, -part * step, inUse);
    put(base + 1, second, (1 - part) * step, inUse);
    for (const direction of [-1, 1]) {
      let index = direction < 0 ? base : base + 1;
      let pose = direction < 0 ? first : second;
      let x = direction < 0 ? -part * step : (1 - part) * step;
      while (Math.abs(x) < edge && inUse.size < count) {
        index += direction;
        const next = poseAt(index);
        x += (direction * (pose.width + next.width)) / 2;
        pose = next;
        put(index, pose, x, inUse);
      }
    }
  } else {
    // A short shelf: the whole row in the middle if it fits, or else the picked book in the middle.
    const poses = books.map((_, index) => poseAt(index));
    const xs = [0];
    for (let i = 1; i < count; i += 1) xs[i] = xs[i - 1] + (poses[i - 1].width + poses[i].width) / 2;
    const next = Math.min(base + 1, count - 1);
    const center = xs[base] + (xs[next] - xs[base]) * clamp(part, 0, 1);
    const left = xs[0] - center - poses[0].width / 2;
    const right = xs[count - 1] - center + poses[count - 1].width / 2;
    const room = wide / 2 - 16;
    const shift = right - left <= 2 * room ? -(left + right) / 2 : clamp(0, room - right, -room - left);
    xs.forEach((x, index) => {
      if (Math.abs(x - center + shift) < edge) put(index, poses[index], x - center + shift, inUse);
    });
  }

  for (const set of pool) {
    if (inUse.has(set)) continue;
    for (const side of set.sides) if (!side.hidden) side.hidden = true;
  }

  const now = bookNumber(inRange(Math.round(pos)));
  if (now !== picked) {
    picked = now;
    onPick(books[now]);
  }
  if (!printTimer) printTimer = setTimeout(printNext, 0);
}

// ------------------------------------------------------------ moving along

// The shelf is on its way somewhere: the line under it holds its announcement until this is over.
function setMoving(moving) {
  stage.dispatchEvent(new CustomEvent("shelf:moving", { detail: moving }));
}

function stopFrames() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

function arrive() {
  stopFrames();
  pos = goal;
  speed = 0;
  if (ring) pos = goal = bookNumber(goal); // counting starts over, so it never runs far from zero
  place();
  setMoving(false);
}

// A spring pulls the shelf to its goal, in two small steps a frame so it stays steady on a slow phone.
function tick(now) {
  frame = 0;
  if (drag) return;
  if (!motionOK() || document.hidden) return arrive();
  const seconds = clamp((now - lastFrame) / 1000, 0.004, 0.032);
  lastFrame = now;
  for (let i = 0; i < 2; i += 1) {
    speed += ((150 * (goal - pos) - 21 * speed) * seconds) / 2;
    pos += (speed * seconds) / 2;
  }
  if (Math.abs(goal - pos) < 0.0015 && Math.abs(speed) < 0.02) return arrive();
  place();
  frame = requestAnimationFrame(tick);
}

function run() {
  if (!motionOK()) return arrive();
  if (frame) return;
  setMoving(true);
  lastFrame = performance.now();
  frame = requestAnimationFrame(tick);
}

// One book along (or back). A short shelf that doesn't wrap goes from its last book to its first.
export function moveBy(direction) {
  if (books.length < 2) return;
  const next = Math.round(goal) + direction;
  goal = ring ? next : bookNumber(next);
  run();
}

// ------------------------------------------------------------ touch, wheel and keys

function onPointerDown(event) {
  if (event.button > 0 || drag) return;
  slid = false;
  drag = { id: event.pointerId, startX: event.clientX, startPos: pos, x: event.clientX, time: event.timeStamp, speed: 0, on: false };
}

function onPointerMove(event) {
  if (!drag || event.pointerId !== drag.id) return;
  if (!drag.on) {
    if (Math.abs(event.clientX - drag.startX) < 7) return;
    drag.on = slid = true;
    drag.startX = drag.x = event.clientX;
    drag.startPos = pos;
    drag.time = event.timeStamp;
    setMoving(true);
    try {
      stage.setPointerCapture(drag.id);
    } catch {
      // Synthetic pointer events in tests may not have an active pointerId.
    }
    return;
  }
  const step = spinePitch * 1.55; // pixels of drag that move the shelf by one book
  const elapsed = Math.max(1, event.timeStamp - drag.time);
  const latest = ((drag.x - event.clientX) / step / elapsed) * 1000;
  drag.speed = drag.speed * 0.6 + latest * 0.4;
  drag.x = event.clientX;
  drag.time = event.timeStamp;
  pos = drag.startPos - (event.clientX - drag.startX) / step;
  if (!ring) pos = clamp(pos, -0.35, books.length - 0.65);
  place();
}

// Let go: a flick carries on for a few books, and the shelf always settles on one.
function onPointerEnd(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const done = drag;
  drag = null;
  if (done.on) {
    speed = clamp(event.timeStamp - done.time > 90 ? 0 : done.speed, -26, 26);
    goal = Math.round(pos + clamp(speed * 0.22, -6, 6));
    const moved = pos - done.startPos;
    if (goal === Math.round(done.startPos) && Math.abs(moved) > 0.22) goal += Math.sign(moved);
    goal = inRange(goal);
    run();
  } else if (pos !== goal) {
    run(); // a finger stopped the shelf on its way; it carries on
  }
}

/*
  A tap picks the book under the finger, or the nearest one: spines can be thinner than a fingertip.
  A keyboard or a screen reader sends a click with no position, which always means the picked book.
*/
function onClick(event) {
  if (slid) {
    slid = false;
    return;
  }
  if (!shown.length) return;
  let index = Math.round(goal);
  if (event.detail > 0) {
    const box = stage.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2;
    const offBy = (one) => Math.max(0, Math.abs(x - one.x) - one.width / 2);
    index = shown.reduce((best, one) => (offBy(one) < offBy(best) ? one : best)).index;
  }
  if (index === Math.round(goal) && Math.abs(pos - index) < 0.3) {
    goal = index;
    arrive();
    onOpen(books[picked]);
  } else {
    goal = inRange(index);
    run();
  }
}

function onWheel(event) {
  if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return; // up and down still scrolls the page
  event.preventDefault();
  stopFrames();
  speed = 0;
  const lineHeight = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1; // Firefox counts a mouse wheel in lines
  pos += clamp(event.deltaX * lineHeight, -90, 90) / 170;
  if (!ring) pos = clamp(pos, 0, books.length - 1);
  goal = pos;
  setMoving(true);
  place();
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => {
    if (drag) return;
    goal = inRange(Math.round(pos));
    run();
  }, 110);
}

function onKeyDown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target === stage && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    if (!event.repeat) stage.click(); // a click with no position: the picked book
    return;
  }
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  moveBy(direction);
}

// ------------------------------------------------------------ what the open book needs

// Puts `book` in the middle at once: the reader steps through the shelf while it covers it.
export function showOnShelf(book) {
  const number = books.indexOf(book);
  if (number < 0) return;
  drag = null;
  goal = number;
  arrive();
}

// The picked book's front, which the reader's book flies out of. Null for a book that isn't picked.
export function frontOf(book) {
  const index = books.indexOf(book);
  return index >= 0 && index === picked ? setOf.get(index)?.front || null : null;
}

// A copy of the picked book's cover as the shelf shows it, or null for a plain cover.
export function printOf(book) {
  const set = frontOf(book) && setOf.get(picked);
  if (!set || set.cover.hidden) return null;
  const copy = document.createElement("canvas");
  copy.width = set.cover.width;
  copy.height = set.cover.height;
  copy.getContext("2d").drawImage(set.cover, 0, 0);
  return copy;
}

// While a book is in the reader's hands, its place on the shelf is empty.
export function markOut(book) {
  held?.sides.forEach((side) => side.classList.remove("held"));
  held = book && frontOf(book) ? setOf.get(picked) : null;
  held?.sides.forEach((side) => side.classList.add("held"));
}

// The book is about to land back in its place: show it there again, `delay` milliseconds from now.
export function putBack(delay) {
  const sides = held?.sides || [];
  markOut(null);
  if (!motionOK()) return;
  for (const side of sides) {
    side.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay, fill: "backwards" });
  }
}

export function focusShelf() {
  stage?.focus();
}

// ------------------------------------------------------------ setting up

function measure() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height) return;
  wide = width;
  scale = (height - HEADROOM) / TALLEST;
  const spines = books.reduce((sum, book) => sum + spineWidth(book) + GAP, 0);
  spinePitch = spines / books.length;
  // A ring needs enough books to run past both edges with one turned out, and a few to spare.
  ring = books.length >= Math.ceil(wide / spinePitch) + 6;
  goal = inRange(Math.round(goal));
  redress();
  arrive();
}

// Sizes or inks changed: dress every set again. Covers are printed again when their book is in view.
function redress() {
  inks = readInks();
  for (const set of pool) if (set.number >= 0) dress(set);
}

/*
  Builds the shelf in `element` and opens it on book number `start`. `pick(book)` runs whenever
  another book comes to the middle, and `open(book)` when the picked one is tapped.
*/
export function mountShelf(element, list, start, { pick, open }) {
  stage = element;
  books = list;
  onPick = pick;
  onOpen = open;
  pos = goal = start;
  measure();

  stage.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  stage.addEventListener("click", onClick);
  stage.addEventListener("wheel", onWheel, { passive: false });

  new ResizeObserver(() => {
    if (stage.clientWidth !== wide) measure();
  }).observe(stage);

  new IntersectionObserver(
    ([entry]) => {
      nearView = entry.isIntersecting;
      if (nearView && !printTimer) printNext();
    },
    { rootMargin: NEAR_VIEW }
  ).observe(stage);

  // The "ink" button changes data-palette on <body>.
  new MutationObserver(() => {
    redress();
    place();
  }).observe(document.body, { attributes: true, attributeFilter: ["data-palette"] });

  // Nothing moves while the page is hidden: the shelf goes straight to where it was heading.
  const rest = () => {
    if (frame) arrive();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) rest();
    else if (!printTimer) printNext();
  });
  window.addEventListener("pagehide", rest);

  // The arrow keys work on the whole shelf, from the prev and next buttons too.
  stage.parentElement.addEventListener("keydown", onKeyDown);
}
