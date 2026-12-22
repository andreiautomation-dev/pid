/* Search in the handbook. Sections that hold every word stay with the found place under the title, the rest hide.
   In an opened section the words are marked (CSS highlights: the text itself is not touched) */
window.pidFind = (() => {
  const $ = (id) => document.getElementById(id),
    box = $('q'),
    info = $('qInfo'),
    list = document.querySelector('#ref .acc-list');
  const BLOCK = 'p,li,td,th,h4,h5,figcaption,.block-formula,pre,summary,div',
    END =
      /(иями|ями|ами|ого|его|ому|ему|ыми|ими|ией|иях|ах|ях|ов|ев|ей|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ом|ем|ам|ям|ия|ии|ию|[аяоеыиуюьй]|(?<=[a-z]{3})s)$/;
  const low = (s) => s.toLowerCase().replaceAll('ё', 'е'),
    esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* Different names of one thing in both languages, by the beginnings of the words: any of them finds all */
  const SAME = [
    'мертв зон, зон нечувств, deadband, dead band, dead zone, deadzone',
    'мертв врем, запаздыв, dead time, deadtime, delay',
    'автонастр, самонастр, автотюн, autotun, auto-tun, pretuning, fine tuning',
    'автоколеб, колеб, раскачив, раскачк, hunting, oscillat, cycling, limit cycle',
    'перерегулир, заброс, overshoot',
    'залипа, stiction, stick',
    'люфт, backlash',
    'насыщен, windup, anti-windup, saturat',
    'упрежден, feedforward, feed-forward',
    'каскад, cascade',
    'безударн, bumpless',
    'уставк, уставок, setpoint, set point',
    'статическ ошибк, не доходит, не держ, не достига, offset, steady-state error, constant error',
    'обратн действ, противоположн сторон, инверси, invert, inversion, revers, opposite direction',
    'настройк, настроек, tuning, tune',
    'задвижк, задвижек, клапан, valve',
    'уровен, уровн, level',
    'температур, temperature',
    'давлен, pressure',
    'расход, flow',
    'шум, noise',
    'фильтр, filter',
    'такт, период опрос, дискретизац, sampling, sample time, call interval',
    'ручн, manual',
  ].map((s) => s.split(', ').map((x) => x.split(' ')));
  const SMALL = /^(а|в|во|и|из|как|на|не|о|об|от|по|при|с|со|у|что|the|a|an|of|to|in|on|for|is|and|or|at|with|by|it|how|what)$/;
  let index = null,
    timer = 0;

  /* A word matches from its beginning, in any grammatical form; one or two Latin letters (Ti, PB) only as a whole */
  function matcher(word) {
    const base = word.length > 3 ? word.replace(END, '') : word,
      whole = /^[a-z]{1,2}$/.test(word);
    return new RegExp('(?<![\\p{L}\\p{N}])' + esc(base.length < 3 ? word : base) + (whole ? '(?![\\p{L}\\p{N}])' : '[\\p{L}]*'), 'gu');
  }
  /* The query as patterns: a known name with all its synonyms is one of them */
  function patterns(q) {
    const out = [];
    for (let i = 0; i < q.length;) {
      let len = 0,
        group = null;
      for (const g of SAME)
        for (const p of g) if (p.length > len && p.every((w, k) => q[i + k]?.startsWith(w))) [len, group] = [p.length, g];
      if (group) {
        out.push(
          new RegExp(`(?<![\\p{L}\\p{N}])(?:${group.map((p) => p.map((w) => esc(w) + '\\p{L}*').join('[\\s-]+')).join('|')})`, 'gu'),
        );
        i += len;
      } else if (SMALL.test(q[i]) && q.length > 1) i++;
      else out.push(matcher(q[i++]));
    }
    return out;
  }
  /* Text of a section by blocks; a table row is one block. parts keep the way back to the text nodes */
  function build() {
    return [...list.querySelectorAll(':scope > details')].map((el) => {
      const small = el.querySelector('summary small'),
        blocks = [],
        by = new Map(),
        w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const n = w.currentNode,
          p = n.parentElement;
        if (!n.data.trim() || p.closest('svg, button')) continue;
        const cell = p.closest('small') || p.closest(BLOCK),
          key = p.closest('small') || p.closest('tr') || cell;
        let b = by.get(key);
        if (!b) {
          b = { el: key, text: '', parts: [], cell };
          by.set(key, b);
          blocks.push(b);
        }
        if (b.cell !== cell) {
          b.text += ' · ';
          b.cell = cell;
        }
        b.parts.push([b.text.length, n]);
        b.text += n.data;
      }
      for (const b of blocks) b.low = low(b.text);
      return { el, small, plain: small.innerHTML, blocks };
    });
  }
  const hits = (b, words) => words.flatMap((r) => [...b.low.matchAll(r)].map((m) => [m.index, m.index + m[0].length]));
  function range(b, [from, to]) {
    const at = (i) => {
      let k = b.parts.length - 1;
      while (k && b.parts[k][0] > i) k--;
      const [s, n] = b.parts[k];
      return [n, Math.min(n.length, i - s)];
    };
    const r = new Range();
    r.setStart(...at(from));
    const [n, o] = at(to - 1);
    r.setEnd(n, Math.min(n.length, o + 1));
    return r;
  }
  function snippet(b, words) {
    const all = hits(b, words).sort((x, y) => x[0] - y[0]),
      from = all[0][0] < 60 ? 0 : b.text.lastIndexOf(' ', all[0][0] - 30) + 1,
      to = Math.min(b.text.length, from + 130),
      out = document.createDocumentFragment();
    let i = from;
    if (from) out.append('… ');
    for (const [x, y] of all) {
      if (x < i || y > to) continue;
      const m = document.createElement('mark');
      m.textContent = b.text.slice(x, y);
      out.append(b.text.slice(i, x), m);
      i = y;
    }
    out.append(b.text.slice(i, to) + (to < b.text.length ? '…' : ''));
    return out;
  }
  function find() {
    const q = low(box.value)
        .split(/[\s,;]+/)
        .filter(Boolean),
      words = patterns(q),
      marks = [];
    index ??= build();
    let n = 0;
    for (const s of index) {
      s.best = null;
      const each = s.blocks.map((b) => words.filter((r) => b.low.search(r) >= 0).length);
      const ok = words.every((r) => s.blocks.some((b) => b.low.search(r) >= 0));
      s.el.hidden = !ok;
      s.small.innerHTML = s.plain;
      if (!ok || !words.length) continue;
      n++;
      /* The place to show: the fullest match in the body, else the subtitle. The title is marked where it stands */
      let top = 0;
      s.blocks.forEach((b, i) => {
        const v = b.el.tagName === 'SUMMARY' ? 0 : each[i] - (b.el === s.small ? 0.5 : 0);
        if (v > top) {
          top = v;
          s.best = b;
        }
      });
      if (s.best) s.small.replaceChildren(snippet(s.best, words));
      for (const b of s.blocks) if (b.el !== s.small && b.parts[0][1].isConnected) for (const h of hits(b, words)) marks.push(range(b, h));
    }
    /* A group title goes away with its last section */
    let head = null;
    for (const e of list.children) {
      if (e.tagName === 'H3') {
        head = e;
        e.hidden = words.length > 0;
      } else if (head && !e.hidden) head.hidden = false;
    }
    if (window.Highlight && CSS.highlights) CSS.highlights.set('found', new Highlight(...marks));
    const form = new Intl.PluralRules(document.documentElement.lang).select(n) === 'one' ? 'разделе' : 'разделах';
    info.textContent = !words.length
      ? ''
      : n
        ? `Нашлось в ${n} ${form}. Откройте раздел, найденное отмечено.`
        : 'Ничего не нашлось. Попробуйте одно слово или его начало.';
  }
  box.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(find, 120);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clear();
    if (e.key === 'Enter') {
      clearTimeout(timer);
      find();
      box.blur();
    }
  });
  function clear() {
    clearTimeout(timer);
    if (!box.value && !index) return;
    box.value = '';
    find();
  }
  /* An opened section starts from the found place */
  list.addEventListener(
    'toggle',
    (e) => {
      const s = box.value.trim() && index?.find((x) => x.el === e.target);
      if (s && s.el.open && s.best && s.best.el !== s.small) s.best.el.scrollIntoView({ block: 'center', behavior: 'instant' });
    },
    true,
  );
  return { clear };
})();
