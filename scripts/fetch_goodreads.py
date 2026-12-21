"""Fetch Wesley's Goodreads shelves into data/goodreads.json.

Run it with:  python scripts/fetch_goodreads.py

Goodreads stopped giving out API keys in 2020, but every shelf still has a
public RSS feed (a machine-readable list of the books on it). This script
reads the "currently-reading" and "read" feeds, keeps what the page needs,
and downloads small covers so visitors' browsers never contact Goodreads.
"""

from __future__ import annotations

import hashlib
import re
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

from common import (
    DATA_DIR,
    MEDIA_DIR,
    download,
    http_get,
    load_config,
    load_json,
    prune_media,
    remove_file,
    save_if_changed,
    warn,
)

OUTPUT = DATA_DIR / "goodreads.json"
FEED = "https://www.goodreads.com/review/list_rss/{user_id}?shelf={shelf}"
COVER_PREFIX = "cover-"
SHELVES = {"currently-reading": "currently_reading", "read": "read"}  # Goodreads shelf: key in the JSON


def user_id_from_url(profile_url: str) -> str | None:
    """Pull the number out of a profile link like .../user/show/12345678-wesley."""
    match = re.search(r"/(?:user/show|review/list|review/list_rss)/(\d+)", profile_url or "")
    return match.group(1) if match else None


def text_of(item: ET.Element, tag: str) -> str:
    """The text inside <tag>...</tag>, or "" if the tag is missing."""
    found = item.find(tag)
    return (found.text or "").strip() if found is not None else ""


def parse_date(value: str) -> str:
    """Turn 'Mon, 01 Dec 2025 10:00:00 -0800' into '2025-12-01' (or "" if it's empty)."""
    if not value:
        return ""
    try:
        return parsedate_to_datetime(value).date().isoformat()
    except (TypeError, ValueError):
        return ""


def parse_feed(xml_text: str) -> list[dict[str, Any]]:
    """Read one shelf's RSS feed and return its books as dictionaries."""
    root = ET.fromstring(xml_text)
    books = []
    for item in root.iter("item"):
        book_id = text_of(item, "book_id")
        rating = text_of(item, "user_rating")
        books.append(
            {
                "id": book_id,
                "title": text_of(item, "title"),
                "author": text_of(item, "author_name"),
                "url": f"https://www.goodreads.com/book/show/{book_id}" if book_id else text_of(item, "link"),
                "cover_url": text_of(item, "book_medium_image_url") or text_of(item, "book_image_url"),
                "rating": int(rating) if rating.isdigit() else 0,
                "read_at": parse_date(text_of(item, "user_read_at")),
                "added_at": parse_date(text_of(item, "user_date_added")),
            }
        )
    return books


def is_hidden(book: dict[str, Any], hide: list[str]) -> bool:
    """True if the book's title or ID is on the hide list in the config."""
    hidden = {entry.strip().lower() for entry in hide}
    return book["id"].lower() in hidden or book["title"].lower() in hidden


def cover_filename(book: dict[str, Any], url: str) -> str:
    """A stable file name for a book's cover."""
    key = book["id"] or hashlib.sha1(url.encode()).hexdigest()[:12]
    return f"{COVER_PREFIX}{key}.jpg"


def attach_covers(books: list[dict[str, Any]]) -> set[str]:
    """Download each cover once, and point each book at its local copy.

    Returns the set of cover file names the page uses, so old ones can be deleted.
    """
    used = set()
    for book in books:
        url = book.pop("cover_url", "")
        book["cover"] = ""
        if not url or "nophoto" in url:  # Goodreads' "no cover" placeholder
            continue
        name = cover_filename(book, url)
        if (MEDIA_DIR / name).exists() or download(url, MEDIA_DIR / name):
            book["cover"] = f"media/{name}"
            used.add(name)
    return used


def main() -> None:
    settings = load_config().get("goodreads", {})
    user_id = user_id_from_url(settings.get("profile_url", ""))
    if not user_id:
        print("Goodreads: no profile_url in config/site.toml, so the Reading section is off.")
        remove_file(OUTPUT)
        prune_media(COVER_PREFIX, keep=set())
        return

    hide = settings.get("hide", [])
    previous = load_json(OUTPUT, default={}) or {}
    result: dict[str, list[dict[str, Any]]] = {}
    used: set[str] = set()
    failed = []
    # Each shelf is fetched on its own, so one bad shelf can't hold back the other.
    for shelf, key in SHELVES.items():
        try:
            books = parse_feed(http_get(FEED.format(user_id=user_id, shelf=shelf)).text)
        except Exception as error:  # Goodreads down, profile private, unexpected format...
            failed.append(f"{shelf} ({error})")
            books = previous.get(key, [])  # keep what this shelf showed last time
            used |= {Path(book["cover"]).name for book in books if book.get("cover")}
            result[key] = books
            continue
        books = [book for book in books if not is_hidden(book, hide)]
        if shelf == "read":
            books.sort(key=lambda book: book["read_at"] or book["added_at"], reverse=True)
            books = books[: settings.get("max_read", 8)]
        used |= attach_covers(books)
        result[key] = books

    if failed:
        warn(
            "Goodreads: couldn't read " + "; ".join(failed)
            + ". A 404 usually means the profile isn't set to be visible to anyone."
        )
    if len(failed) == len(SHELVES):
        return  # nothing new came back, so the previous data stays as it is

    prune_media(COVER_PREFIX, keep=used)
    changed = save_if_changed(OUTPUT, result)
    reading, finished = result["currently_reading"], result["read"]
    print(
        f"Goodreads: {len(reading)} reading, {len(finished)} finished "
        f"({'saved' if changed else 'no changes'})."
    )


if __name__ == "__main__":
    main()
