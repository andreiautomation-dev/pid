"""The English edition: replaces the Russian texts of a source file by the dictionary src/en.txt.
The dictionary holds pairs of lines, Russian and English, with an empty line between the pairs.
A text is what stands between tags, in an attribute or in a string of a script; b, sub, a and the like stay inside it.
Spaces around a text stay as they are; a space at the start of an English line is kept. "=" leaves the Russian text.
A text without a pair, or a pair without a text, stops the build: so nothing stays untranslated after an edit."""
import re

RU = re.compile('[А-Яа-яЁё«»]')
INLINE = r'/?(?:sub|sup|b|i|a|wbr|code|br)\b'
HARD = re.compile(rf'<!--.*?-->|<(script|style|pre)\b[^<>]*>.*?</\1>|<(?!{INLINE})[^<>]*>', re.S)
ATTR = re.compile(r'(?<=[ \n])((?:aria-label|placeholder|title|content|alt|label|value)=")([^"]*)(?=")')


class Dictionary:
    def __init__(self, text):
        pairs = [b.split('\n') for b in text.strip('\n').split('\n\n')]
        for p in pairs:
            assert len(p) == 2 and p[1], f'not a pair: {p}'
        self.en = dict(pairs)
        assert len(self.en) == len(pairs), 'twice: ' + str([p[0] for p in pairs if [q[0] for q in pairs].count(p[0]) > 1])
        self.used, self.missing = set(), []

    def word(self, text):
        """One text with its spaces: the lines are looked up one by one"""
        if '\n' in text:
            return '\n'.join(map(self.word, text.split('\n')))
        key = text.strip(' ')
        if not RU.search(key):
            return text
        self.used.add(key)
        if key not in self.en:
            self.missing.append(key)
            return text
        en = self.en[key]
        return text if en == '=' else text.replace(key, en, 1)

    def check(self):
        assert not self.missing, 'no translation in src/en.txt:\n' + '\n'.join(dict.fromkeys(self.missing))
        assert not set(self.en) - self.used, 'not in the sources any more:\n' + '\n'.join(set(self.en) - self.used)

    def markup(self, text, word):
        out, at = [], 0
        for m in HARD.finditer(text):
            out += [word(text[at:m.start()]), self.tag(m[0], m[1], word)]
            at = m.end()
        return ''.join(out) + word(text[at:])

    def tag(self, t, name, word):
        if t.startswith('<!--') or name == 'style':
            return t
        if name == 'script':
            head = t.index('>') + 1
            return t[:head] + self.js(t[head:-9]) + t[-9:]
        if name == 'pre':  # program text: only the comments, in the same columns
            return re.sub(r'(?<=/\* )(.*?)( *)(?= \*/)', lambda m: self.word(m[1]).ljust(len(m[0])), t)
        return ATTR.sub(lambda m: m[1] + word(m[2]), t)

    def html(self, text):
        """A decimal comma becomes a point where the text has only numbers and symbols"""
        point = lambda t: self.word(t) if RU.search(t) else re.sub(r'(?<=\d),(?=\d)', '.', t)
        return self.markup(text, point).replace('<html lang="ru">', '<html lang="en">')

    def js(self, t):
        """Strings, templates and regular expressions; comments and code stay"""
        out, last = [], 0

        def put(a, b, quote=''):
            nonlocal last
            new = self.markup(t[a:b], self.word)
            if quote == "'" and new != t[a:b]:
                new = re.sub(r"(?<!\\)'", r"\\'", new)
            out.extend((t[last:a], new))
            last = b

        def template(i):
            s = i
            while t[i] != '`':
                if t[i] == '\\':
                    i += 2
                elif t.startswith('${', i):
                    put(s, i)
                    s = i = code(i + 2, True)
                else:
                    i += 1
            put(s, i)
            return i + 1

        def code(i, inner=False):
            depth, before = 0, ''  # the last sign tells a regular expression from a division
            while i < len(t):
                c = t[i]
                if t.startswith('//', i):
                    i = t.index('\n', i)
                elif t.startswith('/*', i):
                    i = t.index('*/', i) + 2
                elif c in '\'"':
                    j = i + 1
                    while t[j] != c:
                        j += 2 if t[j] == '\\' else 1
                    put(i + 1, j, c)
                    i, before = j + 1, 'x'
                elif c == '`':
                    i, before = template(i + 1), 'x'
                elif c == '/' and (not before or before in '(,=:[!&|?{};+'):
                    j, group = i + 1, False
                    while t[j] != '/' or group:
                        group = t[j] == '[' or (group and t[j] != ']')
                        j += 2 if t[j] == '\\' else 1
                    put(i, j + 1)
                    i, before = j + 1, 'x'
                else:
                    if c == '}' and inner and not depth:
                        return i + 1
                    depth += (c == '{') - (c == '}')
                    if not c.isspace():
                        before = c
                    i += 1
            return i

        code(0)
        return ''.join(out) + t[last:]
