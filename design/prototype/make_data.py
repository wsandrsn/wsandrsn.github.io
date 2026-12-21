"""Write design/prototype/data.js for the throwaway prototype.

This is a sketch of what Phase 2 will do properly in scripts/ (with tests):
a data seed, the blueprint numbers, and a spine color for every cover, read
with Pillow so the browser never has to sample images.

    python design/prototype/make_data.py
"""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "data.js"
FIXTURE_REPOS = ROOT / "tests" / "fixtures" / "sample-data" / "github.json"

BONE = (233, 228, 212)
NEAR_BLACK = (17, 16, 14)
CLOTH = (42, 39, 35)  # books without a cover get a plain dark cloth


def fnv1a(text: str) -> int:
    """A small, stable 32 bit hash: the same text always gives the same number."""
    value = 2166136261
    for byte in text.encode("utf-8"):
        value = ((value ^ byte) * 16777619) & 0xFFFFFFFF
    return value


def data_seed(book_ids: list[str], repo_names: list[str]) -> int:
    """One number that changes whenever a book is read or a repo appears."""
    return fnv1a("\n".join(sorted(book_ids) + sorted(repo_names)))


def luminance(rgb: tuple[int, int, int]) -> float:
    """How bright a color looks, from 0 (black) to 1 (white), as WCAG measures it."""

    def channel(value: int) -> float:
        v = value / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (channel(v) for v in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    light, dark = sorted((luminance(a), luminance(b)), reverse=True)
    return (light + 0.05) / (dark + 0.05)


def ink_for(color: tuple[int, int, int]) -> tuple[int, int, int]:
    """Bone lettering on dark spines, near-black lettering on light ones."""
    return BONE if contrast(color, BONE) >= contrast(color, NEAR_BLACK) else NEAR_BLACK


def cover_color(path: Path) -> tuple[int, int, int]:
    """The cover's main color: the most common of a few, skipping paper white and black when possible."""
    with Image.open(path) as image:
        small = image.convert("RGB").resize((48, 72))
    palette = small.quantize(colors=6, method=Image.Quantize.MEDIANCUT)
    colors = palette.getpalette()[: 6 * 3]
    counts = sorted(palette.getcolors(), reverse=True)  # (count, index), most common first
    candidates = [tuple(colors[i * 3 : i * 3 + 3]) for _, i in counts]
    for rgb in candidates:
        if 0.03 < luminance(rgb) < 0.85:
            return rgb
    return candidates[0]


def to_palette(rgb: tuple[int, int, int]) -> tuple[int, int, int]:
    """Direction B: keep only how light the cover is, and say it in the site's bone ink."""
    level = 0.12 + 0.78 * (luminance(rgb) ** 0.5)
    return tuple(round(NEAR_BLACK[k] + (BONE[k] - NEAR_BLACK[k]) * level) for k in range(3))


def hex_color(rgb: tuple[int, int, int]) -> str:
    return "#%02x%02x%02x" % rgb


def spine(rgb: tuple[int, int, int]) -> dict[str, str]:
    return {"color": hex_color(rgb), "ink": hex_color(ink_for(rgb))}


def main() -> None:
    goodreads = json.loads((ROOT / "data" / "goodreads.json").read_text())
    github = json.loads((ROOT / "data" / "github.json").read_text())
    repos, sample_repos = github.get("repos", []), False
    if not repos:  # no public repos yet, so the window is drawn with the test fixture
        repos, sample_repos = json.loads(FIXTURE_REPOS.read_text())["repos"], True

    books = []
    for book in goodreads["read"]:
        cover = ROOT / "data" / book["cover"] if book.get("cover") else None
        rgb = cover_color(cover) if cover and cover.exists() else CLOTH
        books.append(
            {
                "id": book["id"],
                "title": book["title"],
                "author": book["author"],
                "pages": book["pages"],
                "year": book["year"],
                "binding": book["binding"],
                "shelves": book["shelves"],
                "date": book["read_at"] or book["added_at"],
                "dateKind": "read" if book["read_at"] else "added",
                "cover": f"../../data/{book['cover']}" if cover else "",
                "true": spine(rgb),
                "tinted": spine(to_palette(rgb) if cover else CLOTH),
            }
        )
    books.sort(key=lambda b: (b["date"], b["title"]))  # the shelf is a timeline: oldest on the left

    this_year = goodreads["fetched_at"][:4]
    numbers = {
        "books": len(books),
        "repos": len(github.get("repos", [])),
        "pagesThisYear": sum(b["pages"] for b in books if b["dateKind"] == "read" and b["date"].startswith(this_year)),
        "covers": sum(1 for b in books if b["cover"]),
    }
    reading = [
        {"title": b["title"], "author": b["author"], "cover": f"../../data/{b['cover']}" if b.get("cover") else ""}
        for b in goodreads["currently_reading"]
    ]
    data = {
        "reading": reading,
        "seed": data_seed([b["id"] for b in books], [r["name"] for r in github.get("repos", [])]),
        "numbers": numbers,
        "books": books,
        "repos": repos,
        "sampleRepos": sample_repos,
    }
    OUT.write_text("window.PROTO = " + json.dumps(data, indent=1, ensure_ascii=False) + ";\n")
    print(f"wrote {OUT.relative_to(ROOT)}: {numbers}, seed {data['seed']}")


if __name__ == "__main__":
    main()
