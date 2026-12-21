from PIL import Image

import shelf


def book(book_id, title, read_at="", added_at="2026-01-01", pages=100, cover=""):
    return {"id": book_id, "title": title, "author": "A", "url": "", "pages": pages, "year": 2000,
            "binding": "Paperback", "rating": 5, "shelves": ["mine"], "read_at": read_at,
            "added_at": added_at, "cover": cover}


def test_fnv1a_is_stable():
    assert shelf.fnv1a("") == 2166136261
    assert shelf.fnv1a("a") == 0xE40C292C  # the published FNV-1a test value
    assert shelf.fnv1a("wes") == shelf.fnv1a("wes")


def test_data_seed_follows_books_and_repos_not_their_order():
    seed = shelf.data_seed(["1", "2"], ["notes"])
    assert seed == shelf.data_seed(["2", "1"], ["notes"])
    assert seed != shelf.data_seed(["1", "2", "3"], ["notes"])  # a new book redraws the field
    assert seed != shelf.data_seed(["1", "2"], ["notes", "game"])  # so does a new repo
    assert shelf.data_seed(["notes"], []) != shelf.data_seed([], ["notes"])
    assert 0 <= seed < 2**32


def test_shelf_is_a_timeline_oldest_first(tmp_path):
    read = [
        book("3", "Newest", read_at="2026-11-02"),
        book("2", "beta", added_at="2025-05-05"),
        book("1", "Alpha", added_at="2025-05-05"),
    ]
    books = shelf.shelf_books(read, tmp_path)
    assert [entry["title"] for entry in books] == ["Alpha", "beta", "Newest"]
    assert books[2]["date"] == "2026-11-02" and books[2]["date_kind"] == "read"
    assert books[0]["date"] == "2025-05-05" and books[0]["date_kind"] == "added"
    assert "rating" not in books[0] and "shelves" not in books[0]  # only what the shelf needs


def test_shelf_reads_spine_colors_from_local_covers(tmp_path):
    (tmp_path / "media").mkdir()
    Image.new("RGB", (60, 90), (240, 235, 200)).save(tmp_path / "media" / "cover-1.jpg")
    books = shelf.shelf_books([book("1", "Pale", cover="media/cover-1.jpg"), book("2", "No cover")], tmp_path)
    pale, plain = sorted(books, key=lambda entry: entry["id"])
    assert pale["spine"]["color"] != plain["spine"]["color"]
    assert set(pale["spine"]) == {"color", "ink"}


def test_blueprint_numbers_count_only_real_dates():
    read = [
        book("1", "A", read_at="2026-03-01", pages=300),
        book("2", "B", read_at="2025-12-31", pages=200),
        book("3", "C", added_at="2026-02-02", pages=999),  # no date read, so not counted
    ]
    numbers = shelf.blueprint_numbers(read, [{"name": "notes"}], year=2026)
    assert numbers == {"books": 3, "repos": 1, "pages_this_year": 300}
    assert shelf.blueprint_numbers([], [], year=2026) == {"books": 0, "repos": 0, "pages_this_year": 0}
