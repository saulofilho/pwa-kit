// Brings an app's Google Fonts into its own folder, with their licences:  node fonts.mjs <app>
// Then point the pages at <dir>/fonts.css instead of fonts.googleapis.com.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const here = import.meta.dirname, app = process.argv[2], a = JSON.parse(readFileSync(join(here, "apps.json")))[app];
const out = join(here, "..", a.dir ?? app, a.root ?? ".", a.fonts.dir); mkdirSync(out, { recursive: true });
const get = async (u) => { const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" } }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
const names = new Map(), families = new Set(), sheets = a.fonts.sets ?? { fonts: a.fonts.css }; // "sets": one sheet for each of the app's styles
for (const [sheet, address] of Object.entries(sheets)) {
  let css = await (await get(address)).text();
  for (const [, subset, body] of css.matchAll(/\/\* ([\w-]+) \*\/\s*(@font-face \{[^}]+\})/g)) {
    const v = (k) => body.match(new RegExp(`${k}: ([^;]+);`))[1], url = body.match(/url\(([^)]+)\)/)[1], family = v("font-family").replace(/'/g, "");
    families.add(family);
    if (!names.has(url)) names.set(url, `${family.toLowerCase().replace(/ /g, "-")}-${v("font-weight").replace(" ", "_")}${v("font-style") === "italic" ? "-italic" : ""}-${subset}.woff2`);
  }
  for (const [url, name] of names) css = css.replaceAll(url, name);
  if (css.includes("https://")) throw new Error(`some font of ${sheet} was left behind`);
  writeFileSync(join(out, `${sheet}.css`), css);
}
const twice = [...names.values()].filter((n, k, all) => all.indexOf(n) !== k); if (twice.length) throw new Error(`two fonts want the name ${twice}`);
let total = 0;
await Promise.all([...names].map(async ([url, name]) => { const b = Buffer.from(await (await get(url)).arrayBuffer()); if (b.toString("latin1", 0, 4) !== "wOF2") throw new Error(`${name} is not a woff2`); total += b.length; writeFileSync(join(out, name), b); }));
for (const f of families) { const id = f.toLowerCase().replace(/ /g, ""), from = (d) => get(`https://raw.githubusercontent.com/google/fonts/main/ofl/${d}/OFL.txt`); const ofl = await from(id).catch(() => from(id.replace(/display$/, ""))).catch(() => null);
  if (ofl) writeFileSync(join(out, `OFL-${id}.txt`), await ofl.text());
  else /* a few are Apache */ writeFileSync(join(out, `LICENSE-${id}.txt`), await (await get(`https://raw.githubusercontent.com/google/fonts/main/apache/${id}/LICENSE.txt`)).text()); }
console.log(`${app}: ${names.size} fonts, ${Math.round(total / 1000)} kB, ${families.size} licences`);
