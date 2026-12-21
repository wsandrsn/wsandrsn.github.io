"""Put each direction's 390 x 844 screenshots side by side on one sheet."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SCREENS = Path(__file__).resolve().parent.parent / "screens"
FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
SHOT_WIDTH = 300
PAD, GAP, LABEL_GAP = 40, 24, 12

SHEETS = {
    "a": ("Direction A: true cover colors, shelf one tap away", ["Arrival, finger dragged", "Shelf (#shelf)", "Open book, field as cover", "Repos window", "Camera on (fake camera)"]),
    "b": ("Direction B: one bone ink, shelf inside the card", ["Arrival, finger dragged", "Shelf scrolls in the card", "Open book, cover only as glyphs", "Repos window", "Camera on (fake camera)"]),
}
STEPS = ["1-arrival", "2-shelf", "3-book", "4-repos", "6-camera"]


def make_sheet(direction: str, title: str, labels: list[str]) -> Path:
    shots = [Image.open(SCREENS / f"{direction}-{step}-390x844.png").convert("RGB") for step in STEPS]
    shots = [s.resize((SHOT_WIDTH, round(s.height * SHOT_WIDTH / s.width)), Image.LANCZOS) for s in shots]
    shot_height = shots[0].height
    title_font = ImageFont.truetype(FONT, 20)
    label_font = ImageFont.truetype(FONT, 14)
    width = PAD * 2 + len(shots) * SHOT_WIDTH + (len(shots) - 1) * GAP
    height = PAD + 24 + GAP + 20 + LABEL_GAP + shot_height + PAD
    sheet = Image.new("RGB", (width, height), "#FFFFFF")
    draw = ImageDraw.Draw(sheet)
    draw.text((PAD, PAD), title, fill="#000000", font=title_font)
    top = PAD + 24 + GAP
    for k, (shot, label) in enumerate(zip(shots, labels)):
        x = PAD + k * (SHOT_WIDTH + GAP)
        draw.text((x, top), label, fill="#666666", font=label_font)
        sheet.paste(shot, (x, top + 20 + LABEL_GAP))
        draw.rectangle((x - 1, top + 31, x + SHOT_WIDTH, top + 32 + shot_height), outline="#E0E0E0")
    out = SCREENS / f"sheet-{direction}.png"
    sheet.save(out, optimize=True)
    return out


if __name__ == "__main__":
    for direction, (title, labels) in SHEETS.items():
        print(make_sheet(direction, title, labels))
