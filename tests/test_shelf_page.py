"""The shelf on the page: its modules, how the build versions them, and the markup they use."""

import re
from pathlib import Path

import build

FIXTURES = Path(__file__).parent / "fixtures"
ROOT = Path(__file__).resolve().parent.parent
SHELF_JS = ROOT / "static" / "js" / "shelf"
PORTED = ("model.js", "shelf.js", "reader.js")


def test_folder_version_changes_when_any_module_changes(tmp_path):
    (tmp_path / "a.js").write_text("export const a = 1;\n", encoding="utf-8")
    (tmp_path / "b.js").write_text("export const b = 2;\n", encoding="utf-8")
    first = build.folder_version(tmp_path)
    assert first == build.folder_version(tmp_path)  # stable
    (tmp_path / "b.js").write_text("export const b = 3;\n", encoding="utf-8")
    assert build.folder_version(tmp_path) != first


def test_version_imports_tags_only_sibling_modules(tmp_path):
    script = tmp_path / "main.js"
    script.write_text(
        'import { a } from "./a.js";\nimport { b } from "./b-c.js";\nconst url = "./a.js";\n', encoding="utf-8"
    )
    build.version_imports(tmp_path, "abc123")
    text = script.read_text(encoding="utf-8")
    assert 'from "./a.js?v=abc123"' in text
    assert 'from "./b-c.js?v=abc123"' in text
    assert 'const url = "./a.js";' in text  # a plain string is not an import


def test_build_wires_the_shelf_into_the_page(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    version = build.folder_version(SHELF_JS)
    assert f'<script type="module" src="/static/js/shelf/main.js?v={version}"></script>' in page
    assert re.search(r'data-shelf="/shelf\.json\?v=[0-9a-f]{10}"', page)
    assert '<dialog class="reader" id="reader" aria-labelledby="reader-title">' in page
    assert '<ul class="finished">' in page  # the plain list stays for anyone without JavaScript
    built = (out / "static" / "js" / "shelf" / "main.js").read_text(encoding="utf-8")
    assert f'from "./reader.js?v={version}"' in built


def test_no_shelf_markup_without_books(tmp_path, no_building_config):
    out = build.build(data_dir=tmp_path / "no-data-yet", out_dir=tmp_path / "dist", config_path=no_building_config)
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "shelf/main.js" not in page
    assert "<dialog" not in page


def test_no_inline_scripts_or_styles(tmp_path):
    out = build.build(data_dir=FIXTURES / "sample-data", out_dir=tmp_path / "dist")
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "<style" not in page
    assert " style=" not in page
    for tag in re.findall(r"<script[^>]*>", page):
        assert ' src="/static/' in tag  # every script is a file from this site


def test_ported_files_keep_the_mit_notice():
    for name in PORTED:
        head = (SHELF_JS / name).read_text(encoding="utf-8")[:400]
        assert "aloglu/bookshelf" in head and "Copyright (c) 2026 Abdullah Aloğlu" in head and "MIT License" in head
    notices = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    assert "Permission is hereby granted, free of charge" in notices
    assert 'THE SOFTWARE IS PROVIDED "AS IS"' in notices
