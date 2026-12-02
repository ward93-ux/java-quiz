"""Генератор иконок приложения (PWA + apple-touch-icon).

Запуск:
    <python-с-Pillow> tools/make_icons.py

Рисует чашку кофе в фирменных цветах на тёмной плитке и сохраняет
набор PNG в icons/.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SCALE = 2  # рисуем в 2x и уменьшаем — сглаживание
SIZE = 512
CANVAS = SIZE * SCALE

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"

BG_TOP = (23, 32, 43)
BG_BOTTOM = (11, 15, 20)
ORANGE_LIGHT = (255, 181, 71)
ORANGE = (248, 152, 32)
ORANGE_DARK = (214, 122, 18)
WHITE = (232, 238, 245)


def vertical_gradient(width, height, top, bottom):
    image = Image.new("RGB", (1, height))
    for y in range(height):
        t = y / max(1, height - 1)
        image.putpixel(
            (0, y),
            tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)),
        )
    return image.resize((width, height), Image.BICUBIC).convert("RGBA")


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def draw_steam(draw, cx, top, bottom, amplitude, width):
    points = []
    steps = 40
    for i in range(steps + 1):
        t = i / steps
        y = top + (bottom - top) * t
        x = cx + amplitude * (1 - t * 0.35) * __import__("math").sin(t * 3.4 * 3.14159)
        points.append((x, y))
    draw.line(points, fill=(255, 255, 255, 120), width=width, joint="curve")


def build_icon(maskable=False):
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))

    # фон
    background = vertical_gradient(CANVAS, CANVAS, BG_TOP, BG_BOTTOM)
    canvas.paste(background, (0, 0))

    # тёплое свечение сверху
    glow = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(
        (-CANVAS // 4, -CANVAS // 2, CANVAS, CANVAS // 2),
        fill=(248, 152, 32, 46),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(80 * SCALE))
    canvas = Image.alpha_composite(canvas, glow)

    layer = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    s = CANVAS / 512.0

    def px(value):
        return round(value * s)

    # чашка
    cup = (px(146), px(212), px(330), px(362))
    d.rounded_rectangle(cup, radius=px(26), fill=ORANGE)

    # мягкий блик на чашке
    d.rounded_rectangle(
        (px(166), px(230), px(184), px(344)),
        radius=px(9),
        fill=(252, 186, 96),
    )

    # ручка
    d.arc(
        (px(298), px(248), px(396), px(328)),
        start=-82, end=82, fill=ORANGE, width=px(22),
    )

    # кофе (тёмная полоса сверху)
    d.rounded_rectangle(
        (px(146), px(212), px(330), px(238)),
        radius=px(14),
        fill=ORANGE_DARK,
    )

    # блюдце
    d.rounded_rectangle(
        (px(128), px(372), px(348), px(398)),
        radius=px(13),
        fill=(70, 82, 96),
    )

    # пар
    for offset, height in ((-52, 118), (0, 148), (52, 118)):
        draw_steam(
            d,
            cx=px(238 + offset),
            top=px(196 - height),
            bottom=px(196),
            amplitude=px(12),
            width=px(11),
        )

    canvas = Image.alpha_composite(canvas, layer)

    # маска-плитка
    if maskable:
        tile = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        tile.paste(canvas, (0, 0))
        inner = rounded_mask(CANVAS, 0)
        tile.putalpha(inner)
        canvas = tile
    else:
        mask = rounded_mask(CANVAS, round(CANVAS * 0.22))
        canvas.putalpha(Image.composite(canvas.getchannel("A"), Image.new("L", (CANVAS, CANVAS), 0), mask))

    return canvas


def save_resized(image, size, path, background=None):
    resized = image.resize((size, size), Image.LANCZOS)
    if background is not None:
        flat = Image.new("RGBA", resized.size, background)
        flat.alpha_composite(resized)
        resized = flat
    resized.save(path, "PNG", optimize=True)
    print("saved", path.relative_to(ROOT))


def main():
    OUT.mkdir(exist_ok=True)

    icon = build_icon()
    maskable_source = build_icon(maskable=True)

    # maskable: контент в безопасной зоне (80%), фон — сплошной
    maskable = Image.new("RGBA", (CANVAS, CANVAS), BG_BOTTOM + (255,))
    inner = maskable_source.resize((round(CANVAS * 0.82),) * 2, Image.LANCZOS)
    offset = (CANVAS - inner.width) // 2
    maskable.alpha_composite(inner, (offset, offset))

    for size in (512, 192, 180, 64, 32):
        save_resized(icon, size, OUT / f"icon-{size}.png")

    for size in (512, 192):
        save_resized(maskable, size, OUT / f"icon-maskable-{size}.png")


if __name__ == "__main__":
    main()
