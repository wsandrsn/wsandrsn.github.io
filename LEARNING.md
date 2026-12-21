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

## 7. `tests/`: checking your work

- Every function named `test_...` is run by **pytest**. `assert` means "this must be true".
- `tmp_path` is a fresh, empty folder pytest gives each test, so builds in tests never touch the real `dist/`.
- `monkeypatch.setattr(...)` swaps something out just for one test, like pointing the covers folder somewhere temporary.

Try it: change something small (say, `stars()` in `build.py`), run `python -m pytest`, and watch a test catch it.
