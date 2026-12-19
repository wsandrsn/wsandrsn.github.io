from pathlib import Path

import fetch_goodreads

FIXTURES = Path(__file__).parent / "fixtures"


def test_user_id_from_profile_links():
    assert fetch_goodreads.user_id_from_url("https://www.goodreads.com/user/show/12345678-wesley") == "12345678"
    assert fetch_goodreads.user_id_from_url("https://www.goodreads.com/review/list/12345678?shelf=read") == "12345678"
    assert fetch_goodreads.user_id_from_url("") is None
    assert fetch_goodreads.user_id_from_url("https://example.com/user/show/abc") is None


def test_parse_feed_reads_books():
    books = fetch_goodreads.parse_feed((FIXTURES / "goodreads_read.xml").read_text(encoding="utf-8"))
    assert [book["title"] for book in books] == ["Meditations", "Frankenstein", "The Odyssey"]
    first = books[0]
    assert first["author"] == "Marcus Aurelius"
    assert first["rating"] == 5
    assert first["read_at"] == "2026-11-02"
    assert first["url"] == "https://www.goodreads.com/book/show/1001"
    assert first["cover_url"].endswith("1001._SX98_.jpg")  # prefers the medium-size cover


def test_missing_fields_dont_crash():
    xml = "<rss><channel><item><title>Untitled</title></item></channel></rss>"
    [book] = fetch_goodreads.parse_feed(xml)
    assert book["title"] == "Untitled"
    assert book["rating"] == 0
    assert book["read_at"] == ""
    assert book["author"] == ""


def test_hide_by_title_or_id():
    book = {"id": "1001", "title": "Meditations"}
    assert fetch_goodreads.is_hidden(book, ["meditations"])
    assert fetch_goodreads.is_hidden(book, ["1001"])
    assert not fetch_goodreads.is_hidden(book, ["Frankenstein"])


def test_placeholder_covers_are_skipped(tmp_path, monkeypatch):
    monkeypatch.setattr(fetch_goodreads, "MEDIA_DIR", tmp_path)
    books = [{"id": "1002", "title": "Frankenstein", "cover_url": "https://s.gr-assets.com/assets/nophoto/book/x.png"}]
    used = fetch_goodreads.attach_covers(books)
    assert used == set()
    assert books[0]["cover"] == ""
