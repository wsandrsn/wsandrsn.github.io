import json
from pathlib import Path

import import_goodreads

FIXTURES = Path(__file__).parent / "fixtures"
EXPORT = (FIXTURES / "goodreads_export.csv").read_text(encoding="utf-8")


def test_clean_isbn_and_numbers():
    assert import_goodreads.clean_isbn('="0812968255"') == "0812968255"
    assert import_goodreads.clean_isbn('="080442957x"') == "080442957X"
    assert import_goodreads.clean_isbn('=""') == ""
    assert import_goodreads.to_number("4.5") == 4.5
    assert import_goodreads.to_number("4") == 4
    assert import_goodreads.to_number("") == 0
    assert import_goodreads.parse_date("2026/11/2") == "2026-11-02"
    assert import_goodreads.parse_date("") == ""


def test_parse_export_keeps_public_fields_only():
    books = import_goodreads.parse_export(EXPORT)
    first = books[0]
    assert first["title"] == "Meditations: A New Translation"
    assert first["isbn"] == "9780812968255"  # prefers ISBN13
    assert first["pages"] == 254
    assert first["year"] == 180  # the original year, not the edition's
    assert first["read_at"] == "2026-11-02"
    assert first["shelves"] == ["transformative"]
    assert books[1]["rating"] == 4.5 and books[1]["isbn"] == ""
    assert books[2]["year"] == -800
    everything = json.dumps(books)
    assert "MUST NOT SHIP" not in everything  # reviews and private notes are never read


def test_pick_shelves_sorts_skips_to_read_and_hides():
    shelves = import_goodreads.pick_shelves(import_goodreads.parse_export(EXPORT), hide=["frankenstein"])
    assert [book["title"] for book in shelves["read"]] == ["Meditations: A New Translation"]
    assert [book["title"] for book in shelves["currently_reading"]] == ["The Odyssey"]
    assert all("shelf" not in book for book in shelves["read"])
    shelves = import_goodreads.pick_shelves(import_goodreads.parse_export(EXPORT), hide=[])
    assert [book["title"] for book in shelves["read"]] == ["Meditations: A New Translation", "Frankenstein"]


def test_main_writes_json_and_keeps_known_covers(tmp_path, monkeypatch):
    export = tmp_path / "goodreads_library_export.csv"
    export.write_text("\ufeff" + EXPORT, encoding="utf-8")
    output = tmp_path / "goodreads.json"
    output.write_text(json.dumps({"read": [{"id": "1001", "cover": "media/cover-1001.jpg"}]}), encoding="utf-8")
    monkeypatch.setattr(import_goodreads, "OUTPUT", output)
    monkeypatch.setattr(import_goodreads, "load_config", lambda: {"goodreads": {"hide": []}})

    assert import_goodreads.main(["import_goodreads.py", str(export)]) == 0

    saved = json.loads(output.read_text(encoding="utf-8"))
    assert len(saved["read"]) == 2 and len(saved["currently_reading"]) == 1
    assert saved["read"][0]["cover"] == "media/cover-1001.jpg"
    assert import_goodreads.main(["import_goodreads.py"]) == 1  # no file given: prints how to use it
