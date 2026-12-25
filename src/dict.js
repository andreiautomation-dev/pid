/* Dictionary: the terms of TIA Portal, drives and electrics in Russian and English, and the German mnemonics of STL.
   src/dict.txt: Russian|English|other names that are only searched; after an empty line German|English mnemonic|Russian|English meaning */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-dict',
    app = window.pidApp,
    en = document.documentElement.lang === 'en',
    now = { part: 'terms' };
  const [TERMS, CMDS] = `/*WORDS*/`.split('\n\n').map((part) => part.split('\n').map((line) => line.split('|')));

  const el = (name, text, lang) => Object.assign(document.createElement(name), { textContent: text }, lang && { lang });
  /* The language of the page first, the other one beside it */
  function term([ru, eng]) {
    const row = el('div', '');
    row.append(el('dt', en ? eng : ru), en ? el('dd', ru, 'ru') : el('dd', eng, 'en'));
    return row;
  }
  function command([de, eng, ru, meaning]) {
    const row = el('tr', '');
    row.append(el('td', de), el('td', eng), el('td', (en ? meaning : ru).replace(/ = /g, '\u00a0=\u00a0')));
    return row;
  }

  /* ё is е, a hyphen is a space */
  const plain = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\s-]+/g, ' ')
      .trim();
  const by = (list) => list.sort((a, b) => a.name.localeCompare(b.name, en ? 'en' : 'ru'));
  const LIST = {
    terms: by(TERMS.map((t) => ({ name: t[en ? 1 : 0], keys: [t[0], t[1], ...(t[2]?.split(', ') ?? [])].map(plain), row: term(t) }))),
    stl: CMDS.map((c) => ({ keys: [c[0], c[1], c[en ? 3 : 2]].map(plain), row: command(c) })),
  };
  /* Every word of the request stands in the row. First what is called so, then what begins with it, then where a word or another name does */
  function find(part, q) {
    const all = part === 'stl' && ['awl', 'stl'].includes(q) /* the name of the table itself */,
      rows = LIST[part].filter((r) => all || q.split(' ').every((w) => r.keys.some((k) => k.includes(w)))),
      starts = (list, x) => list.some((k) => k.startsWith(x));
    const place = (r) =>
      r.keys.includes(q) ? 0 : starts(r.keys.slice(0, 2), q) ? 1 : starts(r.keys, q) || r.keys.some((k) => k.includes(' ' + q)) ? 2 : 3;
    return q ? rows.sort((a, b) => place(a) - place(b)) : rows;
  }

  function render(typed) {
    const q = plain($('dcFind').value),
      other = now.part === 'stl' ? 'terms' : 'stl';
    /* What is found only in the other part is shown at once */
    if (typed === true && !find(now.part, q).length && find(other, q).length) now.part = other;
    const rows = find(now.part, q);
    app.choose('dict', now);
    $('dcSay').textContent = rows.length ? '' : 'Ничего не найдено.';
    $(now.part === 'stl' ? 'dcStl' : 'dcTerms').hidden = !rows.length;
    document.querySelector(now.part === 'stl' ? '#dcStl tbody' : '#dcTerms dl').replaceChildren(...rows.map((r) => r.row));
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...now, find: $('dcFind').value }));
    } catch (e) {}
  }
  $('dcFind').addEventListener('input', () => {
    render(true);
    scrollTo({ top: 0, behavior: 'instant' });
  });
  app.choices('dict', now, render);
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('dict', now, d);
    $('dcFind').value = String(d.find ?? '');
  } catch (e) {}
  render();
}
