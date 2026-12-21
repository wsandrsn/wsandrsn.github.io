"""Take the Phase 3 (shelf) screenshots.

WebKit (the engine inside Instagram's in-app browser on iPhone) at two iPhone sizes,
with touch, against the built site:

    python scripts/build.py
    python -m http.server 8765 --bind 127.0.0.1 --directory dist    # in another terminal
    python design/shoot_shelf.py
"""

from __future__ import annotations

import json
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE = "http://127.0.0.1:8765/"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "design" / "screens"
SIZES = [(390, 844), (430, 932)]


def shelf_ids() -> tuple[str, str]:
    """The newest book with a cover, and the newest one without (if any)."""
    books = json.loads((ROOT / "dist" / "shelf.json").read_text(encoding="utf-8"))["books"]
    with_cover = next(book["id"] for book in reversed(books) if book.get("cover"))
    without = next((book["id"] for book in reversed(books) if not book.get("cover")), "")
    return with_cover, without


def show_shelf(page: Page) -> None:
    page.goto(BASE)
    page.wait_for_selector(".shelf-row .slot")
    page.locator("#reading").scroll_into_view_if_needed()
    page.evaluate("window.scrollBy(0, -40)")
    page.wait_for_timeout(1500)


def open_book(page: Page, book_id: str) -> None:
    page.locator(f'.slot[data-id="{book_id}"]').tap()
    page.wait_for_timeout(1800)  # the flight, then the glyphs settling


def main() -> None:
    with_cover, without = shelf_ids()
    with sync_playwright() as playwright:
        browser = playwright.webkit.launch()
        for width, height in SIZES:
            context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, has_touch=True)
            page = context.new_page()
            size = f"{width}x{height}"
            show_shelf(page)
            page.screenshot(path=str(OUT / f"phase-3-shelf-{size}.png"))
            open_book(page, with_cover)
            page.screenshot(path=str(OUT / f"phase-3-book-{size}.png"))
            if without:
                page.keyboard.press("Escape")
                page.wait_for_timeout(900)
                open_book(page, without)
                page.screenshot(path=str(OUT / f"phase-3-book-no-cover-{size}.png"))
            context.close()
        browser.close()


if __name__ == "__main__":
    main()
