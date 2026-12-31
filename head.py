"""First setup of an app: writes manifest.webmanifest from index.html and adds the head lines.  python3 head.py <app> [...]
apps.json, "manifest": { "theme": "#rrggbb", "categories": ["games"], "display": "fullscreen" }, and "name" or "text" when the page's own do not fit.
The app opens on the first of "pages"; every page of the list gets the head lines."""
import html, json, re, sys
from pathlib import Path
here = Path(__file__).parent; apps = json.loads((here / "apps.json").read_text())
for app in sys.argv[1:]:
    a = apps[app]; m = a["manifest"]; root = here.parent / a.get("dir", app) / a.get("root", "."); p = root / a["pages"][0] / "index.html"; s = p.read_text()
    if 'rel="manifest"' in s: print(f"{app}: already has a manifest, left alone"); continue
    title = m.get("name") or html.unescape(re.search(r"<title>(.*?)</title>", s, re.S)[1]); found = [re.search(r'<meta name="description" content="([^"]*)"', q.read_text()) for q in (p, root / "index.html") if q.exists()]; text = m.get("text") or html.unescape(next(f for f in found if f)[1])
    d = m.get("display", "standalone")
    man = {"id": f"/{a['name']}/", "name": title, "short_name": title, "description": text, "lang": re.search(r'<html lang="([^"]+)"', s)[1], "start_url": "./" + a["pages"][0], "scope": "./", "display": d,
           **({"display_override": ["fullscreen", "standalone"]} if d == "fullscreen" else {}), **({"orientation": m["orientation"]} if "orientation" in m else {}), "background_color": m["theme"], "theme_color": m["theme"], "categories": m["categories"],
           "icons": [{"src": "icons/192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icons/512.png", "sizes": "512x512", "type": "image/png"}, {"src": "icons/mask.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}
    out = json.dumps(man, indent=2, ensure_ascii=False); out = re.sub(r"\{\n\s+(\"src\"[^}]*?)\n\s+\}", lambda x: "{ " + re.sub(r"\n\s+", " ", x[1]) + " }", out); out = re.sub(r"\[\n\s+(\"[^\]{]*?)\n\s+\]", lambda x: "[" + re.sub(r"\n\s+", " ", x[1]) + "]", out)
    (root / "manifest.webmanifest").write_text(out + "\n")
    for page in a["pages"]:
        p = root / page / "index.html"; s = p.read_text(); up = "../" * page.count("/")
        i = re.search(r'\n([ \t]*)<link rel="icon"(?:"[^"]*"|[^">])*>', s) or re.search(r"\n([ \t]*)<title>.*?</title>", s, re.S)
        add = [t for has, t in [('rel="icon"', f'<link rel="icon" type="image/png" href="{up}icons/192.png">'), ('rel="apple-touch-icon"', f'<link rel="apple-touch-icon" href="{up}icons/180.png">'), ('rel="manifest"', f'<link rel="manifest" href="{up}manifest.webmanifest">'), ('name="theme-color"', f'<meta name="theme-color" content="{m["theme"]}">')] if has not in s]
        s = s[:i.end()] + "".join(f"\n{i[1]}{x}" for x in add) + s[i.end():]
        line = f'<script defer src="{up}pwa.js"></script>'
        if "</head>" in s: s = s.replace("</head>", f"{i[1]}{line}\n</head>", 1)
        else: j = re.search(r'\n[ \t]*<link rel="manifest"[^>]*>', s); s = s[:j.end()] + f"\n{i[1]}{line}" + s[j.end():]  # </head> is optional in HTML
        p.write_text(s)
    print(f"{app}: ready")
