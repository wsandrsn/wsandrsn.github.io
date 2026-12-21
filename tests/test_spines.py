from PIL import Image

import spines


def make_cover(path, color, background=None):
    """A tiny fake cover: one color, or a color block on a background."""
    image = Image.new("RGB", (60, 90), background or color)
    if background:
        image.paste(color, (10, 20, 50, 60))
    image.save(path)
    return path


def test_luminance_and_contrast():
    assert spines.luminance((0, 0, 0)) == 0
    assert round(spines.luminance((255, 255, 255)), 3) == 1
    assert round(spines.contrast((0, 0, 0), (255, 255, 255))) == 21
    assert spines.contrast(spines.BONE, spines.BONE) == 1


def test_mix_and_hex():
    assert spines.mix((0, 0, 0), (200, 100, 50), 0.5) == (100, 50, 25)
    assert spines.hex_color((233, 228, 212)) == "#e9e4d4"


def test_cover_color_prefers_the_art_over_a_white_page(tmp_path):
    cover = make_cover(tmp_path / "c.jpg", (180, 30, 40), background=(255, 255, 255))
    red, green, blue = spines.cover_color(cover)
    assert red > 120 and green < 90 and blue < 90


def test_one_ink_tone_keeps_lightness_only():
    dark = spines.one_ink_tone((20, 20, 60))
    light = spines.one_ink_tone((240, 230, 120))
    assert spines.luminance(dark) < spines.luminance(light)
    for tone in (dark, light):  # always between the site's two inks, on the bone-to-black line
        assert spines.NEAR_BLACK[0] <= tone[0] <= spines.BONE[0]


def test_every_spine_tone_gets_readable_ink():
    for level in range(0, 101):
        base = spines.mix(spines.NEAR_BLACK, spines.BONE, level / 100)
        spine, ink = spines.readable_pair(base)
        assert ink in (spines.BONE, spines.NEAR_BLACK)
        assert spines.contrast(spine, ink) >= spines.MIN_CONTRAST


def test_spine_colors_with_and_without_a_cover(tmp_path):
    cloth = spines.spine_colors(None)
    assert cloth["ink"] == spines.hex_color(spines.BONE)
    assert spines.spine_colors(tmp_path / "missing.jpg") == cloth
    broken = tmp_path / "broken.jpg"
    broken.write_bytes(b"not an image")
    assert spines.spine_colors(broken) == cloth
    pale = spines.spine_colors(make_cover(tmp_path / "pale.jpg", (235, 225, 190)))
    assert pale["ink"] == spines.hex_color(spines.NEAR_BLACK)  # dark letters on a light spine
