#!/usr/bin/env python3
"""Cache-busting for GitHub Pages.

Run before every commit:  python3 tools/stamp.py

- Adds ?v=<content hash> to every local file referenced from index.html and app.js,
  so the iPad must download a file again as soon as it changes (and only then).
- Writes the overall build id into index.html and version.json; the page checks
  version.json on open and reloads itself when a newer build is online.
"""
import hashlib, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = re.compile(r'''(?P<q>["'])(?P<path>(?:assets/[\w.\-]+|style\.css|app\.js|screens-data\.js|manifest\.webmanifest))(?:\?v=[0-9a-f]+)?(?P=q)''')


def h(path):
    return hashlib.sha1((ROOT / path).read_bytes()).hexdigest()[:8]


def stamp(text):
    return REF.sub(lambda m: f"{m['q']}{m['path']}?v={h(m['path'])}{m['q']}", text)


# app.js first (it references assets), then index.html (references app.js)
app = ROOT / 'app.js'
app.write_text(stamp(app.read_text()))

index = ROOT / 'index.html'
html = stamp(index.read_text())
files = sorted(set(m['path'] for m in REF.finditer(html)))
norm = re.sub(r"window\.Q_BUILD = '[0-9a-f]*'", "window.Q_BUILD = ''", html)
build = hashlib.sha1(''.join(h(f) for f in files).encode() + norm.encode()).hexdigest()[:8]
html = re.sub(r"window\.Q_BUILD = '[0-9a-f]*'", f"window.Q_BUILD = '{build}'", html)
index.write_text(html)

(ROOT / 'version.json').write_text(json.dumps({'v': build}) + '\n')
print('build', build, '—', len(files), 'files stamped')
