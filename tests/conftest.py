"""Lets the tests import the scripts in scripts/ (like `import build`)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))


import pytest


@pytest.fixture
def no_building_config(tmp_path):
    """The site config without its [building] items, for tests about empty sections."""
    import build

    text = build.CONFIG_PATH.read_text(encoding="utf-8")
    start = text.index("[building]")
    end = text.find("\n[", start + 1)
    path = tmp_path / "site-no-building.toml"
    path.write_text(text[:start] + (text[end + 1:] if end != -1 else ""), encoding="utf-8")
    return path
