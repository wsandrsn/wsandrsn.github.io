"""Shared helpers for the build script and the fetch scripts.

Every script in this folder imports from here, so file paths, reading the
config, saving data, and talking to websites all work the same way everywhere.
"""

from __future__ import annotations

import json
import sys
import tomllib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

# The repo's top folder. This file lives in scripts/, one level below it.
ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "site.toml"
DATA_DIR = ROOT / "data"
MEDIA_DIR = DATA_DIR / "media"  # downloaded book covers and playlist art

# Websites like Goodreads ask automated visitors to say who they are.
USER_AGENT = (
    "wesley-personal-hub/1.0 "
    "(+https://github.com/roderickwesanderson-max/roderickwesanderson-max.github.io)"
)
REQUEST_TIMEOUT = 20  # seconds to wait before giving up on a website
MAX_DOWNLOAD_BYTES = 3_000_000  # never save an "image" bigger than 3 MB


def load_config(path: Path = CONFIG_PATH) -> dict[str, Any]:
    """Read config/site.toml and return it as a dictionary."""
    with path.open("rb") as file:  # tomllib wants the file opened in binary mode
        return tomllib.load(file)


def now_iso() -> str:
    """The current time in UTC, as text like '2026-12-19T22:48:00+00:00'."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def load_json(path: Path, default: Any = None) -> Any:
    """Read a JSON file, or return `default` if it's missing or broken."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def save_json(path: Path, data: Any) -> None:
    """Write `data` to `path` as neatly indented JSON, creating folders if needed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, indent=2, ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8")


def save_if_changed(path: Path, payload: dict[str, Any]) -> bool:
    """Save `payload` plus a fresh 'fetched_at' time, but only if the content changed.

    Without this check the repo would get a new commit every 6 hours even
    when nothing new happened. Returns True if the file was written.
    """
    old = load_json(path, default={}) or {}
    old_content = {key: value for key, value in old.items() if key != "fetched_at"}
    if old_content == payload:
        return False
    save_json(path, {"fetched_at": now_iso(), **payload})
    return True


def remove_file(path: Path) -> None:
    """Delete a file if it exists (used when a section gets switched off)."""
    if path.exists():
        path.unlink()


def http_get(url: str, headers: dict[str, str] | None = None) -> requests.Response:
    """Download a web address. Raises an error for timeouts and bad responses."""
    all_headers = {"User-Agent": USER_AGENT}
    if headers:
        all_headers.update(headers)
    response = requests.get(url, headers=all_headers, timeout=REQUEST_TIMEOUT)
    response.raise_for_status()  # turns 404s and 500s into errors we can catch
    return response


def download(url: str, destination: Path) -> bool:
    """Save an image from `url` to `destination`. Returns False if it didn't work."""
    try:
        response = http_get(url)
    except requests.RequestException as error:
        warn(f"Couldn't download {url}: {error}")
        return False
    if len(response.content) > MAX_DOWNLOAD_BYTES:
        warn(f"Skipped {url}: the file is suspiciously large.")
        return False
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(response.content)
    return True


def prune_media(prefix: str, keep: set[str]) -> None:
    """Delete downloaded images starting with `prefix` that the page no longer uses."""
    if not MEDIA_DIR.exists():
        return
    for file in MEDIA_DIR.glob(f"{prefix}*"):
        if file.name not in keep:
            file.unlink()


def warn(message: str) -> None:
    """Print a warning. In GitHub Actions it shows up in yellow on the run's page."""
    print(f"::warning::{message}", file=sys.stderr)
