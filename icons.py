"""Draws an app's icons from its own art:  ../.venv/bin/python icons.py <app> [...]
apps.json, "icon":
  "ground"  colour behind the art, or bands from the top: [["#sky", 0], ["#sea", 10]] (colour, first cell)
  "svg"     the drawing (default favicon.svg), on a square of "cells" cells (default 16)
  "bleed"   the drawing fills the square; "align": "left" keeps it on the left edge of the mask icon
  "mask"    "full": the drawing fills the mask icon too, for art that can lose its edges
  "png"     a small picture instead, whole pixels ("cells" is its real side); "cover" crops it to fill the square,
            "crop": [x, y, side] takes only a part of it"""
import json, math, re, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image
here = Path(__file__).parent; apps = json.loads((here / "apps.json").read_text())
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
# name, side, how much of it the art takes. The mask one keeps the art inside the 80% circle.
SIZES = [("512", 512, 448), ("mask", 512, 320), ("192", 192, 160), ("180", 180, 160)]
def save(im, p):
    p.parent.mkdir(exist_ok=True); im = im.convert("RGB")
    if len(im.getcolors(99999) or []) in range(1, 200): im = im.quantize(256, dither=Image.Dither.NONE)
    im.save(p, optimize=True)
page, todo, y, count = "", [], 0, 0
for app in sys.argv[1:]:
    a = apps[app]; i = a["icon"]; root = here.parent / a.get("dir", app) / a.get("root", "."); n = i.get("cells", 16); x = 0; count += 1
    if "png" in i:
        src = Image.open(root / i["png"]).convert("RGBA"); c = i.get("crop")
        src = (src.crop((c[0], c[1], c[0] + c[2], c[1] + c[2])) if c else src).resize((n, n), Image.NEAREST)
        for name, side, art in SIZES:
            fit = side / n; k = math.ceil(fit) if i.get("cover") else (3 if name == "mask" and n == 120 else max(1, math.floor(fit)))
            if i.get("cover") and side < n: big = src.resize((side, side), Image.LANCZOS)
            elif not i.get("cover") and side < 2 * n: big = src.resize((n * 8, n * 8), Image.NEAREST).resize((side, side), Image.LANCZOS)  # no whole number fits
            else: big = src.resize((n * k, n * k), Image.NEAREST)
            im = Image.new("RGBA", (side, side), i.get("ground", "#000")); o = (side - big.width) // 2
            im.paste(big, (o, o), big); save(im, root / "icons" / f"{name}.png")
        continue
    svg = (root / i.get("svg", "favicon.svg")).read_text().strip()
    for name, side, art in SIZES:
        cell = (side if i.get("bleed") and name != "mask" else side if i.get("mask") == "full" else 384 if i.get("bleed") else art) // n; art = cell * n; o = (side - art) // 2; left = 0 if i.get("align") == "left" else o
        g = i["ground"]
        if isinstance(g, list): g = "linear-gradient(" + ",".join(f"{c} {0 if k == 0 else o + s * cell}px,{c} {side if k == len(g) - 1 else o + g[k + 1][1] * cell}px" for k, (c, s) in enumerate(g)) + ")"
        page += f'<div style="position:absolute;left:{x}px;top:{y}px;width:{side}px;height:{side}px;background:{g};overflow:hidden">' + re.sub(r"<svg ", f'<svg style="position:absolute;left:{left}px;top:{o}px;width:{art}px;height:{art}px" ', svg, count=1) + "</div>"
        todo.append((root / "icons" / f"{name}.png", x, y, side)); x += side
    y += 512
if todo:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        (Path(t) / "p.html").write_text(f'<!DOCTYPE html><meta charset="utf-8"><body style="margin:0">{page}')
        subprocess.run([CHROME, "--headless=new", "--no-first-run", "--force-color-profile=srgb", "--force-device-scale-factor=1", f"--user-data-dir={t}/c", f"--window-size=1400,{y + 200}", f"--screenshot={t}/p.png", f"file://{t}/p.html"], check=True, capture_output=True)
        sheet = Image.open(f"{t}/p.png")
        for p, x, y, s in todo: save(sheet.crop((x, y, x + s, y + s)), p)
print(f"icons for {count} apps")
