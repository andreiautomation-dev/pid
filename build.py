"""Builds both editions of the app from src/, each in Russian and in English (src/en.txt, translate.py).
index.html, en.html, sw.js and the files next to them: the site (GitHub Pages), an installable app that works offline.
claude/index.html: one file for a Claude artifact, which can also read a trend from a photo; the English page is inside it."""
import base64, hashlib, json, shutil
from pathlib import Path
from translate import Dictionary
VERSION = '1.21 (24.12.2026)'  # shown in the menu, change with every release
root = Path(__file__).parent
src, pwa = root / 'src', root / 'pwa'
read = lambda p: p.read_text(encoding='utf-8').rstrip('\n')
en = Dictionary(read(src / 'en.txt'))

def fill(page, parts):
    for mark, text in parts.items():
        assert page.count(mark) == 1, mark
        page = page.replace(mark, text)
    return page

def pages(text):
    """The page of the site and the page for Claude; text(path) reads a source in the language of the page"""
    page = fill(text(src / 'app.html') + '\n', {'/*APP_CSS*/': read(src / 'app.css'), '/*CALC_JS*/': text(src / 'calc.js'), '/*SANDBOX_CSS*/': read(src / 'sandbox.css'), '<!--SANDBOX_HTML-->': text(src / 'sandbox.html'), '/*MODEL*/': text(src / 'model.js'),
        '/*APP_JS*/': text(src / 'app.js'), '/*SANDBOX_JS*/': text(src / 'sandbox.js'), '/*SEARCH_JS*/': text(src / 'search.js'), '/*SIEMENS_JS*/': text(src / 'siemens.js'), '<!--HOME_HTML-->': text(src / 'home.html'), '<!--SIGNALS_HTML-->': text(src / 'signals.html'), '/*SIGNALS_JS*/': text(src / 'signals.js'), '<!--TYPES_HTML-->': text(src / 'types.html'), '/*TYPES_JS*/': text(src / 'types.js'), '<!--WIRING_HTML-->': text(src / 'wiring.html'), '/*WIRING_JS*/': text(src / 'wiring.js'), '<!--TOOLS_HTML-->': text(src / 'tools.html'), '/*SENSORS_JS*/': text(src / 'sensors.js'), '/*TOOLS_JS*/': text(src / 'tools.js'), '<!--DIAG_HTML-->': text(src / 'diag.html'), '/*DIAG_DATA_JS*/': text(src / 'diag_data.js'), '/*DIAG_ROUTES_JS*/': text(src / 'diag_routes.js'), '/*DIAG_JS*/': text(src / 'diag.js'), '<!--SOURCES_HTML-->': text(src / 'sources.html'),
        '<!--MENU_HTML-->': text(src / 'menu.html'), '/*MENU_JS*/': text(src / 'menu.js')})
    page = fill(page, {'<!--VERSION-->': VERSION})
    return (fill(page, {'<!--HEAD-->': fill(text(pwa / 'head.html'), {'/*FONTS*/': read(pwa / 'fonts.css')}), '<!--TAIL-->': text(pwa / 'tail.html')}),
            fill(page, {'<!--HEAD-->': text(src / 'head_claude.html'), '<!--TAIL-->\n': ''}))

site, claude = pages(read)
site_en, claude_en = pages(lambda p: (en.js if p.suffix == '.js' else en.html)(read(p) + '\n').rstrip('\n'))
en.check()

(root / 'claude').mkdir(exist_ok=True)
inside = json.dumps(claude_en, ensure_ascii=False).replace('<', '\\u003c')
(root / 'claude/index.html').write_text(fill(claude, {'</body>': f'<script id="pageEn" type="application/json">{inside}</script>\n</body>'}), encoding='utf-8')

copied = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-180.png'] + sorted('fonts/' + f.name for f in (pwa / 'fonts').glob('*.woff2'))
(root / 'fonts').mkdir(exist_ok=True)
for f in copied + ['fonts/OFL.txt']:
    shutil.copyfile(pwa / f, root / f)
sw = read(pwa / 'sw.js') + '\n'
digest = lambda f: 'sha256-' + base64.b64encode(hashlib.sha256((root / f).read_bytes()).digest()).decode()
hashes = {f: digest(f) for f in copied}
build = hashlib.sha256((site + site_en + sw + json.dumps(hashes)).encode()).hexdigest()[:12]  # the page and sw.js compare it
for f, page in {'index.html': site, 'en.html': site_en}.items():
    (root / f).write_text(fill(page, {'__BUILD__': build}), encoding='utf-8')
hashes = {'index.html': digest('index.html'), 'en.html': digest('en.html'), **hashes}
(root / 'sw.js').write_text(fill(sw, {'__BUILD__': build, '__FILES__': json.dumps(hashes, indent=2)}), encoding='utf-8')
print('site', build, len(hashes), 'files', sum((root / f).stat().st_size for f in hashes) // 1024, 'KB; claude', (root / 'claude/index.html').stat().st_size // 1024, 'KB')
