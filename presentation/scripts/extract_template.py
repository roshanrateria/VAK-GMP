import json
import zipfile
from pathlib import Path
from PIL import Image

PRES_DIR = Path(__file__).resolve().parent.parent
TEMPLATE_PPTX = PRES_DIR / "[PUB] Built With Gemini _ Idea Submission Template.pptx"
OUT_DIR = PRES_DIR / "assets" / "template"
OUT_DIR.mkdir(parents=True, exist_ok=True)

SLIDE_W_IN = 13.333
SLIDE_H_IN = 7.5


def is_non_white_row(img: Image.Image, y: int, threshold: int = 246) -> bool:
    w, _ = img.size
    px = img.load()
    # Sample every 4 pixels across width for speed
    for x in range(0, w, 4):
        r, g, b = px[x, y][:3]
        if r < threshold or g < threshold or b < threshold:
            return True
    return False


def find_bands(img: Image.Image) -> list[tuple[int, int]]:
    _, h = img.size
    bands = []
    in_band = False
    start = 0
    for y in range(h):
        active = is_non_white_row(img, y)
        if active and not in_band:
            in_band = True
            start = y
        elif not active and in_band:
            in_band = False
            bands.append((start, y - 1))
    if in_band:
        bands.append((start, h - 1))
    return bands


def main() -> None:
    if not TEMPLATE_PPTX.exists():
        raise FileNotFoundError(f"Template PPTX not found: {TEMPLATE_PPTX}")

    with zipfile.ZipFile(TEMPLATE_PPTX) as z:
        (OUT_DIR / "_raw_header_footer.png").write_bytes(z.read("ppt/media/image1.png"))
        (OUT_DIR / "_raw_slide1.png").write_bytes(z.read("ppt/media/image2.png"))
        (OUT_DIR / "_raw_slide12.png").write_bytes(z.read("ppt/media/image3.png"))

    img1 = Image.open(OUT_DIR / "_raw_slide1.png").convert("RGBA")
    img_hf = Image.open(OUT_DIR / "_raw_header_footer.png").convert("RGBA")
    img12 = Image.open(OUT_DIR / "_raw_slide12.png").convert("RGBA")

    w, h = img1.size  # 2048 x 1152

    # Slide 1 hero band (top half of image2.png)
    s1_bands = find_bands(img1)
    # Merge bands in top 60% of slide 1
    top_bands = [b for b in s1_bands if b[0] < int(h * 0.65)]
    hero_bottom = max(b[1] for b in top_bands) + 8 if top_bands else int(h * 0.56)
    hero_bottom = min(h, hero_bottom)
    slide1_hero = img1.crop((0, 0, w, hero_bottom))
    slide1_hero.save(OUT_DIR / "slide1_hero.png")

    # Slides 2-11 header & footer bands from image1.png
    hf_bands = find_bands(img_hf)
    top_hf = [b for b in hf_bands if b[0] < int(h * 0.25)]
    bot_hf = [b for b in hf_bands if b[0] > int(h * 0.75)]

    header_bottom = (max(b[1] for b in top_hf) + 6) if top_hf else int(h * 0.105)
    footer_top = (min(b[0] for b in bot_hf) - 4) if bot_hf else int(h * 0.96)

    header_bar = img_hf.crop((0, 0, w, header_bottom))
    header_bar.save(OUT_DIR / "header_bar.png")

    footer_bar = img_hf.crop((0, footer_top, w, h))
    footer_bar.save(OUT_DIR / "footer_bar.png")

    # Slide 12 full-bleed thank you
    img12.save(OUT_DIR / "slide12_thankyou.png")

    metrics = {
        "sourceWidthPx": w,
        "sourceHeightPx": h,
        "slideWIn": SLIDE_W_IN,
        "slideHIn": SLIDE_H_IN,
        "slide1HeroPx": [w, hero_bottom],
        "slide1HeroHIn": round((hero_bottom / h) * SLIDE_H_IN, 4),
        "headerPx": [w, header_bottom],
        "headerHIn": round((header_bottom / h) * SLIDE_H_IN, 4),
        "footerStartPx": footer_top,
        "footerHIn": round(((h - footer_top) / h) * SLIDE_H_IN, 4),
        "footerYIn": round((footer_top / h) * SLIDE_H_IN, 4),
    }

    (OUT_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print("Extracted template chrome cleanly:")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
