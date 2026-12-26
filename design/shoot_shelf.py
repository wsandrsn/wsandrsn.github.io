"""Take the Phase 8 (3D shelf) screenshots.

Two iPhone sizes with touch, and one desktop size, against the built site. Chromium, because
WebKit on Linux draws CSS 3D flat when it has no graphics card:

    python scripts/build.py
    python -m http.server 8765 --bind 127.0.0.1 --directory dist    # in another terminal
    python design/shoot_shelf.py
"""

from __future__ import annotations

from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE = "http://127.0.0.1:8765/"
OUT = Path(__file__).resolve().parent / "screens"
PHONES = [(390, 844), (430, 932)]
INKS = ("red", "cyan", "paper")


def show_shelf(page: Page) -> None:
    page.goto(BASE)
    page.wait_for_selector(".side-front")
    page.locator(".shelf").scroll_into_view_if_needed()
    page.wait_for_timeout(2000)  # the field settling, then the covers printing one by one


def main() -> None:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for width, height in PHONES:
            context = browser.new_context(
                viewport={"width": width, "height": height}, device_scale_factor=2, has_touch=True, is_mobile=True
            )
            page = context.new_page()
            size = f"{width}x{height}"
            show_shelf(page)
            page.screenshot(path=str(OUT / f"phase-8-shelf-{size}.png"))
            # Held halfway through a drag, so the picture catches two books turning.
            stage = page.locator(".shelf-stage").bounding_box()
            y = stage["y"] + stage["height"] / 2
            page.mouse.move(180, y)
            page.mouse.down()
            page.mouse.move(190, y)
            page.mouse.move(215, y, steps=4)
            page.locator(".shelf-stage").screenshot(path=str(OUT / f"phase-8-turning-{size}.png"))
            page.mouse.up()
            page.wait_for_timeout(1200)
            if width == PHONES[0][0]:
                for ink in INKS:
                    page.evaluate("ink => { document.body.dataset.palette = ink; }", ink)
                    page.wait_for_timeout(1200)
                    page.locator(".reading").screenshot(path=str(OUT / f"phase-8-{ink}-{size}.png"))
            context.close()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        show_shelf(page)
        page.screenshot(path=str(OUT / "phase-8-shelf-1280x900.png"))
        browser.close()


if __name__ == "__main__":
    main()
