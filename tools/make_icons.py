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

BG_TOP = (255, 181, 71)
BG_BOTTOM = (248, 152, 32)
INK = (20, 27, 35)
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

    layer = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    s = CANVAS / 512.0

    def px(value):
        return round(value * s)

    # координаты в сетке 24×24, как у SVG-иконки
    def gx(value):
        return round(value / 24 * CANVAS)

    def gs(value):
        return max(1, round(value / 24 * CANVAS))

    # чашка-часы: вид сверху — круг, ручка, стрелки, блюдце
    stroke = gs(1.25)

    d.ellipse(
        (gx(3.5), gx(4), gx(18.5), gx(19)),
        outline=INK,
        width=stroke,
    )

    def bezier(points, steps=40):
        # points: 4 контрольные точки кубической кривой
        p0, p1, p2, p3 = points
        result = []
        for step in range(steps + 1):
            t = step / steps
            mt = 1 - t
            result.append(
                (
                    mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0],
                    mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1],
                )
            )
        return result

    def curve(stroke_points):
        points = [(gx(x), gx(y)) for x, y in stroke_points]
        d.line(points, fill=INK, width=stroke, joint="curve")
        for point in (points[0], points[-1]):
            r = stroke / 2
            d.ellipse((point[0] - r, point[1] - r, point[0] + r, point[1] + r), fill=INK)

    # ручка: два кубических сегмента, примыкают к ободу
    curve(bezier([(18.2, 9.3), (19.6, 9.4), (20.5, 10.3), (20.5, 11.5)]))
    curve(bezier([(20.5, 11.5), (20.5, 12.7), (19.6, 13.6), (18.2, 13.7)]))

    # стрелки
    for start_point, end_point in (
        ((11, 8), (11, 11.5)),
        ((11, 11.5), (13.6, 13.2)),
    ):
        curve([start_point, end_point])

    # блюдце
    curve([(6.5, 21), (19, 21)])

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
