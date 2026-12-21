"""The shelf, the data seed and the blueprint numbers, all worked out at build time.

- `shelf_books()` lays the whole read shelf out as a timeline, oldest on the
  left, each book with its spine colors (see spines.py).
- `data_seed()` turns the books Wesley has read and the repos he has made into
  one number. The ASCII field uses it as its random seed, so the composition
  is his alone and redraws itself when he finishes a book or starts a repo.
- `blueprint_numbers()` counts the real numbers the blueprint labels show.
"""

from __future__ import annotations

import tomllib
from pathlib import Path
from typing import Any

from spines import spine_colors

# Kept from each book for the shelf. Ratings and Wesley's own shelf names stay out for now.
SHELF_FIELDS = ("id", "title", "author", "url", "pages", "year", "binding", "cover")


def load_summaries(path: Path) -> dict[str, dict[str, str]]:
    """Read optional content/summaries.toml, keyed by Goodreads book ID as a string.

    Each table may have `summary` and an optional `note`. Empty or whitespace-only
    values are omitted so templates and JSON stay clean; the ID key is still kept
    so tests can flag IDs that do not match any of Wesley's books.
    """
    if not path.is_file():
        return {}
    raw = tomllib.loads(path.read_text(encoding="utf-8"))
    out: dict[str, dict[str, str]] = {}
    for book_id, table in raw.items():
        if not isinstance(table, dict):
            continue
        entry: dict[str, str] = {}
        for field in ("summary", "note"):
            value = str(table.get(field) or "").strip()
            if value:
                entry[field] = value
        out[str(book_id)] = entry
    return out


def unknown_summary_ids(summaries: dict[str, Any], books: list[dict[str, Any]]) -> list[str]:
    """Return sorted summary IDs that do not belong to any book in `books`."""
    known = {str(book.get("id", "")) for book in books if book.get("id") is not None}
    return sorted(set(summaries.keys()) - known)


def apply_summary(entry: dict[str, Any], summaries: dict[str, dict[str, str]] | None) -> dict[str, Any]:
    """Attach non-empty `summary` and `note` from `summaries` onto a book dict."""
    if not summaries:
        return entry
    extra = summaries.get(str(entry.get("id", "")))
    if not extra:
        return entry
    for field in ("summary", "note"):
        value = (extra.get(field) or "").strip()
        if value:
            entry[field] = value
    return entry


def fnv1a(text: str) -> int:
    """A small, stable 32 bit hash (FNV-1a): the same text always gives the same number.

    Python's built-in hash() changes every time Python starts, so it can't be
    used for something that has to stay the same between builds.
    """
    value = 2166136261
    for byte in text.encode("utf-8"):
        value = ((value ^ byte) * 16777619) & 0xFFFFFFFF  # & keeps it within 32 bits
    return value


def data_seed(book_ids: list[str], repo_names: list[str]) -> int:
    """One number that changes whenever a book is read or a repo appears.

    The lists are sorted first, so the order the feeds happen to list things in
    doesn't matter: only which books and repos there are.
    """
    return fnv1a("\n".join(sorted(book_ids) + ["--"] + sorted(repo_names)))


def shelf_date(book: dict[str, Any]) -> tuple[str, str]:
    """When a book joined the timeline, and which kind of date that is.

    Goodreads only has a "date read" when Wesley entered one, so the date he
    added the book stands in for it otherwise.
    """
    if book.get("read_at"):
        return book["read_at"], "read"
    return book.get("added_at", ""), "added"


def book_entry(
    book: dict[str, Any],
    data_dir: Path,
    summaries: dict[str, dict[str, str]] | None = None,
    date_kind_override: str | None = None,
) -> dict[str, Any]:
    """Build one shelf/reader entry with spine colors and optional summary/note."""
    entry = {field: book.get(field, "") for field in SHELF_FIELDS}
    date, date_kind = shelf_date(book)
    entry["date"] = date
    entry["date_kind"] = date_kind_override or date_kind
    cover = data_dir / book["cover"] if book.get("cover") else None
    entry["spine"] = spine_colors(cover)
    return apply_summary(entry, summaries)


def shelf_books(
    read: list[dict[str, Any]],
    data_dir: Path,
    summaries: dict[str, dict[str, str]] | None = None,
) -> list[dict[str, Any]]:
    """The whole read shelf as a timeline, oldest first, each book with its spine colors.

    `data_dir` is where the covers live (a book's "cover" is like "media/cover-1.jpg").
    """
    shelf = [book_entry(book, data_dir, summaries) for book in read]
    # Same-day books (a whole batch added at once) fall back to title order, so the shelf never shuffles.
    shelf.sort(key=lambda entry: (entry["date"], entry["title"].lower(), entry["id"]))
    return shelf


def reading_books(
    reading: list[dict[str, Any]],
    data_dir: Path,
    summaries: dict[str, dict[str, str]] | None = None,
) -> list[dict[str, Any]]:
    """Currently reading books prepared for the 3D book viewer, in their original order."""
    return [book_entry(book, data_dir, summaries, date_kind_override="reading") for book in reading]


def blueprint_numbers(read: list[dict[str, Any]], repos: list[dict[str, Any]], year: int) -> dict[str, int]:
    """The real numbers the blueprint labels show: books read, repos, and pages read this year.

    Pages only count for books with a "date read" in `year`, so the number never
    guesses: a book without a date read is left out instead of assumed.
    """
    pages_this_year = sum(
        int(book.get("pages") or 0) for book in read if (book.get("read_at") or "").startswith(f"{year}-")
    )
    return {"books": len(read), "repos": len(repos), "pages_this_year": pages_this_year}
