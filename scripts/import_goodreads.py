"""Turn a Goodreads library export into data/goodreads.json.

Goodreads retired its RSS feeds in November 2026, so the site can't read your
shelves by itself anymore. Instead:

1. On goodreads.com go to My Books > Import and export and click
   "Export Library". A link to goodreads_library_export.csv appears.
2. Run:  python scripts/import_goodreads.py path/to/goodreads_library_export.csv
3. Commit data/goodreads.json. The next deploy adds the covers.

The export holds everything on your account, including reviews and private
notes. This script keeps only public facts about each book (title, author,
pages, dates, your star rating and your shelves) and leaves out the to-read
shelf.
"""

from __future__ import annotations

import csv
import io
import re
import sys
from pathlib import Path
from typing import Any

from common import DATA_DIR, load_config, load_json, save_if_changed

OUTPUT = DATA_DIR / "goodreads.json"
SHELF_KEYS = {"currently-reading": "currently_reading", "read": "read"}  # Goodreads shelf: key in the JSON
BUILT_IN_SHELVES = {"read", "currently-reading", "to-read"}


def clean_isbn(value: str) -> str:
    """Goodreads writes ISBNs like ="0451524934" so spreadsheets keep the zeros. Keep the digits (and a final X)."""
    return "".join(char for char in (value or "").upper() if char.isdigit() or char == "X")


def to_number(value: str) -> int | float:
    """'4' -> 4, '4.5' -> 4.5 (Goodreads has half stars now), '' -> 0."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0
    return int(number) if number.is_integer() else number


def parse_date(value: str) -> str:
    """'2026/11/02' -> '2026-11-02', or "" if it's empty or not a date."""
    parts = (value or "").strip().split("/")
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        return ""
    year, month, day = (int(part) for part in parts)
    return f"{year:04d}-{month:02d}-{day:02d}"


def shelf_position(row: dict[str, str], shelf: str) -> int:
    """The book's place on its shelf, from a column like 'currently-reading (#5)'.

    Goodreads numbers a shelf in the order books were put on it, so the highest
    number is the one marked most recently.
    """
    match = re.search(re.escape(shelf) + r" \(#(\d+)\)", row.get("Bookshelves with positions") or "")
    return int(match.group(1)) if match else 0


def parse_export(csv_text: str) -> list[dict[str, Any]]:
    """Read the export and return one dictionary per book, with public fields only.

    Reviews, spoilers and private notes are never read, so they can't end up on the page.
    """
    reader = csv.DictReader(io.StringIO(csv_text.lstrip("\ufeff")))
    books = []
    for row in reader:
        book_id = (row.get("Book Id") or "").strip()
        shelf = (row.get("Exclusive Shelf") or "").strip()
        own_shelves = [name.strip() for name in (row.get("Bookshelves") or "").split(",")]
        books.append(
            {
                "id": book_id,
                "title": (row.get("Title") or "").strip(),
                "author": (row.get("Author") or "").strip(),
                "url": f"https://www.goodreads.com/book/show/{book_id}" if book_id else "",
                "isbn": clean_isbn(row.get("ISBN13", "")) or clean_isbn(row.get("ISBN", "")),
                "pages": int(to_number(row.get("Number of Pages", ""))),
                # The original year when Goodreads knows it (it can be negative, like -800 for the Odyssey).
                "year": int(to_number(row.get("Original Publication Year", "")))
                or int(to_number(row.get("Year Published", ""))),
                "binding": (row.get("Binding") or "").strip(),
                "rating": to_number(row.get("My Rating", "")),
                "read_at": parse_date(row.get("Date Read", "")),
                "added_at": parse_date(row.get("Date Added", "")),
                "shelf": shelf,
                "position": shelf_position(row, shelf) if shelf else 0,
                "shelves": [name for name in own_shelves if name and name not in BUILT_IN_SHELVES and name != shelf],
                "cover": "",
            }
        )
    return books


def is_hidden(book: dict[str, Any], hide: list[str]) -> bool:
    """True if the book's title or ID is on the hide list in the config."""
    hidden = {entry.strip().lower() for entry in hide}
    return book["id"].lower() in hidden or book["title"].lower() in hidden


def pick_shelves(books: list[dict[str, Any]], hide: list[str]) -> dict[str, list[dict[str, Any]]]:
    """Split the books into the two shelves the page shows, newest first, leaving out hidden ones.

    Books added on the same day are ordered by their place on the shelf, so the one
    marked most recently comes first.
    """
    shelves: dict[str, list[dict[str, Any]]] = {key: [] for key in SHELF_KEYS.values()}
    for book in books:
        key = SHELF_KEYS.get(book.pop("shelf"))
        if key and not is_hidden(book, hide):
            shelves[key].append(book)
    for books_on_shelf in shelves.values():
        books_on_shelf.sort(key=lambda book: (book["read_at"] or book["added_at"], book.get("position", 0)), reverse=True)
    return shelves


def keep_known_covers(shelves: dict[str, list[dict[str, Any]]], previous: dict[str, Any]) -> None:
    """Re-use covers that earlier runs already downloaded, so a new import doesn't drop them."""
    known = {
        book["id"]: book["cover"]
        for key in SHELF_KEYS.values()
        for book in previous.get(key, [])
        if book.get("id") and book.get("cover")
    }
    for books_on_shelf in shelves.values():
        for book in books_on_shelf:
            book["cover"] = known.get(book["id"], "")


def main(argv: list[str]) -> int:
    if len(argv) != 2 or not Path(argv[1]).is_file():
        print(__doc__)
        return 1
    settings = load_config().get("goodreads", {})
    books = parse_export(Path(argv[1]).read_text(encoding="utf-8-sig"))
    shelves = pick_shelves(books, settings.get("hide", []))
    keep_known_covers(shelves, load_json(OUTPUT, default={}) or {})
    changed = save_if_changed(OUTPUT, shelves)
    print(
        f"Goodreads export: {len(shelves['currently_reading'])} reading, {len(shelves['read'])} read "
        f"({'saved to data/goodreads.json' if changed else 'no changes'})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
