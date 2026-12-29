"""Builds both editions of the app from src/, each in Russian and in English (src/en.txt, translate.py).
index.html, en.html, sw.js and the files next to them: the site (GitHub Pages), an installable app that works offline.
claude/index.html: one file for a Claude artifact, which can also read a trend from a photo; the English page is inside it."""
import base64, hashlib, json, re, shutil
from pathlib import Path
from translate import Dictionary
VERSION = '1.59 (29.12.2026)'  # shown in the menu, change with every release
root = Path(__file__).parent
src, pwa = root / 'src', root / 'pwa'
read = lambda p: p.read_text(encoding='utf-8').rstrip('\n')
en = Dictionary(read(src / 'en.txt'))

def fill(page, parts):
    for mark, text in parts.items():
        assert page.count(mark) == 1, mark
        page = page.replace(mark, text)
    return page

def commands(lang):
    """src/cmd.txt in one language: a pair of columns, Russian and English, becomes one"""
    out, part = [], ''
    for line in read(src / 'cmd.txt').split('\n'):
        c = line.split('\t')
        if c[0][0] == '@':
            part = c[0]
        else:
            fixed = 1 if c[0][0] == '#' else 2 if part == '@ob' else 3
            c = c[:fixed] + c[fixed + lang :: 2]
        out.append('\t'.join(c))
    return '\n'.join(out)

def pages(text, lang):
    """The page of the site and the page for Claude; text(path) reads a source in the language of the page"""
    page = text(src / 'app.html') + '\n'
    styles = {'/*APP_CSS*/': read(src / 'app.css'), '/*SANDBOX_CSS*/': read(src / 'sandbox.css')}
    # <!--TOOLS_HTML--> is the place of src/tools.html, /*TOOLS_JS*/ of src/tools.js
    parts = {m[0]: text(src / f'{(m[1] or m[2]).lower()}.{"html" if m[1] else "js"}') for m in re.finditer(r'<!--(\w+)_HTML-->|/\*(\w+)_JS\*/', page)}
    page = fill(page, styles | parts)
    page = fill(page, {'<!--VERSION-->': VERSION, '/*WORDS*/': read(src / 'dict.txt'), '/*CMDS*/': commands(lang)})
    return (fill(page, {'<!--HEAD-->': fill(text(pwa / 'head.html'), {'/*FONTS*/': read(pwa / 'fonts.css')}), '<!--TAIL-->': text(pwa / 'tail.html')}),
            fill(page, {'<!--HEAD-->': text(src / 'head_claude.html'), '<!--TAIL-->\n': ''}))

def text(translate):
    """A number and its % sign stay in one line"""
    return lambda p: re.sub(r'(?<=\d) (?=%)', '\u00a0', translate(p)) if p.suffix == '.html' else translate(p)

site, claude = pages(text(read), 0)
site_en, claude_en = pages(text(lambda p: (en.js if p.suffix == '.js' else en.html)(read(p) + '\n').rstrip('\n')), 1)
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
