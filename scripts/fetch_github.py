"""Fetch Wesley's public GitHub repos and save the newest ones to data/github.json.

Run it with:  python scripts/fetch_github.py

In GitHub Actions it gets a token (GITHUB_TOKEN), which lets it make more
requests. If anything goes wrong, it keeps the old data and exits normally,
so one bad night never breaks the site.
"""

from __future__ import annotations

import os
from typing import Any

from common import DATA_DIR, http_get, load_config, remove_file, save_if_changed, warn

OUTPUT = DATA_DIR / "github.json"
API = "https://api.github.com"


def fetch_repos(user: str, token: str | None = None) -> list[dict[str, Any]]:
    """Ask GitHub's API for a user's public repos, most recently pushed first."""
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    url = f"{API}/users/{user}/repos?sort=pushed&per_page=100&type=owner"
    return http_get(url, headers=headers).json()


def pick_repos(raw: list[dict[str, Any]], hide: list[str], limit: int) -> list[dict[str, Any]]:
    """Keep the repos worth showing, and trim each one down to what the page needs."""
    hidden = {name.lower() for name in hide}
    keep = []
    for repo in raw:
        # Skip copies of other people's projects, retired projects, and anything private.
        if repo.get("fork") or repo.get("archived") or repo.get("private"):
            continue
        if repo["name"].lower() in hidden or repo.get("full_name", "").lower() in hidden:
            continue
        keep.append(
            {
                "name": repo["name"],
                "url": repo["html_url"],
                "description": repo.get("description") or "",
                "language": repo.get("language") or "",
                "stars": repo.get("stargazers_count", 0),
                "pushed_at": repo.get("pushed_at") or "",
            }
        )
    # Newest push first. Dates written like 2026-12-19T22:48:00Z sort correctly as plain text.
    keep.sort(key=lambda repo: repo["pushed_at"], reverse=True)
    return keep[:limit]


def main() -> None:
    settings = load_config().get("github", {})
    users = settings.get("users", [])
    if not users:
        print("GitHub: no users in config/site.toml, so the Building section is off.")
        remove_file(OUTPUT)
        return

    token = os.environ.get("GITHUB_TOKEN")
    raw: list[dict[str, Any]] = []
    try:
        for user in users:
            raw.extend(fetch_repos(user, token))
    except Exception as error:  # network trouble, rate limits, a typo in a username...
        warn(f"GitHub fetch failed, so the previous data stays: {error}")
        return

    repos = pick_repos(raw, settings.get("hide", []), settings.get("max_repos", 6))
    changed = save_if_changed(OUTPUT, {"repos": repos})
    print(f"GitHub: {len(repos)} repos ({'saved' if changed else 'no changes'}).")


if __name__ == "__main__":
    main()
