"""Phase 6: psychology-backed visuals, clutter removal, fractals, and single-playlist card."""

import json
import shutil
from pathlib import Path

import build

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).parent / "fixtures"


def test_no_eye_icon_remains_and_lens_icon_is_used(tmp_path):
    assert not (build.ICON_DIR / "glyph-eye.svg").exists()
    assert (build.ICON_DIR / "glyph-lens.svg").exists()
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "glyph-eye" not in page
    assert 'class="cam-icon"' in page


def test_single_playlist_shows_name_and_cover_art_and_plays_only_on_tap(tmp_path):
    data_dir = tmp_path / "data"
    shutil.copytree(FIXTURES / "sample-data", data_dir)
    (data_dir / "spotify.json").write_text(
        json.dumps(
            {
                "fetched_at": "2026-12-21T00:00:00+00:00",
                "items": [
                    {
                        "kind": "playlist",
                        "id": "6Gf3yKNDs1zInMDt7QJhQh",
                        "url": "https://open.spotify.com/playlist/6Gf3yKNDs1zInMDt7QJhQh",
                        "title": "Late Night Mix",
                        "thumb": "media/spotify-6Gf3yKNDs1zInMDt7QJhQh.jpg",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    out = build.build(data_dir=data_dir, out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "listen-single" in page
    assert "Late Night Mix" in page
    assert "media/spotify-6Gf3yKNDs1zInMDt7QJhQh.jpg" in page
    assert 'data-spotify-id="6Gf3yKNDs1zInMDt7QJhQh"' in page
    assert "<iframe" not in page  # no Spotify frame until tap


def test_multiple_playlists_still_use_playlists_window(tmp_path):
    data_dir = tmp_path / "data"
    shutil.copytree(FIXTURES / "sample-data", data_dir)
    (data_dir / "spotify.json").write_text(
        json.dumps(
            {
                "fetched_at": "2026-12-21T00:00:00+00:00",
                "items": [
                    {
                        "kind": "playlist",
                        "id": "1111111111111111111111",
                        "url": "https://open.spotify.com/playlist/1111111111111111111111",
                        "title": "First mix",
                        "thumb": "",
                    },
                    {
                        "kind": "playlist",
                        "id": "2222222222222222222222",
                        "url": "https://open.spotify.com/playlist/2222222222222222222222",
                        "title": "Second mix",
                        "thumb": "",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    out = build.build(data_dir=data_dir, out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert 'id="playlists"' in page
    assert "playlists.dir" in page
    assert "listen-single" not in page


def test_tracker_is_visitor_only_capped_at_three_and_hides_labels_on_phones():
    tracker = (ROOT / "static" / "js" / "tracker.js").read_text(encoding="utf-8")
    assert "MAX_BOXES = 3" in tracker
    assert "pageLevels" not in tracker
    assert "fingerLevels" in tracker
    assert "const showLabels = width >= 600" in tracker


def test_field_hides_zero_numbers_uses_parallax_fractals_looming_and_sparse_events():
    art = (ROOT / "static" / "js" / "art.js").read_text(encoding="utf-8")
    assert "if (numbers.books > 0)" in art
    assert "if (numbers.repos > 0)" in art
    assert "if (numbers.pagesYear > 0)" in art
    assert "uFar" in art and "uParallax" in art
    assert "branchCircuit" in art and "branchSpire" not in art  # spires removed at Wesley's request
    assert "uLoom" in art
    assert "REVEAL_MS = 1500" in art
    assert "6000 + Math.random() * 4000" in art


def test_design_notes_have_research_table_box_counting_d_and_no_em_en_dashes():
    notes = (ROOT / "design" / "N-OF-1.md").read_text(encoding="utf-8")
    assert "## Why each visual is there" in notes
    for cite in (
        "Rosenholtz",
        "Keltner",
        "Spehar",
        "Yantis",
        "Franconeri",
        "Muth",
        "Loewenstein",
    ):
        assert cite in notes
    assert "D = 1.340" in notes
    assert "\u2014" not in notes and "\u2013" not in notes
