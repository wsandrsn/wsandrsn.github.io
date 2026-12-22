"""Phase 4: Direction B link-in-bio layout, pixel-art icons, windows, and tracker."""

from pathlib import Path

import build

FIXTURES = Path(__file__).parent / "fixtures"
ROOT = Path(__file__).resolve().parent.parent


def test_building_stays_hidden_when_repos_are_empty(tmp_path, no_building_config):
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    (data_dir / "github.json").write_text('{"repos": [], "users": ["wsandrsn"]}\n', encoding="utf-8")
    out = build.build(data_dir=data_dir, out_dir=tmp_path / "dist", config_path=no_building_config)
    page = (out / "index.html").read_text(encoding="utf-8")
    assert 'id="building"' not in page
    assert 'id="repos"' not in page


def test_arrival_column_order_and_round_links(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    # Arrival order: name, handle, round icons, Spotify card, Reading card, Building card.
    positions = [
        page.index('<h1 class="name">'),
        page.index('<p class="handle">@wsandrsn</p>'),
        page.index('class="round-links"'),
        page.index('id="listening"'),
        page.index('id="reading"'),
        page.index('id="building"'),
    ]
    assert positions == sorted(positions)
    assert page.count('class="round"') == 3


def test_pixel_art_icons_and_no_floating_lnk_tiles(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    for filename in ("github.lnk", "goodreads.lnk", "spotify.lnk"):
        assert filename not in page
    for icon in build.ICON_DIR.glob("*.svg"):
        text = icon.read_text(encoding="utf-8")
        assert 'shape-rendering="crispEdges"' in text
        assert "currentColor" in text


def test_windows_for_repos_and_multi_playlists(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert 'id="repos"' in page
    # Sample data has 1 playlist, which renders directly on the Listening card.
    assert 'listen-single' in page
    assert "Sample playlist" in page
    assert 'id="playlists"' not in page
    assert 'data-win="min"' in page
    assert 'data-win="max"' in page
    assert 'data-win="close"' in page
    assert "/static/js/windows.js" in page


def test_tracker_canvas_csp_and_mit_notice(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert '<canvas id="tracks" aria-hidden="true"></canvas>' in page
    assert 'class="cam"' in page
    assert "/static/js/tracker.js" in page
    assert "media-src 'self' blob: mediastream:" in page
    head = (ROOT / "static" / "js" / "tracker.js").read_text(encoding="utf-8")[:700]
    assert "Abhishekjawahar/Blobtracker" in head
    assert "Copyright (c) 2026 Abhishek Jawahar" in head
    assert "MIT License" in head
    notices = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    assert "Abhishekjawahar/Blobtracker" in notices
    assert "Copyright (c) 2026 Abhishek Jawahar" in notices
