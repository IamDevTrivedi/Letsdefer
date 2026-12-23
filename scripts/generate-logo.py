#!/usr/bin/env python3
"""Generate the Lets Defer logo assets.

A non-text, black-and-white mark: a speech bubble containing a clock (reminder)
with a notification dot (a Defer firing).

Requires Pillow (`pip install pillow`). Run from anywhere:

    python3 scripts/generate-logo.py
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

BLACK = (0, 0, 0, 255)        # #000000
WHITE = (255, 255, 255, 255)  # #ffffff

OUT_DIR = Path(__file__).resolve().parent.parent / "docs" / "assets"
SUPERSAMPLE = 4


def _polar(cx: float, cy: float, radius: float, degrees: float) -> tuple[float, float]:
    angle = math.radians(degrees)
    return (cx + radius * math.cos(angle), cy + radius * math.sin(angle))


def _rounded_line(
    draw: ImageDraw.ImageDraw,
    start: tuple[float, float],
    end: tuple[float, float],
    width: int,
    fill: tuple[int, int, int, int],
) -> None:
    draw.line([start, end], fill=fill, width=width)
    for x, y in (start, end):
        r = width / 2
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def render_logo(size: int = 1024) -> Image.Image:
    """Render the square logo at the requested pixel size."""
    n = size * SUPERSAMPLE
    img = Image.new("RGBA", (n, n), BLACK)
    draw = ImageDraw.Draw(img)

    def u(value: float) -> float:
        return value * n

    # Speech bubble body.
    x0, y0, x1, y1 = u(0.155), u(0.205), u(0.805), u(0.745)
    draw.rounded_rectangle([x0, y0, x1, y1], radius=u(0.135), fill=WHITE)

    # Bubble tail (bottom-left) with a softly rounded tip.
    tail_tip = (x0 + u(0.045), y1 + u(0.085))
    draw.polygon(
        [
            (x0 + u(0.075), y1 - u(0.13)),
            tail_tip,
            (x0 + u(0.235), y1 - u(0.015)),
        ],
        fill=WHITE,
    )
    tip_r = u(0.018)
    draw.ellipse(
        [tail_tip[0] - tip_r, tail_tip[1] - tip_r, tail_tip[0] + tip_r, tail_tip[1] + tip_r],
        fill=WHITE,
    )

    # Clock hands, cut out of the bubble in ink.
    cx, cy = u(0.48), u(0.47)
    hand_width = int(u(0.068))
    _rounded_line(draw, (cx, cy), _polar(cx, cy, u(0.168), 270), hand_width, BLACK)
    _rounded_line(draw, (cx, cy), _polar(cx, cy, u(0.122), 28), hand_width, BLACK)

    # Notification dot, top-right: white with a black halo that bites into the bubble corner.
    nx, ny = u(0.72), u(0.28)
    halo = u(0.158)
    draw.ellipse([nx - halo, ny - halo, nx + halo, ny + halo], fill=BLACK)
    dot = u(0.122)
    draw.ellipse([nx - dot, ny - dot, nx + dot, ny + dot], fill=WHITE)

    # Hub on the clock.
    hub = u(0.050)
    draw.ellipse([cx - hub, cy - hub, cx + hub, cy + hub], fill=BLACK)

    return img.resize((size, size), Image.LANCZOS)


def render_description_picture() -> Image.Image:
    """Render the 640x360 banner required by BotFather's Description picture."""
    width, height = 640, 360
    canvas = Image.new("RGBA", (width, height), BLACK)
    mark_size = 420
    mark = render_logo(mark_size)
    canvas.alpha_composite(mark, ((width - mark_size) // 2, (height - mark_size) // 2))
    return canvas


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    master = render_logo(1024)
    master.save(OUT_DIR / "letsdefer-logo.png", optimize=True)
    master.resize((512, 512), Image.LANCZOS).save(
        OUT_DIR / "letsdefer-logo-512.png", optimize=True
    )
    render_description_picture().save(
        OUT_DIR / "letsdefer-logo-description.png", optimize=True
    )
    print(f"Wrote {OUT_DIR / 'letsdefer-logo.png'} (1024x1024)")
    print(f"Wrote {OUT_DIR / 'letsdefer-logo-512.png'} (512x512)")
    print(f"Wrote {OUT_DIR / 'letsdefer-logo-description.png'} (640x360)")


if __name__ == "__main__":
    main()
