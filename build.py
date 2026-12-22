"""Builds both editions of the app from src/.
index.html, sw.js and the files next to them: the site (GitHub Pages), an installable app that works offline.
claude/index.html: one file for a Claude artifact, which can also read a trend from a photo."""
import base64, hashlib, json, shutil
from pathlib import Path
VERSION = '1.6 от 22.12.2026'  # shown in the menu, change with every release
root = Path(__file__).parent
src, pwa = root / 'src', root / 'pwa'
read = lambda p: p.read_text(encoding='utf-8').rstrip('\n')

def fill(page, parts):
    for mark, text in parts.items():
        assert page.count(mark) == 1, mark
        page = page.replace(mark, text)
    return page

page = fill(read(src / 'app.html') + '\n', {'/*APP_CSS*/': read(src / 'app.css'), '/*CALC_JS*/': read(src / 'calc.js'), '/*SANDBOX_CSS*/': read(src / 'sandbox.css'), '<!--SANDBOX_HTML-->': read(src / 'sandbox.html'), '/*MODEL*/': read(src / 'model.js'),
    '/*APP_JS*/': read(src / 'app.js'), '/*SANDBOX_JS*/': read(src / 'sandbox.js'), '/*SEARCH_JS*/': read(src / 'search.js'), '/*SIEMENS_JS*/': read(src / 'siemens.js'),
    '<!--MENU_HTML-->': read(src / 'menu.html'), '/*MENU_JS*/': read(src / 'menu.js')})
page = fill(page, {'<!--VERSION-->': VERSION})

(root / 'claude').mkdir(exist_ok=True)
(root / 'claude/index.html').write_text(fill(page, {'<!--HEAD-->': read(src / 'head_claude.html'), '<!--TAIL-->\n': ''}), encoding='utf-8')

site = fill(page, {'<!--HEAD-->': fill(read(pwa / 'head.html'), {'/*FONTS*/': read(pwa / 'fonts.css')}), '<!--TAIL-->': read(pwa / 'tail.html')})
copied = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-180.png'] + sorted('fonts/' + f.name for f in (pwa / 'fonts').glob('*.woff2'))
(root / 'fonts').mkdir(exist_ok=True)
for f in copied + ['fonts/OFL.txt']:
    shutil.copyfile(pwa / f, root / f)
sw = read(pwa / 'sw.js') + '\n'
digest = lambda f: 'sha256-' + base64.b64encode(hashlib.sha256((root / f).read_bytes()).digest()).decode()
hashes = {f: digest(f) for f in copied}
build = hashlib.sha256((site + sw + json.dumps(hashes)).encode()).hexdigest()[:12]  # the page and sw.js compare it
(root / 'index.html').write_text(fill(site, {'__BUILD__': build}), encoding='utf-8')
hashes = {'index.html': digest('index.html'), **hashes}
(root / 'sw.js').write_text(fill(sw, {'__BUILD__': build, '__FILES__': json.dumps(hashes, indent=2)}), encoding='utf-8')
print('site', build, len(hashes), 'files', sum((root / f).stat().st_size for f in hashes) // 1024, 'KB; claude', (root / 'claude/index.html').stat().st_size // 1024, 'KB')
