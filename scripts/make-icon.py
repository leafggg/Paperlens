from pathlib import Path

from PIL import Image, ImageDraw


scale = 4
size = 256
image = Image.new("RGBA", (size * scale, size * scale), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)


def box(values):
    return tuple(int(value * scale) for value in values)


draw.rounded_rectangle(
    box((4, 4, 252, 252)),
    radius=54 * scale,
    fill="#F7F5EF",
    outline="#DBDDD3",
    width=2 * scale,
)

draw.rounded_rectangle(
    box((57, 72, 181, 187)),
    radius=9 * scale,
    fill="#AAB5A1",
)
draw.rounded_rectangle(
    box((67, 64, 191, 179)),
    radius=9 * scale,
    fill="#7D8F73",
)
draw.rounded_rectangle(
    box((77, 56, 201, 171)),
    radius=9 * scale,
    fill="#FFF",
    outline="#40513A",
    width=3 * scale,
)

draw.rounded_rectangle(box((96, 86, 181, 93)), 3 * scale, fill="#40513A")
draw.rounded_rectangle(box((96, 104, 173, 110)), 3 * scale, fill="#66745E")
draw.rounded_rectangle(box((96, 124, 181, 129)), 2 * scale, fill="#B5B9B1")
draw.rounded_rectangle(box((96, 140, 181, 145)), 2 * scale, fill="#B5B9B1")
draw.rounded_rectangle(box((96, 156, 154, 161)), 2 * scale, fill="#B5B9B1")

draw.ellipse(box((171, 29, 216, 74)), fill="#E67355")
draw.line(
    box((183, 51, 204, 51)),
    fill="#FFFFFF",
    width=4 * scale,
)
draw.line(
    box((193.5, 41, 193.5, 62)),
    fill="#FFFFFF",
    width=4 * scale,
)

image = image.resize((size, size), Image.Resampling.LANCZOS)
assets = Path(__file__).resolve().parent.parent / "assets"
assets.mkdir(parents=True, exist_ok=True)
image.save(assets / "paperlens-icon.png")
image.save(
    assets / "paperlens-icon.ico",
    format="ICO",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
