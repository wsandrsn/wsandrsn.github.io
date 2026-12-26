"""Phase 8: the 3D shelf. Its markup, its engine's rules, and what must not come along from the reference."""

import re
from pathlib import Path

import build

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).parent / "fixtures"
SHELF_JS = ROOT / "static" / "js" / "shelf"


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def css_rule(css: str, selector: str) -> str:
    """The body of the first rule for exactly `selector`."""
    match = re.search(rf"^{re.escape(selector)} \{{(.*?)^\}}", css, re.DOTALL | re.MULTILINE)
    assert match, f"no CSS rule for {selector}"
    return match.group(1)


def test_shelf_markup_has_a_stage_a_live_line_and_arrows(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    shelf = page[page.index('<div class="shelf"') : page.index('<ul class="finished">')]
    assert re.match(r'<div class="shelf" data-shelf="[^"]+" hidden>', shelf)  # only JavaScript shows it
    assert '<div class="shelf-stage" role="button" tabindex="0"></div>' in shelf
    before, line, after = shelf.partition('<div class="shelf-line" aria-live="polite" aria-atomic="true">')
    assert line
    assert 'data-move="-1" aria-label="Previous book"' in before
    assert 'data-move="1" aria-label="Next book"' in after
    assert page.index('<ul class="now">') < page.index('<div class="shelf"')  # the NOW book stays above


def test_shelf_opens_on_the_newest_book():
    assert "mountShelf(stage, books, books.length - 1," in read("static/js/shelf/main.js")


def test_stage_height_and_touch_rules():
    stage = css_rule(read("static/css/site.css"), ".shelf-stage")
    assert "touch-action: pan-y" in stage  # the page still scrolls from the shelf
    low, share, high = map(int, re.search(r"height: clamp\((\d+)px, (\d+)vw, (\d+)px\)", stage).groups())
    assert 260 <= min(high, max(low, 390 * share / 100)) <= 300
    # The engine works out which sides face the visitor, so both must use the same perspective.
    perspective = re.search(r"PERSPECTIVE = (\d+)", read("static/js/shelf/shelf.js")).group(1)
    assert f"perspective: {perspective}px" in stage


def test_every_frame_moves_only_transform_opacity_and_order():
    shelf = read("static/js/shelf/shelf.js")
    placing = shelf[shelf.index("function put(") : shelf.index("// ------------------------------------------------------------ moving along")]
    assert set(re.findall(r'write\(\w+(?:\.\w+)?, "(\w+)"', placing)) == {"transform", "opacity", "zIndex"}
    assert ".style" not in placing
    assert "transition" not in css_rule(read("static/css/site.css"), ".side")


def test_shelf_stays_light_and_respects_less_motion():
    shelf = read("static/js/shelf/shelf.js")
    assert "MAX_PIXEL_RATIO = 2" in shelf
    assert "IntersectionObserver" in shelf  # covers wait until the shelf is near the screen
    assert "if (!motionOK()) return arrive();" in shelf
    assert '"visibilitychange"' in shelf and '"pagehide"' in shelf


def test_ink_comes_from_the_page_themes():
    ink = read("static/js/shelf/ink.js")
    for name in ("--bg", "--fg", "--accent"):
        assert f'getPropertyValue("{name}")' in ink
    assert 'attributeFilter: ["data-palette"]' in read("static/js/shelf/shelf.js")


def test_nothing_unwanted_came_from_the_reference():
    source = "\n".join(path.read_text(encoding="utf-8") for path in sorted(SHELF_JS.glob("*.js")))
    for unwanted in ("iframe", "srcdoc", "localStorage", "attachShadow", "innerHTML", "googleapis", "cssText", "http://", "Gupter"):
        assert unwanted not in source, f"{unwanted} found in static/js/shelf"
    assert '"style"' not in source  # no <style> tags and no style attributes


def test_reference_is_credited_as_wesleys_own():
    notices = read("THIRD_PARTY_NOTICES.md")
    section = notices[notices.index("## goodreads-shelf.html") :].split("\n## ")[0]
    assert "Wesley's own file" in section
    assert "goodreads-shelf.html" in read("static/js/shelf/shelf.js")[:300]


def test_no_long_dashes_in_the_phase_8_docs():
    for path in ("design/N-OF-1.md", "design/shoot_shelf.py", "THIRD_PARTY_NOTICES.md", "tests/test_phase8.py"):
        assert not re.search("[\u2013\u2014]", read(path)), path
