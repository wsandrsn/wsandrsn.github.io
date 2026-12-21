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
| Art style, colors, composition | `config/site.toml` → `[art]`. With `seed = "data"` (the default) the composition comes from the books you've read and your repos, so it changes when you finish a book; put a number there to freeze one |
| Your bio | `content/bio.md`, in your own words |

Visitors can also switch the art style, the colors and the motion with the buttons at the bottom of the page. Their choice is remembered in their own browser only.

## The art

`static/js/art.js` draws everything in code; no images are involved. It splits the window into a grid of character cells, plots a scene into it (blueprint geometry, circuit traces, thorned spires, a sunburst and a drifting texture field), and a small WebGL shader turns each cell into a character or a dot every frame. Live effects: current running along the circuits, sparks on the spire tips, glitch tears with color fringing, a scanner sweep, and a lens that scrambles characters around the cursor. Clicking empty space sends a burst through the circuits.

On top of the art, `static/js/float.js` scatters your links (as simple icons with a label) and a set of original line drawings (`static/img/float/`) at random spots on every visit, and lets them drift. Tiles hold still under a finger or mouse so they're easy to tap. To add a drawing, drop another SVG file into that folder; to remove one, delete it.

It's built to be considerate:

- The real content is plain HTML on top, so the page works with JavaScript off.
- If someone's device asks for reduced motion, the art shows one still frame. Anyone can pause it with the **motion** button.
- It pauses when the tab isn't visible and caps itself at about 30 frames a second.
- If a device can't run WebGL, it falls back to a still frame drawn with plain text.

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
static/js/art.js        the moving ASCII art
static/js/float.js      the floating links and drawings
static/img/             the drawings and link icons (original SVGs)
static/js/spotify.js    loads Spotify's player only after a click
static/js/shelf/        the read shelf and the open book (plain ES modules)
static/fonts/           the one self-hosted serif, with its license
scripts/                build.py and the fetch scripts (Python)
scripts/shelf.py        the shelf timeline, the data seed and the blueprint numbers
scripts/spines.py       spine colors, read from the covers with Pillow
data/                   data the fetch scripts saved (automatic)
tests/                  tests, plus sample data
.github/workflows/      the automation
```

`ARCHITECTURE.md` shows how the pieces connect, and `LEARNING.md` walks through the Python code for anyone learning it.
