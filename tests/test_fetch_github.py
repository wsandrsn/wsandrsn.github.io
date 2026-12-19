import json
from pathlib import Path

import fetch_github

FIXTURES = Path(__file__).parent / "fixtures"


def sample_repos():
    return json.loads((FIXTURES / "github_repos.json").read_text(encoding="utf-8"))


def test_skips_forks_archived_and_hidden_repos():
    repos = fetch_github.pick_repos(sample_repos(), hide=["roderickwesanderson-max.github.io"], limit=10)
    names = [repo["name"] for repo in repos]
    assert "some-fork" not in names
    assert "old-project" not in names
    assert "roderickwesanderson-max.github.io" not in names
    assert names == ["typing-drills", "sample-game", "notes"]


def test_newest_first_and_limited():
    repos = fetch_github.pick_repos(sample_repos(), hide=[], limit=2)
    assert len(repos) == 2
    assert repos[0]["pushed_at"] >= repos[1]["pushed_at"]


def test_hide_list_is_case_insensitive():
    repos = fetch_github.pick_repos(sample_repos(), hide=["Sample-Game"], limit=10)
    assert "sample-game" not in [repo["name"] for repo in repos]


def test_missing_description_and_language_become_empty_text():
    repos = fetch_github.pick_repos(sample_repos(), hide=[], limit=10)
    notes = next(repo for repo in repos if repo["name"] == "notes")
    assert notes["description"] == ""
    assert notes["language"] == ""
