// Writes sw.js and pwa.js into each app of apps.json.
//   node build.mjs [app ...]          build (all apps when none is named)
//   node build.mjs --check [app ...]  only say which ones are out of date
import { readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
const here = import.meta.dirname, apps = JSON.parse(readFileSync(join(here, "apps.json")));
const args = process.argv.slice(2), check = args.includes("--check"), want = args.filter((a) => a !== "--check");
const sw = readFileSync(join(here, "sw.template.js"), "utf8"), pwa = readFileSync(join(here, "pwa.template.js"), "utf8");
const always = [/(^|\/)\./, /\.md$/i, /(^|\/)LICEN[CS]E/, /^sw\.js$/, /OFL.*\.txt$/, /THREE-LICENSE$/, /^icons\/icon\.svg$/];
// only Latin fonts are stored; the other alphabets still load when online
const alphabet = /-(cyrillic|cyrillic-ext|greek|greek-ext|vietnamese|math|symbols|symbols2)\.woff2$/;
const swap = (text, x, y) => { if (!text.includes(x)) throw new Error(`the template changed: ${x}`); return text.replace(x, () => y); };
// "lazy": a pattern for files too heavy to store at once. Each is kept after the first time it is opened.
const lazily = (t, pattern) => swap(swap(t, "const stored =", `const LAZY = new RegExp(${JSON.stringify(pattern)}); // too heavy to store at once: kept after the first time\nconst stored =`), "ours.has(key)", "(ours.has(key) || LAZY.test(key))");
// "pieces": for apps with <video> or <audio> files, which ask for a piece at a time. Safari only plays when it gets one
const pieces = (t) => swap(t, "copy = () => cache.match(key, { ignoreVary: true })", "copy = async () => piece(e.request, await cache.match(key, { ignoreVary: true }))") + `
// video and audio ask for a piece of the file
async function piece(request, r) {
  const m = /^bytes=(\\d+)-(\\d*)$/.exec(request.headers.get("range") ?? ""); if (!r || !m) return r;
  const b = await r.arrayBuffer(), from = +m[1], to = Math.min(m[2] ? +m[2] : Infinity, b.byteLength - 1);
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": \`bytes */\${b.byteLength}\` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { "Content-Type": r.headers.get("content-type") ?? "", "Content-Range": \`bytes \${from}-\${to}/\${b.byteLength}\`, "Accept-Ranges": "bytes" } });
}
`;
let old = 0;
for (const app of want.length ? want : Object.keys(apps)) {
  const a = apps[app]; if (!a) throw new Error(`${app} is not in apps.json`);
  const root = join(here, "..", a.dir ?? app, a.root ?? "."), skip = [...always, alphabet, ...(a.skip ?? []).map((s) => new RegExp(s))];
  const put = (f, text) => { const p = join(root, f), now = existsSync(p) ? readFileSync(p, "utf8") : ""; if (now === text) return; if (check) { old++; console.log(`${app}/${f} is out of date`); } else writeFileSync(p, text); };
  for (const p of a.pages) if (!readFileSync(join(root, p, "index.html"), "utf8").includes("pwa.js\"")) throw new Error(`${app}/${p}index.html does not load pwa.js`);
  put("pwa.js", pwa);
  const files = execFileSync("git", ["-C", root, "ls-files", "-coz", "--exclude-standard", "."], { encoding: "utf8" }).split("\0")
    .filter((f) => f && existsSync(join(root, f)) && !skip.some((s) => s.test(f))).sort().concat(a.extra ?? []); // extra: files the app borrows from a neighbour folder
  let mine = a.lazy ? lazily(sw, a.lazy) : sw; if (a.pieces) mine = pieces(mine);
  const h = createHash("sha256").update(mine); for (const f of files) h.update(f).update(readFileSync(join(root, f)));
  const list = files.map((f) => f.replace(/(^|\/)index\.html$/, "$1") || "./");
  put("sw.js", mine.replace("__PREFIX__", JSON.stringify(`${a.name}-offline-`)).replace("__VERSION__", JSON.stringify(h.digest("hex").slice(0, 12))).replace("__FILES__", () => JSON.stringify(list, null, 1).replace(/\n\]/, "\n]")));
  console.log(`${app}: ${files.length} files, ${Math.round(files.reduce((t, f) => t + statSync(join(root, f)).size, 0) / 1000)} kB offline`);
}
process.exit(old ? 1 : 0);
