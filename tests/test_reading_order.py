import json

import build
import import_goodreads


def test_shelf_position_reads_the_number_for_that_shelf():
    row = {"Bookshelves with positions": "favorites (#2), currently-reading (#5)"}
    assert import_goodreads.shelf_position(row, "currently-reading") == 5
    assert import_goodreads.shelf_position(row, "read") == 0
    assert import_goodreads.shelf_position({}, "read") == 0


def test_most_recently_marked_book_comes_first_on_the_same_day():
    books = [
        {"id": str(n), "title": f"Book {n}", "read_at": "", "added_at": "2026-12-20", "shelf": "currently-reading", "position": n}
        for n in (1, 5, 3)
    ]
    shelves = import_goodreads.pick_shelves(books, [])
    assert [book["position"] for book in shelves["currently_reading"]] == [5, 3, 1]


def test_page_shows_only_the_most_recently_marked_book(tmp_path):
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    reading = [
        {"id": str(n), "title": f"Reading {n}", "author": "A", "url": "", "isbn": "", "pages": 100, "year": 2020,
         "binding": "", "rating": 0, "read_at": "", "added_at": "2026-12-20", "shelves": [], "cover": "", "position": n}
        for n in (5, 4, 3)
    ]
    (data_dir / "goodreads.json").write_text(json.dumps({"currently_reading": reading, "read": []}), encoding="utf-8")
    out = build.build(data_dir=data_dir, out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "Reading 5" in page
    assert "Reading 4" not in page and "Reading 3" not in page
    shelf = json.loads((out / "shelf.json").read_text(encoding="utf-8"))
    assert [book["title"] for book in shelf["reading"]] == ["Reading 5"]
