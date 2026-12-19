from pathlib import Path

import build

FIXTURES = Path(__file__).parent / "fixtures"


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


def test_sections_stay_hidden_without_data(tmp_path):
    out = build.build(data_dir=tmp_path / "no-data-yet", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "Reading" not in page
    assert "Listening" not in page
