"""Take the Phase 1 screenshots.

WebKit (the engine inside Instagram's in-app browser on iPhone) at two iPhone
sizes, with touch, for every screen. One extra Chromium shot per direction
uses Chromium's built-in fake camera, to show camera tracking without a real
camera (WebKit in Playwright has no fake camera).

    python -m http.server 8765 --bind 127.0.0.1    # from the repo root, in another terminal
    python design/prototype/shoot.py
"""

from __future__ import annotations

import json
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

BASE = "http://127.0.0.1:8765/design/prototype/index.html"
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "screens"
SIZES = [(390, 844), (430, 932)]


def finger_drag(page: Page, width: int, height: int) -> None:
    """Drag a finger across the screen so the tracker has something to follow."""
    points = [(0.15, 0.82), (0.3, 0.7), (0.5, 0.62), (0.7, 0.66), (0.85, 0.78), (0.7, 0.9)]
    page.mouse.move(width * points[0][0], height * points[0][1])
    for x, y in points[1:]:
        page.mouse.move(width * x, height * y, steps=6)
        page.wait_for_timeout(40)


def shoot(page: Page, url: str, name: str, wait_ms: int, drag: tuple[int, int] | None = None) -> None:
    page.goto("about:blank")
    page.goto(url)
    page.wait_for_timeout(wait_ms)
    if drag:
        finger_drag(page, *drag)
    page.screenshot(path=str(OUT / name))


def main() -> None:
    data = json.loads((HERE / "data.js").read_text()[len("window.PROTO = ") : -2])
    books = data["books"]
    covered = [b for b in books if b["cover"]]
    book_id = next(b["id"] for b in covered if b["title"].startswith("Napoleon"))
    plain_id = next(b["id"] for b in reversed(books) if not b["cover"])
    peek_id = covered[-9]["id"]

    OUT.mkdir(exist_ok=True)
    errors: list[str] = []
    with sync_playwright() as p:
        browser = p.webkit.launch()
        for width, height in SIZES:
            context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, has_touch=True, is_mobile=True)
            page = context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            size = f"{width}x{height}"
            for d in ("a", "b"):
                shoot(page, f"{BASE}?d={d}", f"{d}-1-arrival-{size}.png", 3600, drag=(width, height))
                if d == "a":
                    shoot(page, f"{BASE}?d=a#shelf", f"a-2-shelf-{size}.png", 1500)
                else:
                    shoot(page, f"{BASE}?d=b&peek={peek_id}", f"b-2-shelf-{size}.png", 3000)
                shoot(page, f"{BASE}?d={d}#book/{book_id}", f"{d}-3-book-{size}.png", 3500)
                shoot(page, f"{BASE}?d={d}#repos", f"{d}-4-repos-{size}.png", 2500)
            shoot(page, f"{BASE}?d=a#book/{plain_id}", f"a-5-book-no-cover-{size}.png", 3500)
            context.close()
        browser.close()

        chromium = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        context = chromium.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True, permissions=["camera"])
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        for d in ("a", "b"):
            page.goto(f"{BASE}?d={d}")
            page.wait_for_timeout(1500)
            page.click(".cam")
            page.wait_for_timeout(3500)
            page.screenshot(path=str(OUT / f"{d}-6-camera-390x844.png"))
            page.click(".cam")
        chromium.close()
    print("\n".join(errors) or "no page errors")


if __name__ == "__main__":
    main()
