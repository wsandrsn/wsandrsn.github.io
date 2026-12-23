"""Build the website into the dist/ folder.

It reads the settings in config/site.toml, the data the fetch scripts saved
in data/, and Wesley's own words in content/, then fills in the templates.

    python scripts/build.py              # build the site into dist/
    python -m http.server -d dist        # then open http://localhost:8000
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html
import os
import re
import secrets
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from jinja2 import Environment, FileSystemLoader

from common import CONFIG_PATH, DATA_DIR, ROOT, load_config, load_json, now_iso
from fetch_goodreads import is_hidden
from shelf import apply_summary, blueprint_numbers, data_seed, load_summaries, reading_books, shelf_books

TEMPLATES = ROOT / "templates"
STATIC = ROOT / "static"
CONTENT = ROOT / "content"
DIST = ROOT / "dist"
SOURCE_URL = "https://github.com/wsandrsn/wsandrsn.github.io"

MODES = ("ascii", "dots")
PALETTES = ("bone", "red", "cyan", "paper")
DEFAULT_SEED = 7

# Floating drawings in static/img/float/ bounce around the screen (static/js/float.js).
FLOAT_DIR = STATIC / "img" / "float"
ICON_DIR = STATIC / "img" / "icons"
LINK_GLYPHS = {"github": "glyph-code", "goodreads": "glyph-book", "spotify": "glyph-tape"}
LINK_NAMES = {"github": "GitHub", "goodreads": "Goodreads", "spotify": "Spotify"}
EXTRA_IMAGE = "circuit"  # the drawing that can carry the optional extra link


def load_icon(name: str) -> str:
    """Read an original SVG icon from static/img/icons/."""
    return (ICON_DIR / f"{name}.svg").read_text(encoding="utf-8").strip()

# The emblem above the name. It only uses box-drawing characters, which every
# monospace font lines up, so it looks the same everywhere.
SIGIL = "\n".join(
    [
        "             │",
        "    ┌───┬────┼────┬───┐",
        "    o   │    │    │   o",
        "        └──┐ │ ┌──┘",
        "           ├─┼─┤",
        "    ·······│ o │·······",
        "           └─┬─┘",
        "             │",
    ]
)

NOTE = re.compile(r"<!--.*?-->", re.S)  # the instructions note at the top of bio.md
LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")  # [text](https://...)


def render_bio(text: str) -> str:
    """Turn content/bio.md into simple, safe HTML: paragraphs and [text](link) links.

    Everything else shows exactly as written. html.escape() makes sure that
    characters like < and & can never break the page.
    """
    text = NOTE.sub("", text).strip()
    if not text:
        return ""
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text) if part.strip()]
    out = []
    for paragraph in paragraphs:
        safe = html.escape(paragraph)
        safe = LINK.sub(lambda m: f'<a href="{m.group(2)}">{m.group(1)}</a>', safe)
        out.append("<p>" + safe.replace("\n", "<br>") + "</p>")
    return "\n".join(out)


def file_version(path: Path) -> str:
    """A short fingerprint of a file, so browsers fetch the new copy after a change."""
    return hashlib.sha1(path.read_bytes()).hexdigest()[:10]


def folder_version(folder: Path) -> str:
    """One fingerprint for all the JavaScript modules in a folder.

    The shelf is several ES modules that import each other. They change together, so they share one
    version: if any of them changes, every one of them gets a new address and nothing stale is mixed in.
    """
    digest = hashlib.sha1()
    for path in sorted(folder.glob("*.js")):
        digest.update(path.name.encode("utf-8"))
        digest.update(path.read_bytes())
    return digest.hexdigest()[:10]


# `from "./model.js"` in a module: a sibling module it imports.
SIBLING_IMPORT = re.compile(r'(from\s+"\./[\w-]+\.js)(")')


def version_imports(folder: Path, version: str) -> None:
    """Add `?v=<version>` to every import of a sibling module, in the built copies.

    The page asks for main.js?v=..., but main.js asks for model.js by a plain name, which a browser
    may have cached from an older build. Versioning the imports too keeps all of them in step.
    """
    for path in sorted(folder.glob("*.js")):
        text = path.read_text(encoding="utf-8")
        path.write_text(SIBLING_IMPORT.sub(rf"\1?v={version}\2", text), encoding="utf-8")


def stars(rating: float) -> str:
    """4 -> '★★★★☆', and 3.5 -> '★★★½☆' (Goodreads has half stars now)."""
    rating = max(0.0, min(5.0, float(rating or 0)))
    full = int(rating)
    half = rating - full >= 0.5
    return "★" * full + ("½" if half else "") + "☆" * (5 - full - int(half))


def scramble(data: bytes, key: int) -> bytes:
    """Mix each byte with a key. Doing it twice gives back the original bytes."""
    return bytes(b ^ ((key + 31 * i) & 0xFF) for i, b in enumerate(data))


def encode_link(url: str, key: int) -> str:
    """Scramble a link so it isn't readable as plain text in the page."""
    return base64.urlsafe_b64encode(scramble(url.encode(), key)).decode().rstrip("=")


def decoy(length: int) -> str:
    """Random text that looks just like an encoded link but leads nowhere."""
    return base64.urlsafe_b64encode(secrets.token_bytes(length)).decode().rstrip("=")


def build_floaters(links: list[dict[str, str]], seed: int) -> list[dict[str, str]]:
    """The drawings that bounce around behind the column.

    The optional extra link comes from the SITE_EXTRA environment variable (a
    GitHub secret), so it never appears in the repo. Every drawing carries an
    encoded value of the same length, so the real one doesn't stand out.
    """
    tiles = []
    extra = os.environ.get("SITE_EXTRA", "").strip()
    key = (seed * 7 + 13) & 0xFF
    real = encode_link(extra, key) if extra.startswith("https://") else ""
    length = len(extra.encode()) if real else 40
    for path in sorted(FLOAT_DIR.glob("*.svg")):
        value = real if (real and path.stem == EXTRA_IMAGE) else decoy(length)
        svg = path.read_text(encoding="utf-8").strip()
        tiles.append({"kind": "image", "name": path.stem, "svg": svg, "k": value})
    return tiles


def readable_time(iso: str) -> str:
    """'2026-12-19T22:48:00+00:00' -> '2026-12-19 22:48 UTC'"""
    try:
        return datetime.fromisoformat(iso).strftime("%Y-%m-%d %H:%M UTC")
    except ValueError:
        return iso


def pick_seeds(setting: Any, field_from_data: int) -> tuple[int, int]:
    """Read `[art] seed` and return (page seed, field seed).

    seed = "data" (the default) seeds the ASCII field from Wesley's own books and
    repos. A number fixes the field's composition instead, like before. The
    page seed is the plain number other scripts read from the page; it stays
    DEFAULT_SEED unless a number is set.
    """
    if setting == "data":
        return DEFAULT_SEED, field_from_data
    try:
        number = int(setting)
    except (TypeError, ValueError):  # a typo in the config shouldn't break the site
        return DEFAULT_SEED, field_from_data
    return number, number


def collect(config: dict[str, Any], data_dir: Path, content_dir: Path, year: int | None = None) -> dict[str, Any]:
    """Gather everything the templates need into one dictionary.

    `year` is the year "pages read this year" counts; it defaults to the current one.
    """
    github = load_json(data_dir / "github.json", {}) or {}
    goodreads = load_json(data_dir / "goodreads.json", {}) or {}
    spotify = load_json(data_dir / "spotify.json", {}) or {}
    year = year or datetime.now(timezone.utc).year

    hide = config.get("goodreads", {}).get("hide", [])
    summaries = load_summaries(content_dir / "summaries.toml")
    reading = [
        apply_summary(dict(book), summaries)
        for book in goodreads.get("currently_reading", [])
        if not is_hidden(book, hide)
    ][: config.get("goodreads", {}).get("max_now", 1)]
    read = [book for book in goodreads.get("read", []) if not is_hidden(book, hide)]
    repos = github.get("repos", [])
    # The loading emblem under the cards (config [building]): a placeholder for work in
    # progress that names nothing on the page. Its link is optional and must be https.
    loading = None
    building = config.get("building")
    if isinstance(building, dict):
        url = str(building.get("url", "")).strip()
        loading = {
            "url": url if url.startswith("https://") else "",
            "label": str(building.get("label", "")).strip() or "In progress",
        }

    site = {
        "name": "Wesley",
        "title": "Wesley",
        "description": "",
        "url": "https://wsandrsn.github.io",
        **config.get("site", {}),
    }
    site["url"] = site["url"].rstrip("/")

    art = config.get("art", {})
    seed, field_seed = pick_seeds(
        art.get("seed", "data"),
        data_seed([book["id"] for book in read], [repo["name"] for repo in repos]),
    )
    art = {
        "mode": art.get("mode") if art.get("mode") in MODES else "ascii",
        "palette": art.get("palette") if art.get("palette") in PALETTES else "bone",
        "seed": seed,
        "field_seed": field_seed,
    }

    links = [
        {"label": label, "url": url}
        for label, url in config.get("links", {}).items()
        if isinstance(url, str) and url.startswith("https://")
    ]
    round_links = [
        {
            "label": LINK_NAMES.get(link["label"], link["label"]),
            "url": link["url"],
            "svg": load_icon(LINK_GLYPHS.get(link["label"], "glyph-code")),
        }
        for link in links
    ]
    icons = {
        "tape": load_icon("wave"),
        "folder": load_icon("code"),
        "shelf": load_icon("shelf"),
        "lens": load_icon("glyph-lens"),
    }
    spotify_link = config.get("links", {}).get("spotify", "")
    spotify_profile = spotify_link if isinstance(spotify_link, str) and spotify_link.startswith("https://") else ""

    # Which cards show up, in Direction B order: Listening, Reading, Building.
    # Building stays hidden while there are no public repos.
    order = []
    users = config.get("github", {}).get("users", [])
    if spotify.get("items") or spotify_profile:
        order.append("listening")
    if reading or read:
        order.append("reading")
    if repos:
        order.append("building")
    nums = {key: f"{number:02d}" for number, key in enumerate(order, start=1)}

    handle = site.get("handle") or (f"@{users[0]}" if users else "")

    fetched = [d["fetched_at"] for d in (github, goodreads, spotify) if d.get("fetched_at")]
    updated = max(fetched) if fetched else now_iso()

    bio_file = content_dir / "bio.md"
    bio = render_bio(bio_file.read_text(encoding="utf-8")) if bio_file.exists() else ""

    return {
        "site": site,
        "handle": handle,
        "art": art,
        "links": links,
        "round_links": round_links,
        "icons": icons,
        "floaters": build_floaters(links, art["seed"]),
        "bio": bio,
        "sigil": SIGIL,
        "nums": nums,
        "repos": repos,
        "loading": loading,
        "github_profile": f"https://github.com/{users[0]}" if users else "",
        "reading": reading,
        "reading_shelf": reading_books(reading, data_dir, summaries),
        "finished": read[: config.get("goodreads", {}).get("max_read", 8)],
        "shelf": shelf_books(read, data_dir, summaries),
        "numbers": blueprint_numbers(read, repos, year),
        "goodreads_profile": config.get("goodreads", {}).get("profile_url", ""),
        "spotify_profile": spotify_profile,
        "spotify_items": spotify.get("items", []),
        "updated_iso": updated,
        "updated_label": readable_time(updated),
        "source_url": SOURCE_URL,
    }


def build(
    data_dir: Path = DATA_DIR,
    out_dir: Path = DIST,
    config_path: Path = CONFIG_PATH,
    content_dir: Path = CONTENT,
) -> Path:
    """Build the whole site into `out_dir` and return that folder."""
    config = load_config(config_path)
    context = collect(config, data_dir, content_dir)

    # Start from an empty folder so deleted files don't linger.
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    shutil.copytree(STATIC, out_dir / "static")
    if (data_dir / "media").exists():
        shutil.copytree(data_dir / "media", out_dir / "media")
    shelf_modules = out_dir / "static" / "js" / "shelf"
    modules_version = folder_version(shelf_modules)
    version_imports(shelf_modules, modules_version)
    # The whole read shelf and currently reading list, for the interactive book view.
    shelf_payload = {"books": context["shelf"], "reading": context["reading_shelf"]}
    shelf_json = json.dumps(shelf_payload, ensure_ascii=False, separators=(",", ":"))
    (out_dir / "shelf.json").write_text(shelf_json, encoding="utf-8")
    context["shelf_module"] = f"/static/js/shelf/main.js?v={modules_version}"
    context["shelf_data"] = f"/shelf.json?v={hashlib.sha1(shelf_json.encode('utf-8')).hexdigest()[:10]}"

    env = Environment(
        loader=FileSystemLoader(TEMPLATES),
        autoescape=True,  # escape <, >, & in all data, so nothing can break the page
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.filters["day"] = lambda value: (value or "")[:10]
    env.filters["stars"] = stars
    env.globals["asset"] = lambda path: f"/static/{path}?v={file_version(STATIC / path)}"

    for page in ("index", "404"):
        html_text = env.get_template(f"{page}.html.j2").render(**context)
        (out_dir / f"{page}.html").write_text(html_text, encoding="utf-8")

    url = context["site"]["url"]
    (out_dir / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {url}/sitemap.xml\n", encoding="utf-8"
    )
    (out_dir / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"  <url><loc>{url}/</loc><lastmod>{context['updated_iso'][:10]}</lastmod></url>\n"
        "</urlset>\n",
        encoding="utf-8",
    )
    (out_dir / ".nojekyll").write_text("", encoding="utf-8")  # serve files exactly as built
    return out_dir


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Build the site into a folder.")
    parser.add_argument("--data", type=Path, default=DATA_DIR, help="folder with the JSON data")
    parser.add_argument("--out", type=Path, default=DIST, help="folder to build into")
    args = parser.parse_args(argv)
    out = build(data_dir=args.data, out_dir=args.out)
    print(f"Built the site into {out}")


if __name__ == "__main__":
    main()
