import base64
import json
import re
from pathlib import Path

import build

FIXTURES = Path(__file__).parent / "fixtures"


def unscramble(text: str, key: int) -> str:
    """The same steps static/js/float.js uses, written in Python."""
    raw = base64.urlsafe_b64decode(text + "=" * ((4 - len(text) % 4) % 4))
    return build.scramble(raw, key).decode()


def test_encoded_link_round_trips_and_hides_the_text():
    encoded = build.encode_link("https://example.com/somewhere", key=60)
    assert "example" not in encoded
    assert unscramble(encoded, key=60) == "https://example.com/somewhere"


def test_floating_tiles_without_the_extra_link(monkeypatch, tmp_path):
    monkeypatch.delenv("SITE_EXTRA", raising=False)
    out = build.build(data_dir=tmp_path / "no-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert 'floater-link' not in page  # Phase 6 removed duplicate floating .lnk tiles
    values = re.findall(r'class="floater floater-image floater-[a-z]+" data-k="([^"]+)"', page)
    assert len(values) == len(list(build.FLOAT_DIR.glob("*.svg")))
    key = (7 * 7 + 13) & 0xFF
    for value in values:  # every drawing carries a decoy that leads nowhere
        try:
            assert not unscramble(value, key).startswith("https://")
        except UnicodeDecodeError:
            pass


def test_extra_link_rides_on_one_drawing(monkeypatch, tmp_path):
    monkeypatch.setenv("SITE_EXTRA", "https://example.com/hidden")
    out = build.build(data_dir=tmp_path / "no-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "example.com" not in page  # never readable as plain text
    match = re.search(r'floater-' + build.EXTRA_IMAGE + r'" data-k="([^"]+)"', page)
    assert match
    assert unscramble(match.group(1), (7 * 7 + 13) & 0xFF) == "https://example.com/hidden"


def test_bio_escapes_html_and_makes_links():
    html = build.render_bio(
        "<!-- a note to self -->\nHi <b>there</b> & see [GitHub](https://github.com/example)\n\nSecond paragraph"
    )
    assert "&lt;b&gt;" in html  # typed HTML shows as text instead of running
    assert '<a href="https://github.com/example">GitHub</a>' in html
    assert html.count("<p>") == 2
    assert "note to self" not in html


def test_empty_bio_renders_nothing():
    assert build.render_bio("<!-- only the note -->\n") == ""


def test_stars():
    assert build.stars(4) == "★★★★☆"
    assert build.stars(0) == "☆☆☆☆☆"
    assert build.stars(3.5) == "★★★½☆"
    assert build.stars(4.5) == "★★★★½"


def test_full_build_with_sample_data(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    for section in ("Building", "Reading", "Listening"):
        assert section in page
    assert "Content-Security-Policy" in page
    assert 'src="http' not in page.split("<body")[0]  # no scripts or styles from other sites
    assert (out / "404.html").exists()
    assert (out / "static" / "js" / "art.js").exists()
    assert (out / "robots.txt").exists()


def test_sections_stay_hidden_without_data(tmp_path, no_building_config):
    out = build.build(data_dir=tmp_path / "no-data-yet", out_dir=tmp_path / "dist", config_path=no_building_config)
    page = (out / "index.html").read_text(encoding="utf-8")
    assert 'id="reading"' not in page
    assert 'id="building"' not in page
    assert 'id="repos"' not in page
    assert 'id="playlists"' not in page
    # Spotify card links to the configured profile even before playlists are added.
    assert "https://open.spotify.com/user/" in page


def test_seed_setting():
    assert build.pick_seeds("data", 123456) == (build.DEFAULT_SEED, 123456)
    assert build.pick_seeds(42, 123456) == (42, 42)
    assert build.pick_seeds("oops", 123456) == (build.DEFAULT_SEED, 123456)


def test_build_writes_the_shelf_seed_and_numbers(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    shelf = json.loads((out / "shelf.json").read_text(encoding="utf-8"))["books"]
    assert [book["title"] for book in shelf] == ["Frankenstein", "Meditations"]  # oldest first
    assert all(book["spine"]["color"].startswith("#") for book in shelf)
    field_seed = re.search(r'data-field-seed="(\d+)"', page).group(1)
    assert int(field_seed) == build.data_seed(["1001", "1002"], ["typing-drills", "sample-game", "notes"])
    assert 'data-seed="7"' in page  # the plain page seed is unchanged
    assert 'data-books="2"' in page and 'data-repos="3"' in page


def test_hidden_books_stay_off_the_shelf(tmp_path):
    config = build.load_config()
    config["goodreads"] = {**config.get("goodreads", {}), "hide": ["Frankenstein"]}
    context = build.collect(config, FIXTURES / "sample-data", tmp_path, year=2026)
    assert [book["title"] for book in context["shelf"]] == ["Meditations"]
    assert context["numbers"]["books"] == 1
    assert context["numbers"]["pages_this_year"] == 0  # the sample books have no page counts


def test_building_items_show_without_repos(tmp_path):
    out = build.build(data_dir=tmp_path / "no-data-yet", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert 'id="building"' in page and 'id="repos"' in page
    assert "build.dir" in page
    assert 'href="https://www.roblox.com/users/103401189/profile"' in page
    assert "games in progress" in page
    assert "more on GitHub" not in page  # no repos yet
