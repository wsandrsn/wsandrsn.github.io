"""Phase 7: interactive 3D books, summaries.toml validation, and currently-reading viewer."""

import json
import shutil
from pathlib import Path

import build
import common
import shelf

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).parent / "fixtures"


def test_load_summaries_reads_fixture_and_skips_empty_strings(tmp_path):
    assert shelf.load_summaries(tmp_path / "missing.toml") == {}

    loaded = shelf.load_summaries(FIXTURES / "summaries.toml")
    assert set(loaded) == {"1001", "1002", "1003"}
    assert "summary" in loaded["1001"] and "note" in loaded["1001"]
    assert "summary" in loaded["1002"] and "note" not in loaded["1002"]  # empty note skipped
    assert "summary" in loaded["1003"] and "note" in loaded["1003"]


def test_build_adds_summaries_to_shelf_and_currently_reading(tmp_path):
    content_dir = tmp_path / "content"
    content_dir.mkdir()
    shutil.copy(FIXTURES / "summaries.toml", content_dir / "summaries.toml")

    config = build.load_config()
    context = build.collect(config, FIXTURES / "sample-data", content_dir, year=2026)
    reading_by_id = {book["id"]: book for book in context["reading"]}
    assert "note" in reading_by_id["1003"] and "summary" in reading_by_id["1003"]

    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist", content_dir=content_dir)
    payload = json.loads((out / "shelf.json").read_text(encoding="utf-8"))
    books_by_id = {book["id"]: book for book in payload["books"]}
    reading_shelf_by_id = {book["id"]: book for book in payload["reading"]}

    assert books_by_id["1001"]["note"] == "Kept this by my bed for a year."
    assert "Stoic reflections" in books_by_id["1001"]["summary"]
    assert "summary" in books_by_id["1002"]
    assert "note" not in books_by_id["1002"]
    assert reading_shelf_by_id["1003"]["date_kind"] == "reading"
    assert reading_shelf_by_id["1003"]["note"] == "Reading a few pages every night."
    assert "Odysseus" in reading_shelf_by_id["1003"]["summary"]


def test_unknown_summary_id_fails_validation(tmp_path):
    sample_gr = common.load_json(FIXTURES / "sample-data" / "goodreads.json", {})
    all_books = sample_gr.get("read", []) + sample_gr.get("currently_reading", [])

    valid = shelf.load_summaries(FIXTURES / "summaries.toml")
    assert shelf.unknown_summary_ids(valid, all_books) == []

    bad_file = tmp_path / "summaries.toml"
    bad_file.write_text(
        '["999999999"]\ntitle = "Not His Book"\nsummary = "Should fail validation."\n',
        encoding="utf-8",
    )
    bad = shelf.load_summaries(bad_file)
    assert shelf.unknown_summary_ids(bad, all_books) == ["999999999"]


def test_real_summaries_toml_ids_all_belong_to_goodreads_books(tmp_path):
    summaries_path = ROOT / "content" / "summaries.toml"
    goodreads_path = ROOT / "data" / "goodreads.json"
    if not summaries_path.is_file() or not goodreads_path.is_file():
        return

    goodreads = common.load_json(goodreads_path, {})
    all_books = goodreads.get("read", []) + goodreads.get("currently_reading", [])
    summaries = shelf.load_summaries(summaries_path)
    unknown = shelf.unknown_summary_ids(summaries, all_books)
    assert unknown == [], f"Unknown book IDs in content/summaries.toml: {unknown}"

    out = build.build(data_dir=ROOT / "data", out_dir=tmp_path / "dist", content_dir=ROOT / "content")
    payload = json.loads((out / "shelf.json").read_text(encoding="utf-8"))
    assert len(payload["books"]) > 0
    # Every book that has a non-empty entry in content/summaries.toml gets it in shelf.json;
    # books without an entry (such as a newly imported Goodreads book) stay valid without blocking deploy.
    for book in payload["books"] + payload["reading"]:
        expected = summaries.get(book["id"], {})
        if expected.get("summary"):
            assert book.get("summary") == expected["summary"]
        if expected.get("note"):
            assert book.get("note") == expected["note"]
        else:
            assert "note" not in book


def test_3d_book_and_summary_markup_and_currently_reading_triggers(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")

    for snippet in (
        'class="book-stage"',
        'class="book3d"',
        'class="book-face face-front"',
        'class="book-face face-back"',
        'class="book-face face-spine"',
        'class="book-face face-pages"',
        'class="book-face face-top"',
        'class="book-face face-bottom"',
        "my take",
        "about",
        'data-book-id="1003"',
    ):
        assert snippet in page, f"Missing expected markup: {snippet}"

    version = build.folder_version(ROOT / "static" / "js" / "shelf")
    built_reader = (out / "static" / "js" / "shelf" / "reader.js").read_text(encoding="utf-8")
    assert f'from "./book3d.js?v={version}"' in built_reader


def test_3d_book_css_and_visibility_pause():
    css = (ROOT / "static" / "css" / "site.css").read_text(encoding="utf-8")
    for token in (
        "perspective:",
        "preserve-3d",
        "backface-visibility: hidden",
        ".slot.part-left",
        ".slot.part-right",
        "@media (min-width: 720px)",
    ):
        assert token in css, f"Missing CSS rule token: {token}"

    book3d = (ROOT / "static" / "js" / "shelf" / "book3d.js").read_text(encoding="utf-8")
    assert '"visibilitychange"' in book3d
    assert '"pagehide"' in book3d
    assert "motionOK()" in book3d
