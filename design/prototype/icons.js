/*
  icons.js: original pixel-art file icons for the prototype, drawn in code on
  a 24 x 24 grid and turned into crisp SVG. Nothing is traced from a reference.

  Each icon is a list of drawing steps on a grid of color letters:
    o outline   p pink   l light pink   v violet   d deep violet
    c cyan      w white  . empty
  Direction A paints the letters in pinks, violets and cyan.
  Direction B says everything in the site's one bone ink, with a checker
  dither standing in for the middle tones, like a 1-bit screen.
*/
(() => {
  "use strict";

  const SIZE = 24;

  const COLORS_A = { o: "#c9b8ff", p: "#ff7ac6", l: "#ffc6e6", v: "#8f5cff", d: "#3b1d7a", c: "#6ff3ff", w: "#fff6fb" };
  const BONE = "#e9e4d4";
  // For direction B: "full" is solid bone, "half" a checker, "none" leaves black.
  const TONES_B = { o: "full", p: "half", l: "full", v: "quarter", d: "none", c: "full", w: "full" };

  function blankGrid() {
    return Array.from({ length: SIZE }, () => Array(SIZE).fill("."));
  }

  function rect(grid, x, y, w, h, color) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (grid[j] && i >= 0 && i < SIZE) grid[j][i] = color;
  }

  // A filled box with a one-pixel outline: the basic shape of almost every icon.
  function box(grid, x, y, w, h, fill) {
    rect(grid, x, y, w, h, "o");
    rect(grid, x + 1, y + 1, w - 2, h - 2, fill);
  }

  function dot(grid, x, y, color) {
    if (grid[y] && x >= 0 && x < SIZE) grid[y][x] = color;
  }

  // The little curved arrow that old desktops put on shortcuts. Here it marks links.
  function shortcut(grid) {
    box(grid, 0, 16, 8, 8, "w");
    [[2, 21], [3, 20], [4, 19], [3, 18], [4, 18], [5, 18], [5, 19], [5, 20]].forEach(([x, y]) => dot(grid, x, y, "o"));
  }

  const DRAW = {
    shelf(g) {
      box(g, 3, 6, 5, 14, "p");
      rect(g, 4, 8, 3, 1, "l");
      rect(g, 4, 16, 3, 1, "l");
      box(g, 8, 3, 4, 17, "v");
      rect(g, 9, 5, 2, 1, "c");
      box(g, 12, 8, 5, 12, "c");
      rect(g, 13, 10, 3, 1, "w");
      // a book leaning on the others
      for (let k = 0; k < 13; k++) {
        const x = 17 + Math.floor(k / 4);
        rect(g, x, 19 - k, 3, 1, k === 0 || k === 12 ? "o" : "l");
        dot(g, x, 19 - k, "o");
        dot(g, x + 2, 19 - k, "o");
      }
      box(g, 1, 20, 22, 3, "d");
    },
    folder(g) {
      box(g, 2, 4, 9, 4, "v");
      box(g, 2, 6, 20, 15, "v");
      box(g, 2, 9, 20, 12, "l");
      // a pair of brackets on the flap: this folder holds code
      [[9, 12], [8, 13], [7, 14], [8, 15], [9, 16], [15, 12], [16, 13], [17, 14], [16, 15], [15, 16]].forEach(([x, y]) => dot(g, x, y, "d"));
      [[13, 11], [13, 12], [12, 13], [12, 14], [12, 15], [11, 16], [11, 17]].forEach(([x, y]) => dot(g, x, y, "v"));
    },
    book(g) {
      box(g, 1, 5, 11, 15, "w");
      box(g, 12, 5, 11, 15, "w");
      rect(g, 11, 4, 2, 17, "v");
      for (let y = 8; y <= 16; y += 2) {
        rect(g, 3, y, 7, 1, "p");
        rect(g, 14, y, y === 16 ? 4 : 7, 1, "p");
      }
      rect(g, 1, 20, 22, 1, "d");
      shortcut(g);
    },
    tape(g) {
      box(g, 1, 5, 22, 15, "p");
      box(g, 3, 7, 18, 5, "l");
      box(g, 7, 12, 10, 5, "d");
      [[9, 14], [14, 14]].forEach(([x, y]) => {
        rect(g, x, y - 1, 2, 3, "c");
        rect(g, x - 1, y, 4, 1, "c");
      });
      rect(g, 4, 18, 16, 1, "v");
      shortcut(g);
    },
  };

  function paint(grid, letter, x, y, direction) {
    if (letter === ".") return null;
    if (direction === "a") return COLORS_A[letter];
    const tone = TONES_B[letter];
    if (tone === "full") return BONE;
    if (tone === "half") return (x + y) % 2 === 0 ? BONE : null;
    if (tone === "quarter") return x % 2 === 0 && y % 2 === 0 ? BONE : null;
    return null;
  }

  // Turns the grid into one SVG, joining runs of the same color into one rect.
  function toSvg(grid, direction) {
    const parts = [];
    for (let y = 0; y < SIZE; y++) {
      let x = 0;
      while (x < SIZE) {
        const color = paint(grid, grid[y][x], x, y, direction);
        let run = 1;
        while (color && direction === "a" && x + run < SIZE && paint(grid, grid[y][x + run], x + run, y, direction) === color) run++;
        if (color) parts.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${color}"/>`);
        x += run;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges" aria-hidden="true">${parts.join("")}</svg>`;
  }

  // Small 12 x 12 glyphs for the round link icons and the camera toggle. "#" is ink.
  const GLYPHS = {
    code: [
      "............",
      ".......#....",
      "...#...##...",
      "..#...#..#..",
      ".#....#...#.",
      "#.....#....#",
      "#....#.....#",
      ".#...#....#.",
      "..#..#...#..",
      "...##...#...",
      "....#.......",
      "............",
    ],
    book: [
      "............",
      ".####..####.",
      "#....##....#",
      "#.##.##.##.#",
      "#....##....#",
      "#.##.##.##.#",
      "#....##....#",
      "#.##.##.##.#",
      "#....##....#",
      ".####..####.",
      ".....##.....",
      "............",
    ],
    tape: [
      "............",
      "............",
      "############",
      "#..........#",
      "#.##....##.#",
      "#.##....##.#",
      "#..........#",
      "#..######..#",
      "#.#......#.#",
      "############",
      "............",
      "............",
    ],
    eye: [
      "............",
      "............",
      "............",
      "...######...",
      ".##......##.",
      "#....##....#",
      "#...####...#",
      "#....##....#",
      ".##......##.",
      "...######...",
      "............",
      "............",
    ],
  };

  window.pixelGlyph = (name, color) => {
    const rows = GLYPHS[name];
    const parts = [];
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== "#") continue;
        let run = 1;
        while (row[x + run] === "#") run++;
        parts.push(`<rect x="${x}" y="${y}" width="${run}" height="1"/>`);
        x += run - 1;
      }
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" shape-rendering="crispEdges" fill="${color}" aria-hidden="true">${parts.join("")}</svg>`;
  };

  window.pixelIcon = (name, direction) => {
    const grid = blankGrid();
    DRAW[name](grid);
    return toSvg(grid, direction);
  };
})();
