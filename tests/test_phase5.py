"""Phase 5: phone performance budget, mobile CSS, camera failure labels, and CSP."""

import re
from pathlib import Path

import build

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).parent / "fixtures"
FIRST_LOAD_BUDGET = 250 * 1024  # bytes, uncompressed, before covers


def first_load_bytes(out: Path) -> int:
    """Total uncompressed size of everything index.html requests on first load."""
    page = (out / "index.html").read_text(encoding="utf-8")
    paths = [out / "index.html"]
    for attr in re.findall(r'(?:href|src|data-shelf)="(/[^"?]+)', page):
        candidate = out / attr.lstrip("/")
        if candidate.is_file() and "/media/" not in attr:
            paths.append(candidate)
    # Shelf ES modules imported by main.js
    if any(p.name == "main.js" for p in paths):
        for mod in sorted((out / "static" / "js" / "shelf").glob("*.js")):
            paths.append(mod)
    # Self-hosted serif font referenced by site.css
    font = out / "static" / "fonts" / "source-serif-4-display.woff2"
    if font.is_file():
        paths.append(font)
    return sum(p.stat().st_size for p in set(paths))


def test_first_load_transfer_size_stays_under_budget(tmp_path):
    sample_out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "sample")
    assert first_load_bytes(sample_out) < FIRST_LOAD_BUDGET

    real_data = ROOT / "data"
    if real_data.exists():
        real_out = build.build(data_dir=real_data, out_dir=tmp_path / "real")
        assert first_load_bytes(real_out) < FIRST_LOAD_BUDGET


def test_covers_are_lazy_loaded_and_not_eager_images(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    for img in re.findall(r"<img\b[^>]*>", page):
        assert 'loading="lazy"' in img
        assert 'decoding="async"' in img


def test_csp_is_strict_on_all_pages(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    for name in ("index.html", "404.html"):
        page = (out / name).read_text(encoding="utf-8")
        match = re.search(r'http-equiv="Content-Security-Policy"\s+content="([^"]+)"', page)
        assert match, f"missing CSP on {name}"
        csp = match.group(1)
        for directive in (
            "default-src 'self'",
            "img-src 'self' data:",
            "style-src 'self'",
            "font-src 'self'",
            "script-src 'self'",
            "frame-src https://open.spotify.com",
            "media-src 'self' blob: mediastream:",
            "connect-src 'self'",
            "base-uri 'self'",
            "form-action 'none'",
            "object-src 'none'",
        ):
            assert directive in csp, f"{directive} missing from {name} CSP"
        assert "<style" not in page
        assert " style=" not in page


def test_mobile_css_uses_dvh_safe_areas_and_touch_hover_guard():
    css = (ROOT / "static" / "css" / "site.css").read_text(encoding="utf-8")
    assert "100dvh" in css
    for inset in ("safe-area-inset-top", "safe-area-inset-right", "safe-area-inset-bottom", "safe-area-inset-left"):
        assert inset in css
    assert "@media (hover: hover) and (pointer: fine)" in css


def test_camera_failure_labels_and_visibility_pause():
    tracker = (ROOT / "static" / "js" / "tracker.js").read_text(encoding="utf-8")
    assert '"camera blocked"' in tracker
    assert '"camera unavailable"' in tracker
    assert '"no camera"' in tracker

    for js_name in ("art.js", "float.js", "tracker.js"):
        source = (ROOT / "static" / "js" / js_name).read_text(encoding="utf-8")
        assert '"visibilitychange"' in source
        assert '"pagehide"' in source


def test_no_em_or_en_dashes_in_site_files():
    targets = [
        ROOT / "README.md",
        ROOT / "ARCHITECTURE.md",
        ROOT / "LEARNING.md",
        *sorted((ROOT / "templates").glob("*.j2")),
        *sorted((ROOT / "static" / "css").glob("*.css")),
        *sorted((ROOT / "static" / "js").rglob("*.js")),
        *sorted((ROOT / "scripts").glob("*.py")),
    ]
    for path in targets:
        text = path.read_text(encoding="utf-8")
        assert "\u2014" not in text and "\u2013" not in text, f"em/en dash found in {path}"
