"""Generate recognition crops from the user's own 1920x1080 client captures."""
from pathlib import Path
from PIL import Image

folder = Path(__file__).resolve().parent / "templates"
crops = {
    "solo": ("solo", 336, 20, 49, 49),
    "soloBright": ("bright", 336, 20, 49, 49),
    "guest": ("guest", 336, 20, 49, 49),
    "guestCore": ("guest", 344, 28, 33, 33),
    "hint": ("chat", 384, 983, 103, 32),
    "leave": ("team", 1586, 996, 128, 35),
}
for name, (source, x, y, width, height) in crops.items():
    with Image.open(folder / (source + "-screen.png")) as image:
        if image.size != (1920, 1080):
            raise ValueError(f"{source} must be a 1920x1080 client capture")
        tile = image.crop((x, y, x + width, y + height))
        tile.convert("RGB").save(folder / (name + ".png"))
        print(name, tile.size)
