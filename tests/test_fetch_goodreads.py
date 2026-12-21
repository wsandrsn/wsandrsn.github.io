import json

import fetch_goodreads


def test_search_title_drops_series_and_subtitles():
    assert fetch_goodreads.search_title("Dune (Dune, #1)") == "Dune"
    assert fetch_goodreads.search_title("Meditations: A New Translation") == "Meditations"
    assert fetch_goodreads.search_title("Frankenstein") == "Frankenstein"


def setup(tmp_path, monkeypatch, data, hide=()):
    output = tmp_path / "goodreads.json"
    output.write_text(json.dumps(data), encoding="utf-8")
    media = tmp_path / "media"
    media.mkdir()
    monkeypatch.setattr(fetch_goodreads, "OUTPUT", output)
    monkeypatch.setattr(fetch_goodreads, "MEDIA_DIR", media)
    monkeypatch.setattr(fetch_goodreads, "load_config", lambda: {"goodreads": {"hide": list(hide)}})
    kept = {}
    monkeypatch.setattr(fetch_goodreads, "prune_media", lambda prefix, keep: kept.update(keep=keep))
    return output, media, kept


def test_covers_by_isbn_then_by_search(tmp_path, monkeypatch):
    data = {
        "currently_reading": [],
        "read": [
            {"id": "1", "title": "Meditations", "author": "Marcus Aurelius", "isbn": "9780812968255", "cover": ""},
            {"id": "2", "title": "Frankenstein", "author": "Mary Shelley", "isbn": "", "cover": ""},
            {"id": "3", "title": "Lost Book", "author": "Nobody", "isbn": "", "cover": ""},
        ],
    }
    output, media, kept = setup(tmp_path, monkeypatch, data)
    asked = []

    def fake_download(url, destination):
        asked.append(url)
        if "isbn/9780812968255" in url or "/b/id/42-" in url:
            destination.write_bytes(b"jpg")
            return True
        return False

    class Reply:
        def __init__(self, docs):
            self.docs = docs

        def json(self):
            return {"docs": self.docs}

    def fake_get(url):
        return Reply([{"title": "Frankenstein", "cover_i": 42}] if "Frankenstein" in url else [])

    monkeypatch.setattr(fetch_goodreads, "download", fake_download)
    monkeypatch.setattr(fetch_goodreads, "http_get", fake_get)

    fetch_goodreads.main()

    saved = json.loads(output.read_text(encoding="utf-8"))["read"]
    assert saved[0]["cover"] == "media/cover-1.jpg"
    assert saved[1]["cover"] == "media/cover-2.jpg"  # found through the title search
    assert saved[2]["cover"] == "" and saved[2]["cover_tried"]  # remembered, so it isn't asked again today
    assert kept["keep"] == {"cover-1.jpg", "cover-2.jpg"}
    assert "cover_tried" not in saved[0]

    asked.clear()
    fetch_goodreads.main()  # second run: nothing to look up again
    assert asked == []


def test_due_for_lookup_retries_after_a_week():
    assert fetch_goodreads.due_for_lookup({}, "2026-12-20")  # never tried
    assert not fetch_goodreads.due_for_lookup({"cover_tried": "2026-12-15"}, "2026-12-20")
    assert fetch_goodreads.due_for_lookup({"cover_tried": "2026-12-13"}, "2026-12-20")  # 7 days later
    assert fetch_goodreads.due_for_lookup({"cover_tried": "not a date"}, "2026-12-20")


def test_old_misses_are_tried_again(tmp_path, monkeypatch):
    data = {
        "currently_reading": [],
        "read": [
            {"id": "7", "title": "Old Miss", "author": "A", "isbn": "9780000000007", "cover": "", "cover_missing": True},
            {"id": "8", "title": "Recent Miss", "author": "A", "isbn": "9780000000008", "cover": "", "cover_tried": "2999-01-01"},
        ],
    }
    output, media, kept = setup(tmp_path, monkeypatch, data)
    asked = []

    def fake_download(url, destination):
        asked.append(url)
        destination.write_bytes(b"jpg")
        return True

    monkeypatch.setattr(fetch_goodreads, "download", fake_download)
    fetch_goodreads.main()

    saved = json.loads(output.read_text(encoding="utf-8"))["read"]
    assert saved[0]["cover"] == "media/cover-7.jpg"  # the old cover_missing flag no longer blocks it
    assert "cover_missing" not in saved[0] and "cover_tried" not in saved[0]
    assert saved[1]["cover"] == ""  # tried too recently, so it waits
    assert len(asked) == 1


def test_search_skips_results_without_a_cover(monkeypatch):
    class Reply:
        def json(self):
            return {
                "docs": [
                    {"title": "Thus Spoke Zarathustra"},
                    {"title": "Beyond Good and Evil", "cover_i": 1},  # same author, another book
                    {"title": "Thus Spoke Zarathustra: (illustrated)", "cover_i": 11161281},
                ]
            }

    monkeypatch.setattr(fetch_goodreads, "http_get", lambda url: Reply())
    book = {"title": "Thus Spoke Zarathustra", "author": "Friedrich Nietzsche"}
    assert fetch_goodreads.cover_id_from_search(book) == "11161281"
    assert fetch_goodreads.cover_id_from_search({"title": "Dune", "author": "A"}) is None


def test_same_title():
    assert fetch_goodreads.same_title("Thus Spoke Zarathustra", "thus spoke  zarathustra!")
    assert not fetch_goodreads.same_title("Dune Messiah", "Dune")
    assert fetch_goodreads.same_title("How to Win Friends & Influence People", "How to Win Friends and Influence People")


def test_lookups_are_capped_and_hidden_books_dropped(tmp_path, monkeypatch):
    books = [{"id": str(n), "title": f"Book {n}", "author": "A", "isbn": f"97800000000{n:02d}", "cover": ""} for n in range(50)]
    output, media, kept = setup(tmp_path, monkeypatch, {"currently_reading": [], "read": books}, hide=["Book 0"])
    calls = []
    monkeypatch.setattr(fetch_goodreads, "download", lambda url, destination: calls.append(url) or False)
    monkeypatch.setattr(fetch_goodreads, "http_get", lambda url: (_ for _ in ()).throw(RuntimeError("offline")))

    fetch_goodreads.main()

    saved = json.loads(output.read_text(encoding="utf-8"))["read"]
    assert "Book 0" not in [book["title"] for book in saved]
    isbn_calls = [url for url in calls if "/isbn/" in url]
    assert len(isbn_calls) == fetch_goodreads.MAX_LOOKUPS_PER_RUN


def test_no_data_turns_reading_off(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(fetch_goodreads, "OUTPUT", tmp_path / "missing.json")
    kept = {}
    monkeypatch.setattr(fetch_goodreads, "prune_media", lambda prefix, keep: kept.update(keep=keep))
    fetch_goodreads.main()
    assert kept["keep"] == set()
    assert "import_goodreads" in capsys.readouterr().out
