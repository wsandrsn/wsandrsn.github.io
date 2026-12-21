/*
  proto.js: the Phase 1 prototype. Builds the link-in-bio column, the shelf,
  the open book and the repos window from window.PROTO (made by make_data.py).
  Both directions share Wesley's layout (a centered column over the field and
  the tracker) and differ in color and in where the shelf lives:
    A  true cover colors, pink and violet and cyan accents, rounded cards,
       the shelf one tap away (#shelf), the field takes the open cover's color.
    B  everything in the site's bone ink, square cards, the whole shelf
       scrolls inside the Reading card, the open cover exists only as glyphs.
  Throwaway code: Phase 3 and Phase 4 rebuild these parts properly.
*/
(() => {
  "use strict";

  const data = window.PROTO;
  const params = new URLSearchParams(window.location.search);
  const direction = params.get("d") === "b" ? "b" : "a";
  document.body.dataset.dir = direction;
  const $ = (selector) => document.querySelector(selector);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const LINKS = {
    github: "https://github.com/wsandrsn",
    goodreads: "https://www.goodreads.com/wesandrsn",
    spotify: "https://open.spotify.com/user/22gjzobiktbvlgqt57awygeii",
  };

  const books = data.books; // oldest first: the shelf is a timeline
  const colorsOf = (book) => (direction === "a" ? book.true : book.tinted);

  // ------------------------------------------------------------ spine geometry

  /*
    Spine height and thickness follow aloglu/bookshelf web/src/engine/model.js:
    Copyright (c) 2026 Abdullah Aloglu, MIT License (see ../../bookshelf LICENSE;
    Phase 3 will carry the full notice in THIRD_PARTY_NOTICES.md).
    A spine is as thick as the book is long, and as tall as its title needs.
  */
  const BINDING_HEIGHT = { paperback: 1, hardcover: 1.07 };

  function fnv1a(text) {
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619) >>> 0;
    return value;
  }

  function spineThickness(pages) {
    return Math.max(18, Math.min(80, Math.round((pages || 250) * 0.085 + 7)));
  }

  function spineHeight(book) {
    const fit = Math.max(222, Math.min(280, 196 + book.title.length * 3.1));
    const binding = book.binding === "Hardcover" ? "hardcover" : "paperback";
    return Math.round((fit + (fnv1a(book.id) % 7) - 3) * BINDING_HEIGHT[binding]);
  }

  // Goodreads titles carry long subtitles; the spine only needs the main title.
  const shortTitle = (title) => title.split(/[:(]/)[0].trim();
  const surname = (author) => author.trim().split(/\s+/).pop();

  function makeSpine(book, scale, interactive = true) {
    const spine = document.createElement(interactive ? "button" : "span");
    spine.className = "spine";
    spine.dataset.id = book.id;
    const colors = colorsOf(book);
    spine.style.setProperty("--c", colors.color);
    spine.style.setProperty("--ink", colors.ink);
    spine.style.setProperty("--t", Math.round(spineThickness(book.pages) * scale) + "px");
    spine.style.setProperty("--h", Math.round(spineHeight(book) * scale) + "px");
    if (book.shelves.includes("transformative")) spine.classList.add("marked");
    spine.setAttribute("aria-label", `${book.title} by ${book.author}`);
    const title = document.createElement("span");
    title.textContent = shortTitle(book.title);
    spine.append(title);
    if (!interactive) return spine;
    spine.type = "button";
    spine.addEventListener("click", () => {
      spine.classList.add("out"); // the slide-out before the book opens
      window.setTimeout(() => (window.location.hash = "book/" + book.id), reducedMotion.matches ? 0 : 220);
    });
    return spine;
  }

  // ------------------------------------------------------------ the column

  const ROUND_LINKS = [
    { label: "GitHub", glyph: "code", href: LINKS.github },
    { label: "Goodreads", glyph: "book", href: LINKS.goodreads },
    { label: "Spotify", glyph: "tape", href: LINKS.spotify },
  ];

  function buildColumn() {
    const ink = direction === "a" ? "#1b0b38" : "#e9e4d4";
    const nav = $(".round-links");
    ROUND_LINKS.forEach((link) => {
      const a = document.createElement("a");
      a.className = "round";
      a.href = link.href;
      a.rel = "me noopener";
      a.setAttribute("aria-label", link.label);
      a.innerHTML = window.pixelGlyph(link.glyph, ink);
      nav.append(a);
    });

    // Spotify: a link to the profile now; a tap-to-load player once [spotify] playlists has links.
    const listen = $(".listen");
    listen.href = LINKS.spotify;
    listen.querySelector(".card-art").innerHTML = window.pixelIcon("tape", direction);

    $(".read-count").textContent = `${books.length} finished`;
    const now = $(".now");
    data.reading.slice(0, 2).forEach((book) => {
      const item = document.createElement("li");
      const title = document.createElement("span");
      title.className = "now-title";
      title.textContent = shortTitle(book.title);
      const author = document.createElement("span");
      author.className = "tiny";
      author.textContent = book.author;
      item.append(title, author);
      now.append(item);
    });

    const strip = $(".shelf-strip");
    if (direction === "a") {
      // A: a glimpse of the newest spines; the whole shelf is one tap away.
      const open = document.createElement("a");
      open.href = "#shelf";
      open.className = "strip-open";
      open.setAttribute("aria-label", `Open the shelf: ${books.length} books`);
      books.slice(-26).forEach((book) => {
        open.append(makeSpine(book, 0.34, false));
      });
      const label = document.createElement("span");
      label.className = "strip-label";
      label.textContent = "shelf.lib";
      strip.append(open, label);
    } else {
      // B: the whole shelf lives here and scrolls sideways, newest in view.
      const row = document.createElement("div");
      row.className = "strip-row";
      books.forEach((book) => row.append(makeSpine(book, 0.4)));
      strip.append(row);
      const peek = params.get("peek") && row.querySelector(`[data-id="${params.get("peek")}"]`);
      window.requestAnimationFrame(() => {
        row.scrollLeft = row.scrollWidth;
        if (peek) {
          peek.classList.add("out"); // what a spine looks like the moment it is tapped
          row.scrollLeft = peek.offsetLeft - row.clientWidth / 2;
          $(".reading").scrollIntoView({ block: "center" });
        }
      });
    }

    $(".building .card-art").innerHTML = window.pixelIcon("folder", direction);
    $(".repo-count").textContent = `${data.repos.length}`;
    $(".cam-icon").innerHTML = window.pixelGlyph("eye", direction === "a" ? "#6ff3ff" : "#e9e4d4");
  }

  // ------------------------------------------------------------ shelf: A, one tap away

  function buildRoom() {
    const room = $(".room");
    const rowsBox = $(".room-rows");
    $(".room-count").textContent = `Read  ${books.length}`;
    $(".room-caption").textContent = `${books[0].date.slice(0, 4)}  to  ${books[books.length - 1].date.slice(0, 4)}`;
    const scale = 0.6;
    const width = Math.min(window.innerWidth, 720) - 56;
    let row = null;
    let used = Infinity;
    books.forEach((book) => {
      const spine = makeSpine(book, scale);
      const t = Math.round(spineThickness(book.pages) * scale) + 1;
      if (used + t > width) {
        row = document.createElement("div");
        row.className = "row";
        const year = document.createElement("span");
        year.className = "row-year tiny";
        year.textContent = book.date.slice(0, 4);
        row.append(year);
        rowsBox.append(row);
        used = 0;
      }
      row.append(spine);
      used += t;
    });
    room.dataset.ready = "1";
  }

  // ------------------------------------------------------------ open book

  // Books without a cover get a plain cloth cover with the title set on it.
  function plainCover(book) {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 300;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#2a2723";
    ctx.fillRect(0, 0, 200, 300);
    ctx.strokeStyle = "#e9e4d4";
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, 172, 272);
    ctx.fillStyle = "#e9e4d4";
    ctx.textAlign = "center";
    // Big type, because the field samples this canvas down to a few dozen glyphs across.
    const words = shortTitle(book.title).split(" ");
    let size = 56;
    ctx.font = `bold ${size}px Arial, sans-serif`;
    while (size > 22 && Math.max(...words.map((word) => ctx.measureText(word).width)) > 150) {
      size -= 2;
      ctx.font = `bold ${size}px Arial, sans-serif`;
    }
    const lines = [];
    words.forEach((word) => {
      const last = lines[lines.length - 1];
      if (last && ctx.measureText(last + " " + word).width < 150) lines[lines.length - 1] = last + " " + word;
      else lines.push(word);
    });
    lines.slice(0, 4).forEach((line, k) => ctx.fillText(line, 100, 70 + size + k * size * 1.1));
    return canvas;
  }

  function loadCover(book) {
    return new Promise((resolve) => {
      if (!book.cover) return resolve(plainCover(book));
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(plainCover(book));
      image.src = book.cover;
    });
  }

  function brightTint(hex) {
    const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
    const light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
    const lift = light < 0.45 ? (0.45 - light) / 0.55 : 0; // dark covers still need to glow
    return rgb.map((v) => Math.round(v + (255 - v) * lift));
  }

  function fact(list, label, value) {
    if (!value) return;
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    list.append(dt, dd);
  }

  let openIndex = -1;

  async function openBook(id) {
    const index = books.findIndex((book) => book.id === id);
    if (index < 0) return;
    openIndex = index;
    const book = books[index];
    const dialog = $(".book");
    dialog.hidden = false;
    $(".book-count").textContent = `${String(index + 1).padStart(2, "0")} / ${books.length}`;
    $("#book-title").textContent = shortTitle(book.title);
    $(".book-author").textContent = book.author;
    $(".book-caption").textContent = `${surname(book.author)}  ${book.year || ""}`.trim();
    const facts = $(".facts");
    facts.textContent = "";
    fact(facts, "Pages", book.pages);
    fact(facts, "Published", book.year);
    fact(facts, "Binding", book.binding);
    fact(facts, book.dateKind === "read" ? "Read" : "Shelved", book.date.replaceAll("-", "."));
    const framed = $(".framed");
    framed.hidden = direction === "b" || !book.cover;
    if (book.cover) framed.src = book.cover;
    framed.alt = book.cover ? `Cover of ${book.title}` : "";
    dialog.querySelector(".close").focus({ preventScroll: true });
    const source = await loadCover(book);
    if (openIndex !== index) return;
    const slot = $(".glyph-slot").getBoundingClientRect();
    const ratio = (source.naturalWidth || source.width) / (source.naturalHeight || source.height);
    const h = slot.height;
    const w = Math.min(slot.width, h * ratio);
    const rect = { x: slot.left + (slot.width - w) / 2, y: slot.top, w, h: w / ratio };
    window.protoField?.showCover(source, rect, direction === "a" ? brightTint(book.true.color) : null);
  }

  function closeBook() {
    if ($(".book").hidden) return;
    $(".book").hidden = true;
    openIndex = -1;
    window.protoField?.clear();
    document.querySelectorAll(".spine.out").forEach((spine) => spine.classList.remove("out"));
  }

  // ------------------------------------------------------------ repos window

  function buildWindow() {
    const list = $(".repos");
    data.repos.forEach((repo, k) => {
      const item = document.createElement("li");
      const number = document.createElement("span");
      number.className = "tiny repo-number";
      number.textContent = String(k + 1).padStart(2, "0");
      const name = document.createElement("a");
      name.className = "repo-name";
      name.href = repo.url;
      name.textContent = repo.name;
      item.append(number, name);
      if (repo.description) {
        const text = document.createElement("p");
        text.className = "repo-text";
        text.textContent = repo.description;
        item.append(text);
      }
      const meta = document.createElement("p");
      meta.className = "tiny";
      const parts = [repo.language, repo.stars ? `${repo.stars} star${repo.stars > 1 ? "s" : ""}` : "", "pushed " + repo.pushed_at.slice(0, 10).replaceAll("-", ".")];
      meta.textContent = parts.filter(Boolean).join("   ");
      item.append(meta);
      list.append(item);
    });
    const foot = $(".window-foot");
    const link = document.createElement("a");
    link.href = LINKS.github;
    link.textContent = "github.com/wsandrsn";
    foot.append(link);
    if (data.sampleRepos) {
      const note = document.createElement("span");
      note.className = "sample";
      note.textContent = "prototype: sample repos from tests/fixtures";
      foot.append(note);
    }
    $(".window-caption").textContent = `${data.repos.length} repos`;
    $(".window-buttons").addEventListener("click", (event) => {
      const button = event.target.closest("[data-win]");
      if (!button) return;
      const action = button.dataset.win;
      if (action === "max") $(".window").classList.toggle("max");
      else {
        if (action === "min") $(".window").classList.add("min");
        window.setTimeout(() => (window.location.hash = ""), action === "min" && !reducedMotion.matches ? 260 : 0);
      }
    });
  }

  // ------------------------------------------------------------ routes

  let shelfScroll = null;

  // Every view has its own address, so the phone's back gesture closes it.
  function route() {
    const hash = window.location.hash.slice(1);
    const room = $(".room");
    const win = $(".window");
    const rows = $(".room-rows");
    if (!room.hidden) shelfScroll = rows.scrollTop; // remember where the visitor was before a book opens
    room.hidden = !(direction === "a" && hash === "shelf");
    if (!room.hidden && !room.dataset.ready) buildRoom();
    if (!room.hidden) rows.scrollTop = shelfScroll ?? rows.scrollHeight; // first visit: newest at the bottom, in view
    win.hidden = hash !== "repos";
    win.classList.remove("min");
    if (hash.startsWith("book/")) openBook(hash.slice(5));
    else closeBook();
    document.body.classList.toggle("deep", hash !== "");
    window.protoField?.dim(hash === "" ? 1 : 0.35);
  }

  function setup() {
    buildColumn();
    buildWindow();
    $(".proto-tag").textContent = `Prototype  ${direction.toUpperCase()}`;
    document.querySelectorAll("[data-close]").forEach((button) =>
      button.addEventListener("click", () => {
        const hash = window.location.hash;
        window.location.hash = hash.startsWith("#book/") && direction === "a" ? "shelf" : "";
      })
    );
    document.querySelectorAll("[data-step]").forEach((button) =>
      button.addEventListener("click", () => {
        const next = books[(openIndex + Number(button.dataset.step) + books.length) % books.length];
        window.location.replace("#book/" + next.id);
      })
    );
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !window.location.hash) return;
      if (!$(".book").hidden) $(".book .close").click();
      else window.location.hash = "";
    });
    window.addEventListener("hashchange", route);
    route();
  }

  if (document.fonts && document.fonts.load) {
    document.fonts.load('16px "Source Serif 4 Display"').finally(setup);
  } else setup();
})();
