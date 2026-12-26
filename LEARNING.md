# A guided tour of the Python

This site's Python is written to be read. Here's the order to read it in, and the ideas each file shows off. Every file has comments explaining the why.

## 1. `scripts/common.py`: the shared toolbox

Read this first, since every other script imports from it.

- **`pathlib.Path`** builds file paths that work on any computer. `ROOT / "config" / "site.toml"` joins folders with `/`.
- **`load_config()`** opens the TOML settings file with the standard library's `tomllib` and returns a **dictionary** (key → value pairs).
- **`load_json()` / `save_json()`** turn files into Python data and back. `load_json` shows a **`try` / `except`** block: if the file is missing or broken, it returns a default instead of crashing.
- **`save_if_changed()`** shows a **dictionary comprehension**: `{key: value for key, value in old.items() if key != "fetched_at"}` copies a dictionary while leaving one key out.
- **`http_get()`** uses the `requests` library to download a web page. `raise_for_status()` turns errors like 404 into exceptions.

## 2. `scripts/fetch_github.py`: lists and filtering

- **`fetch_repos()`** calls GitHub's API and gets back a **list of dictionaries**, one per repo.
- **`pick_repos()`** is the heart: a `for` loop with `continue` to skip repos, `.append()` to keep the rest, `.sort(key=..., reverse=True)` to put the newest first, and **slicing** (`keep[:limit]`) to keep only the first few.
- **`main()`** wraps the network call in `try` / `except Exception` so a bad night never breaks the site.
- `if __name__ == "__main__":` means "run `main()` only when this file is run directly", which lets the tests import the file without running it.

## 3. `scripts/import_goodreads.py` and `scripts/fetch_goodreads.py`: files, rows and covers

Goodreads retired its RSS feeds in November 2026, so your books come from the library export Goodreads gives you (a CSV file: one book per line, values separated by commas).

- **`csv.DictReader`** reads each line into a dictionary keyed by the column names, so `row["Title"]` is the title. You never touch the commas yourself.
- **Leaving things out on purpose**: the export also holds your reviews and private notes. `parse_export()` simply never reads those columns, which is the safest way to keep them off a public page.
- **Cleaning values**: `clean_isbn()` keeps only digits from `="0812968255"`, `to_number()` turns `"4.5"` into `4.5` (half stars), and `parse_date()` turns `2026/11/02` into `2026-11-02`.
- **`try` / `except`**: `to_number()` tries `float(value)` and returns `0` if the text isn't a number, instead of crashing.
- **A budget**: `fetch_goodreads.py` asks Open Library for at most `MAX_LOOKUPS_PER_RUN` covers per run, because Open Library limits how often one computer can ask. Whatever it misses, it tries on the next run.
- **Sets** (`set()`) keep track of which cover files are in use, so old ones can be deleted.

## 4. `scripts/fetch_spotify.py`: building one pattern from many

- The regular expression is assembled with `"|".join(KINDS)`, which turns the tuple `("playlist", "album", ...)` into `playlist|album|...` ("any of these").
- **Tuples** like `(kind, item_id)` return two values at once; `kind, item_id = parsed` unpacks them.

## 5. `scripts/heartbeat.py`: running another program

- **`subprocess.check_output()`** runs `git log` and reads what it prints, which is how the script learns when the last commit happened.

## 6. `scripts/build.py`: putting it all together

- **`render_bio()`** shows why `html.escape()` matters: anything typed into the bio shows as text and can never break the page.
- **Jinja2 templates** (`templates/*.html.j2`) are HTML with blanks: `{{ site.name }}` fills in a value, and `{% for repo in repos %}` repeats a block.
- **Functions as values**: `env.filters["stars"] = stars` hands the `stars` function to the templates, and `lambda` makes a tiny function inline.
- **`argparse`** reads command-line options like `--data tests/fixtures/sample-data`.

## 7. `scripts/spines.py` and `scripts/shelf.py`: the data behind the shelf and the field

These two files turn your books and repos into things the page can draw. They run inside `build.py`, so nothing here happens in a visitor's browser.

- **Pillow** (`from PIL import Image`) opens each cover in `data/media/`, shrinks it to 48 x 72 pixels, and boils it down to 6 colors with `quantize()`. `cover_color()` picks the most common one that isn't paper white or pure black. Doing this once at build time means phones never download covers just to color a spine.
- **Direction B, one ink**: `one_ink_tone()` keeps only how light the cover is and says it in the site's bone and near-black. `mix()` is the whole trick: a color part of the way from one color to another.
- **Readable on purpose**: `contrast()` is the WCAG contrast formula. `readable_pair()` picks bone or near-black lettering for each spine, and if a middle gray can't reach 4.5:1 with either, it nudges the spine darker or lighter with a `while` loop until it can. A test checks every gray from black to bone.
- **`try` / `except OSError`**: a broken cover file gets the plain cloth spine instead of stopping the build.
- **A stable hash**: `fnv1a()` turns text into a 32 bit number with a loop over bytes, `^` (XOR) and `&` (to stay within 32 bits). Python's own `hash()` changes every time Python starts, so it can't be used here. `data_seed()` sorts your book IDs and repo names first, so only *which* books and repos there are matters, not the order the feeds list them in.
- **The seed in use**: with `seed = "data"` in `[art]`, `build.py` puts that number on the page as `data-field-seed`, and `art.js` uses it to draw the field. Finish a book and the field redraws itself. Set a number instead to freeze one composition.
- **A timeline**: `shelf_books()` sorts the whole read shelf by date read, oldest first. Goodreads only has a date read when you entered one, so `shelf_date()` falls back to the date you added the book, and says which kind of date it used. `sort(key=lambda entry: (date, title, id))` sorts by a **tuple**: by date, and by title when two dates are the same.
- **Honest numbers**: `blueprint_numbers()` counts books read, repos, and pages read this year. A book only counts toward this year's pages if it has a date read in this year; nothing is guessed.
- **`shelf.json`**: `build.py` writes the whole shelf to `dist/shelf.json` with `json.dumps()`, ready for the shelf view to load when it opens.

`fetch_goodreads.py` also changed: a book Open Library has no cover for gets a `cover_tried` date and is asked about again a week later (`due_for_lookup()` subtracts two `date`s to count days), and the title search now looks at the first 5 results for one with the same title (`same_title()`) and a cover.

## 8. `static/js/shelf/`: the shelf in the browser

The first JavaScript here written as **ES modules**: each file `export`s its functions and `import`s what it needs from the others, and the page loads only `main.js` with `<script type="module">`. Modules run after the page is parsed, in strict mode, with their own scope, so nothing leaks into the rest of the page.

- **`model.js`**: what a book looks like on the shelf. `spineThickness()` and `spineHeight()` are small pure functions (same input, same output), ported from aloglu/bookshelf. `coverOf()` keeps one **Promise** per book in a `Map`, so each cover is loaded once however often it's asked for.
- **`shelf.js`**: the 3D shelf. Two numbers run it: `pos` (where the shelf is, counted in books) and `goal` (where it is going). `tick()` is a **spring**: each frame it pulls `pos` toward `goal` and slows it down a little. `poseAt()` turns the distance from the middle into an angle, and `put()` writes that as a CSS `transform`. `mod()` wraps the count around, which is all a ring is. `takeSet()` is an **object pool**: it reuses the parts of a book that went out of view instead of making new ones.
- **`ink.js`**: prints a cover in one ink. It reads the pixels with `getImageData()`, keeps how light each one is, counts them in a **histogram** to find the darkest and lightest, and looks up the matching tone in a table of 256.
- **`reader.js`**: the open book is a native `<dialog>`. `showModal()` makes the rest of the page unreachable until it closes; the code moves focus in, and back to the shelf on the way out. `element.animate()` (the Web Animations API) flies the book out of its front on the shelf, `await animation.finished` waits for it to land, and `window.hubField.showCover()` re-forms the WebGL field behind `.glyph-slot` into the book's cover.
- **`main.js`**: the address is the state. `history.pushState()` adds `#book/<id>` when the picked book is tapped, so the phone's back gesture fires `popstate`, and the book closes. Every change is handled in turn on a Promise chain (`queue = queue.then(...)`), so a fast tap during a flight can't leave the dialog and the address disagreeing.

On the Python side, `build.py` gained `folder_version()` (one hash for all the modules) and `version_imports()`, which uses a regular expression with **groups** (`(...)`) to rewrite `from "./model.js"` into `from "./model.js?v=..."` in the built copies.

## 9. `tracker.js`, `windows.js` and phone polish

- **`static/js/tracker.js`**: compares consecutive frames of the ASCII grid (`motionMask()`), widens moving cells (`dilate()`), groups connected cells with a breadth-first flood fill (`findBlobs()`), and matches boxes to the closest previous centroid (`matchBlobs()`) so each moving object keeps an ID and a trail. When a visitor taps the camera button, `cameraOn()` wraps `navigator.mediaDevices.getUserMedia()` in `try` / `catch` and maps permission or device errors (`NotAllowedError`, `NotFoundError`, missing `mediaDevices`) into plain labels (`camera blocked`, `no camera`, `camera unavailable`) instead of throwing.
- **`static/js/windows.js`**: drives the `<dialog class="window">` elements (`repos.dir` and `playlists.dir`) with the same URL-hash pattern as the shelf (`#repos`, `#playlists`), so Escape and Back close them. Minimize measures both the dialog and its card icon with `getBoundingClientRect()` and shrinks one into the other.
- **Phone performance and WebKit details**: `art.js` caps the WebGL backing buffer at `1.5` device pixel ratio and `1,600,000` pixels so high-DPI phones don't overheat, and `art.js`, `float.js` and `tracker.js` all pause on both `visibilitychange` and `pagehide`. In `static/css/site.css`, `100dvh` handles iOS browser bars, `env(safe-area-inset-*)` respects notches and home indicators, interactive controls stay at least `44px` tall, and `@media (hover: hover) and (pointer: fine)` keeps hover styles from sticking after a touch tap.

## 10. `tests/`: checking your work

- Every function named `test_...` is run by **pytest**. `assert` means "this must be true".
- `tmp_path` is a fresh, empty folder pytest gives each test, so builds in tests never touch the real `dist/`.
- `monkeypatch.setattr(...)` swaps something out just for one test, like pointing the covers folder somewhere temporary.

Try it: change something small (say, `stars()` in `build.py`), run `python -m pytest`, and watch a test catch it.
