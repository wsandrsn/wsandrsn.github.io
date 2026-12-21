"""Spine colors for the shelf, worked out at build time from the local covers.

Each book on the shelf gets two colors: the spine's base color and an ink
color for the title printed on it. Doing this in Python with Pillow means
visitors' browsers never have to load and sample cover images just to paint
a spine.

The site uses Direction B ("one ink"): a spine keeps only how light or dark
its cover is, said in the site's bone and near-black, so the shelf reads as
one drawing instead of a rainbow.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

RGB = tuple[int, int, int]

BONE: RGB = (233, 228, 212)  # the site's light ink
NEAR_BLACK: RGB = (17, 16, 14)  # the site's dark ink
CLOTH: RGB = (42, 39, 35)  # books without a cover get a plain dark cloth spine
MIN_CONTRAST = 4.5  # WCAG's minimum for small text, which spine titles are
SAMPLE_SIZE = (48, 72)  # covers are shrunk to this before counting colors
PALETTE_SIZE = 6  # how many colors a cover is boiled down to


def luminance(rgb: RGB) -> float:
    """How bright a color looks, from 0 (black) to 1 (white), the way WCAG measures it."""

    def channel(value: int) -> float:
        linear = value / 255
        # Screens store colors on a curve; this undoes the curve so the math matches what eyes see.
        return linear / 12.92 if linear <= 0.04045 else ((linear + 0.055) / 1.055) ** 2.4

    red, green, blue = (channel(value) for value in rgb)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def contrast(first: RGB, second: RGB) -> float:
    """The WCAG contrast ratio between two colors: 1 (identical) up to 21 (black on white)."""
    lighter, darker = sorted((luminance(first), luminance(second)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def mix(start: RGB, end: RGB, amount: float) -> RGB:
    """A color `amount` of the way from `start` to `end` (0 gives start, 1 gives end)."""
    return tuple(round(a + (b - a) * amount) for a, b in zip(start, end))  # type: ignore[return-value]


def hex_color(rgb: RGB) -> str:
    """(233, 228, 212) -> '#e9e4d4'"""
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def cover_color(path: Path) -> RGB:
    """The cover's main color: the most common of a few, skipping paper white and pure black when it can.

    Many covers are mostly a white or black background with the real color in
    the art, so those are only used when nothing else is there.
    """
    with Image.open(path) as image:
        small = image.convert("RGB").resize(SAMPLE_SIZE)
    reduced = small.quantize(colors=PALETTE_SIZE, method=Image.Quantize.MEDIANCUT)
    palette = reduced.getpalette() or []
    counts = sorted(reduced.getcolors() or [], reverse=True)  # (how many pixels, color number), most first
    candidates: list[RGB] = [tuple(palette[index * 3 : index * 3 + 3]) for _, index in counts]  # type: ignore[misc]
    for rgb in candidates:
        if 0.03 < luminance(rgb) < 0.85:
            return rgb
    return candidates[0] if candidates else CLOTH


def one_ink_tone(rgb: RGB) -> RGB:
    """Direction B: keep only how light the color is, and say it in the site's own inks.

    The square root spreads out the dark end, where most covers sit, so they
    don't all collapse into the same near-black.
    """
    level = 0.12 + 0.78 * luminance(rgb) ** 0.5
    return mix(NEAR_BLACK, BONE, level)


def readable_pair(base: RGB) -> tuple[RGB, RGB]:
    """Pick bone or near-black ink for a spine, nudging the spine if neither is readable enough.

    Middle grays sit between the two inks, so neither reaches MIN_CONTRAST on
    them. Rather than ship an unreadable title, the spine is moved a little
    darker (under bone ink) or lighter (under dark ink) until it reads.
    Returns (spine color, ink color).
    """
    ink = BONE if contrast(base, BONE) >= contrast(base, NEAR_BLACK) else NEAR_BLACK
    away_from_ink = NEAR_BLACK if ink == BONE else BONE
    spine = base
    step = 0
    while contrast(spine, ink) < MIN_CONTRAST and step < 50:
        step += 1
        spine = mix(base, away_from_ink, step / 50)
    return spine, ink


def spine_colors(cover: Path | None) -> dict[str, str]:
    """The spine and ink colors for one book, as CSS hex strings.

    `cover` is the local cover file, or None when the book has no cover yet.
    A cover that can't be read is treated like a missing one.
    """
    base = CLOTH
    if cover is not None and cover.is_file():
        try:
            base = one_ink_tone(cover_color(cover))
        except OSError:  # Pillow raises OSError (UnidentifiedImageError) for broken files
            base = CLOTH
    spine, ink = readable_pair(base)
    return {"color": hex_color(spine), "ink": hex_color(ink)}
