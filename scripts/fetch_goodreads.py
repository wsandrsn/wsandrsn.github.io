"""Add covers to the books in data/goodreads.json.

Goodreads retired its RSS feeds in November 2026, so the list of books now
comes from your Goodreads library export (see scripts/import_goodreads.py).
This script runs in the scheduled workflow. For each book without a cover it
asks Open Library for one (by ISBN, or by title and author when there's no
ISBN) and saves it in media/, so visitors' browsers never contact Goodreads or
Open Library.

Run it with:  python scripts/fetch_goodreads.py
"""

from __future__ import annotations

import hashlib
import re
from typing import Any
from urllib.parse import urlencode

from common import (
    DATA_DIR,
    MEDIA_DIR,
    download,
    http_get,
    load_config,
    load_json,
    prune_media,
    save_if_changed,
    warn,
)

OUTPUT = DATA_DIR / "goodreads.json"
COVER_PREFIX = "cover-"
SHELF_KEYS = ("currently_reading", "read")
COVER_BY_ISBN = "https://covers.openlibrary.org/b/isbn/{isbn}-M.jpg?default=false"
COVER_BY_ID = "https://covers.openlibrary.org/b/id/{cover_id}-M.jpg?default=false"
SEARCH = "https://openlibrary.org/search.json?{query}"
# Open Library limits cover lookups by ISBN to about 100 per 5 minutes, so each run
# looks up at most this many books. Covers it misses are tried again on the next run.
MAX_LOOKUPS_PER_RUN = 40


def is_hidden(book: dict[str, Any], hide: list[str]) -> bool:
    """True if the book's title or ID is on the hide list in the config."""
    hidden = {entry.strip().lower() for entry in hide}
    return book.get("id", "").lower() in hidden or book.get("title", "").lower() in hidden


def cover_filename(book: dict[str, Any]) -> str:
    """A stable file name for a book's cover."""
    key = book.get("id") or hashlib.sha1(book.get("title", "").encode()).hexdigest()[:12]
    return f"{COVER_PREFIX}{key}.jpg"


def search_title(title: str) -> str:
    """'Dune (Dune, #1)' -> 'Dune', and 'Meditations: A New Translation' -> 'Meditations'.

    Series numbers and subtitles make Open Library's search miss.
    """
    title = re.sub(r"\s*\([^)]*#[^)]*\)\s*$", "", title)
    return title.split(":")[0].strip()


def cover_id_from_search(book: dict[str, Any]) -> str | None:
    """Ask Open Library's search for the book's cover number, by title and author."""
    query = urlencode({"title": search_title(book["title"]), "author": book["author"], "fields": "cover_i", "limit": 1})
    try:
        docs = http_get(SEARCH.format(query=query)).json().get("docs", [])
    except Exception as error:  # Open Library down, odd answer...
        warn(f"Open Library search failed for {book['title']}: {error}")
        return None
    return str(docs[0]["cover_i"]) if docs and docs[0].get("cover_i") else None


def find_cover(book: dict[str, Any], name: str) -> bool:
    """Save a cover for the book as media/<name>: by ISBN first, then by a title search."""
    destination = MEDIA_DIR / name
    if book.get("isbn") and download(COVER_BY_ISBN.format(isbn=book["isbn"]), destination):
        return True
    cover_id = cover_id_from_search(book)
    return bool(cover_id) and download(COVER_BY_ID.format(cover_id=cover_id), destination)


def attach_covers(books: list[dict[str, Any]], lookups_left: int) -> tuple[set[str], int]:
    """Point each book at its cover in media/, downloading the missing ones while lookups last.

    Returns the cover file names in use and how many lookups are left.
    """
    used = set()
    for book in books:
        name = cover_filename(book)
        if not (MEDIA_DIR / name).exists():
            if lookups_left <= 0 or book.get("cover_missing"):
                book["cover"] = ""
                continue
            lookups_left -= 1
            if not find_cover(book, name):
                book["cover"] = ""
                book["cover_missing"] = True  # don't ask again until the next import
                continue
        book["cover"] = f"media/{name}"
        book.pop("cover_missing", None)
        used.add(name)
    return used, lookups_left


def main() -> None:
    data = load_json(OUTPUT, default=None)
    if not data:
        print("Goodreads: no data/goodreads.json yet, so the Reading section is off. See scripts/import_goodreads.py.")
        prune_media(COVER_PREFIX, keep=set())
        return

    hide = load_config().get("goodreads", {}).get("hide", [])
    lookups_left = MAX_LOOKUPS_PER_RUN
    used: set[str] = set()
    shelves = {}
    for key in SHELF_KEYS:
        books = [book for book in data.get(key, []) if not is_hidden(book, hide)]
        names, lookups_left = attach_covers(books, lookups_left)
        used |= names
        shelves[key] = books

    prune_media(COVER_PREFIX, keep=used)
    changed = save_if_changed(OUTPUT, shelves)
    covered = sum(1 for key in SHELF_KEYS for book in shelves[key] if book["cover"])
    total = sum(len(shelves[key]) for key in SHELF_KEYS)
    print(f"Goodreads: {covered} of {total} books have covers ({'saved' if changed else 'no changes'}).")


if __name__ == "__main__":
    main()
