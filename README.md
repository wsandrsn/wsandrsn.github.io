# Wesley's hub

The code behind **https://wsandrsn.github.io**: one page that pulls together GitHub, Goodreads and Spotify, over a moving ASCII art layer.

## How it works

Every 6 hours, and whenever you commit a change, GitHub runs the **Build and deploy** workflow (`.github/workflows/deploy.yml`):

1. Python scripts fetch fresh data: your public GitHub repos, covers for your books, and the names and covers of your Spotify links. Anything new is saved in `data/`. (Your books themselves come from a Goodreads export, below.)
2. `scripts/build.py` fills in the page templates with that data and writes the finished site to `dist/`.
3. GitHub Pages publishes `dist/`.

If one source has a bad day, the site keeps the last good data and carries on.

## Changing things

Almost everything you'd change lives in two files. Edit them right on GitHub: open the file, click the pencil icon, make the change, then click **Commit changes**. The site updates about a minute later.

| To change | Edit |
| --- | --- |
| Your name, tab title, description | `config/site.toml` → `[site]` |
| Your links (they float around as icons) | `config/site.toml` → `[links]` |
| Turn on or update **Reading** | export your library on Goodreads (My Books, then Import and export, then Export Library), then run `python scripts/import_goodreads.py goodreads_library_export.csv` and commit `data/goodreads.json`. Or send the file to Claude or Devin. Only titles, authors, pages, dates, ratings and shelves are kept; reviews and private notes never leave the file |
| Turn on **Listening** | add Spotify playlist, album or track links to `[spotify] playlists` |
| Hide a repo or a book | the `hide` lists in `[github]` and `[goodreads]` |
| The loading emblem under the cards (a placeholder for what you're building) | `config/site.toml` → `[building]`: `url` is where a tap goes (your Roblox profile now; point it at a game once one is playable, or leave it empty so the emblem links nowhere), and `label` is read only by screen readers. The emblem shows no name. Delete the whole `[building]` table to remove it. The **Building** card itself still appears only once you have public repos |
| Art style, colors, composition | `config/site.toml` → `[art]`. With `seed = "data"` (the default) the composition comes from the books you've read and your repos, so it changes when you finish a book; put a number there to freeze one |
| Your bio | `content/bio.md`, in your own words |

Visitors can also switch the art style, the colors and the motion with the buttons at the bottom of the page. Their choice is remembered in their own browser only.

## The art

`static/js/art.js` draws the background in code. It splits the window into a grid of character cells, plots a scene seeded from your read books and repos (blueprint geometry with real counts, circuit traces and a drifting texture field), and runs a small WebGL shader that turns each cell into a character or a dot. Live effects: current running along the circuits, glitch tears with color fringing, a scanner sweep, and a lens that scrambles characters around the pointer. When a book opens from the shelf, the field re-forms into its cover with a short tear transition, then dissolves back into the blueprint when it closes.

On top of the field, `static/js/tracker.js` runs a blob-tracking layer (ported from `Abhishekjawahar/Blobtracker`, MIT) that draws tracking boxes, IDs, trails and coordinates over whatever moves on the page and under your finger. An opt-in camera toggle at the bottom right lets visitors track live motion on their own device (nothing is recorded, saved or uploaded); if a browser refuses the camera, such as Instagram's in-app browser, it fails quietly with a clear label.

`static/js/float.js` bounces the circuit drawing (`static/img/float/circuit.svg`) around the screen like an old DVD screensaver: a straight line at a steady speed, behind the cards so it never covers text. Each bounce shifts its ink to another of the page's tones, and a clean corner hit makes it flare. It holds still under a finger or mouse so it's easy to tap. Any other SVG dropped into that folder bounces the same way; delete a file to remove it. `static/js/loading.js` runs the loading emblem under the cards. Multi-item sections (`repos.dir` and `playlists.dir`) open in retro windows managed by `static/js/windows.js`.

It's built to be considerate on a phone:

- First load stays under 250 KB uncompressed before covers; book covers and playlist thumbs are lazy-loaded only when needed.
- The real content is plain HTML on top, so links, finished books and repo lists still show with JavaScript off.
- If someone's device asks for reduced motion, the art shows one still frame, cover swaps happen instantly, and animations stop. Anyone can pause motion with the **motion** button.
- Every animation loop pauses when the page is hidden or backgrounded (`visibilitychange` and `pagehide`), and WebGL resolution is capped (at most 1.5x pixel ratio and 1.6M pixels) at about 30 frames a second.
- If a device can't run WebGL, it falls back to a still frame drawn with plain 2D canvas text.
- Tap targets are at least 44 px, layouts use `100dvh` with all four safe-area insets, and nothing depends on hover.

## The shelf

The Reading card holds every book you've finished as a 3D shelf, oldest to newest, opened on the most recent one. Swipe, drag, scroll sideways, use the arrow keys or tap the arrows to move along; tap a spine to bring it forward, and tap the book facing you to open it. Past the last book it comes round to the first.

- A book's "finished" date is its Goodreads date read, or the date you added it when there isn't one.
- Spines and covers are printed in the page's current ink, so the **ink** button changes the whole shelf. The cover shows its real colors once the book is open.
- `static/js/shelf/shelf.js` moves the books, `ink.js` colors them, `reader.js` and `book3d.js` are the open book, and `main.js` ties them together.
- Only the books in view (and a few to spare) exist on the page, covers load one at a time as they come near, and moving changes only `transform` and `opacity`.

## Run it on your computer

```bash
python -m venv .venv
source .venv/bin/activate             # on Windows: .venv\Scripts\activate
pip install -r requirements.txt
python scripts/fetch_github.py         # optional: fetch fresh data
python scripts/build.py
python -m http.server -d dist          # then open http://localhost:8000
```

To see every section filled in with sample data: `python scripts/build.py --data tests/fixtures/sample-data`.

Run the tests with `python -m pytest`.

## If something stops

- **The page stopped updating.** GitHub switches off scheduled workflows in public repos after 60 days without activity. `scripts/heartbeat.py` prevents that, but if it ever happens: open the **Actions** tab, pick **Build and deploy**, click **Enable workflow**, then **Run workflow**.
- **Reading is empty or old.** Goodreads retired its RSS feeds in November 2026, so new books only appear after a fresh export (see the table above). Covers fill in over the next few runs.
- **A run failed.** Open the **Actions** tab and click the red run. The step with the red X says what went wrong.

## What's where

```
config/site.toml        every setting you'd normally change
content/bio.md          your bio, in your own words
design/VISION.md        the design direction, in your words
templates/              the page templates (Jinja2)
static/css/site.css     the styles
static/js/art.js        the moving ASCII art and cover morph
static/js/tracker.js    the blob-tracking overlay and opt-in camera toggle
static/js/float.js      the bouncing circuit drawing
static/js/loading.js    the loading emblem under the cards
static/js/windows.js    the retro windows (repos.dir, playlists.dir)
static/img/             the drawings and pixel-art icons (original SVGs)
static/js/spotify.js    loads Spotify's player only after a click
static/js/shelf/        the 3D shelf and the open book (plain ES modules)
static/fonts/           the one self-hosted serif, with its license
THIRD_PARTY_NOTICES.md  licenses and credits for ported shelf and tracker code
scripts/                build.py and the fetch scripts (Python)
scripts/shelf.py        the shelf timeline, the data seed and the blueprint numbers
scripts/spines.py       spine colors, read from the covers with Pillow
data/                   data the fetch scripts saved (automatic)
tests/                  tests, plus sample data
.github/workflows/      the automation
```

`ARCHITECTURE.md` shows how the pieces connect, and `LEARNING.md` walks through the Python code for anyone learning it.
