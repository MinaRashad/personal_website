"""Make the white and purple pieces from the drawings in icons/chess pieces.

The bright green in the drawings is replaced with each team's colour.
Run it again after changing a drawing (needs Pillow: pip install pillow):

    python Projects/Chess/make-pieces.py
"""
from pathlib import Path
from PIL import Image

GREEN = (0x99, 0xE5, 0x50)
TEAMS = {"white": (0xFF, 0xF8, 0xEC), "purple": (0x6A, 0x3A, 0x9C)}

here = Path(__file__).resolve().parent
drawings = here.parent.parent / "icons" / "chess pieces"
(here / "pieces").mkdir(exist_ok=True)

for name in ["king", "queen", "rook", "bishop", "horse", "pawn"]:
    drawing = Image.open(drawings / f"{name}.png").convert("RGBA")
    for team, color in TEAMS.items():
        piece = drawing.copy()
        pixels = piece.load()
        for x in range(piece.width):
            for y in range(piece.height):
                if pixels[x, y][:3] == GREEN:
                    pixels[x, y] = (*color, pixels[x, y][3])
        piece.save(here / "pieces" / f"{team}-{name}.png")
