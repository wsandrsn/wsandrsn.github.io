"""Look up the Spotify links in the config and save their names and cover art.

Run it with:  python scripts/fetch_spotify.py

It uses Spotify's public oEmbed address (the same one embed players use),
which needs no account, no token, and no Premium. The page shows a static
card for each link and only loads Spotify's player when a visitor clicks.
"""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import quote

from common import (
    DATA_DIR,
    MEDIA_DIR,
    download,
    http_get,
    load_config,
    prune_media,
    remove_file,
    save_if_changed,
    warn,
)

OUTPUT = DATA_DIR / "spotify.json"
OEMBED = "https://open.spotify.com/oembed?url={url}"
THUMB_PREFIX = "spotify-"
KINDS = ("playlist", "album", "track", "artist", "episode", "show")

# Matches links like https://open.spotify.com/playlist/37i9dQZF1DX...?si=...
# and the international ones like https://open.spotify.com/intl-de/album/...
SPOTIFY_LINK = re.compile(
    r"open\.spotify\.com/(?:intl-[a-z-]+/)?(" + "|".join(KINDS) + r")/([A-Za-z0-9]+)"
)


def parse_link(url: str) -> tuple[str, str] | None:
    """Return (kind, id), like ('playlist', '37i9...'), or None if it's not a Spotify link."""
    match = SPOTIFY_LINK.search(url or "")
    return (match.group(1), match.group(2)) if match else None


def fetch_details(link: str) -> dict[str, Any]:
    """Ask Spotify's oEmbed address for a link's title and cover image."""
    return http_get(OEMBED.format(url=quote(link, safe=""))).json()


def main() -> None:
    links = load_config().get("spotify", {}).get("playlists", [])
    if not links:
        print("Spotify: no links in config/site.toml, so the Listening section is off.")
        remove_file(OUTPUT)
        prune_media(THUMB_PREFIX, keep=set())
        return

    items = []
    used = set()
    for raw_link in links:
        parsed = parse_link(raw_link)
        if not parsed:
            warn(f"Skipped '{raw_link}': it doesn't look like a Spotify link.")
            continue
        kind, item_id = parsed
        link = f"https://open.spotify.com/{kind}/{item_id}"
        item = {"kind": kind, "id": item_id, "url": link, "title": kind.title(), "thumb": ""}
        try:
            details = fetch_details(link)
            item["title"] = details.get("title") or item["title"]
            thumb_url = details.get("thumbnail_url", "")
        except Exception as error:
            warn(f"Couldn't look up {link}, so it shows without a name: {error}")
            thumb_url = ""
        name = f"{THUMB_PREFIX}{item_id}.jpg"
        if (MEDIA_DIR / name).exists() or (thumb_url and download(thumb_url, MEDIA_DIR / name)):
            item["thumb"] = f"media/{name}"
            used.add(name)
        items.append(item)

    prune_media(THUMB_PREFIX, keep=used)
    changed = save_if_changed(OUTPUT, {"items": items})
    print(f"Spotify: {len(items)} links ({'saved' if changed else 'no changes'}).")


if __name__ == "__main__":
    main()
