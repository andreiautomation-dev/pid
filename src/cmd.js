/* Instructions of TIA Portal by language and group, and the organization blocks.
   src/cmd.txt in the language of the page: "@part", "#key, name of a group", then rows: name, languages (L LAD, F FBD, S SCL, A STL), CPUs, text;
   a row of an OB: number, what the CPU does without it, text, more */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-cmd',
    app = window.pidApp,
    now = { lang: 'L', blk: 'ext' },
    last = {}; /* the group that was open in each list */
  const LANG = { L: 'LAD', F: 'FBD', S: 'SCL', A: 'STL' },
    BLOCKS = { ext: 'Extended instructions', tech: 'Technology', com: 'Communication' },
    WITHOUT = {
      S: ['bad', 'Без OB: STOP'],
      R: ['good', 'Без OB: RUN'],
      85: ['warn', 'Без OB: OB 85'],
      h: ['warn', 'Без OB: возможен STOP'],
      m: ['warn', 'Без OB: S7-300 STOP, S7-400 RUN'],
      v: ['bad', 'Без OB: STOP с версии V4.0'],
    };

  const GROUPS = [];
  let part = '';
  for (const line of `/*CMDS*/`.split('\n')) {
    const [name, a, b, ...text] = line.split('\t');
    if (name[0] === '@') part = name.slice(1);
    else if (name[0] === '#') GROUPS.push({ key: name.slice(1), name: a, part, rows: [] });
    else GROUPS.at(-1).rows.push(part === 'ob' ? { name, without: a, text: b, more: text[0] } : { name, langs: a, cpus: b, text: text[0] });
  }

  const has = (cpus, all) => [...all].every((c) => cpus.includes(c));
  /* 3 S7-300, 4 S7-400, 2 S7-1200, g S7-1200 G2, 5 S7-1500; the CPUs without STL do not count where only STL is shown */
  function cpusOf(cpus, stl) {
    return [
      has(cpus, '34') ? '300/400' : has(cpus, '3') ? '300' : has(cpus, '4') && '400',
      !stl && (has(cpus, '2g') ? '1200' : has(cpus, '2') ? '1200, кроме G2' : has(cpus, 'g') && '1200 G2'),
      has(cpus, '5') && '1500',
    ]
      .filter(Boolean)
      .join(', ');
  }
  const el = (name, text, kind = '') => Object.assign(document.createElement(name), { textContent: text, className: kind });
  /* A name and its CPUs in one line, the text under them; what is found also says where it belongs */
  function item(r, g, found) {
    const li = document.createElement('li');
    li.append(el('b', r.name));
    if (g.part !== 'ob') li.append(el('small', cpusOf(r.cpus, r.langs === 'A' || (!found && now.lang === 'A'))));
    else if (r.without) li.append(el('small', WITHOUT[r.without][1], 'pill ' + WITHOUT[r.without][0]));
    li.append(el('p', r.text));
    if (r.more) li.append(el('p', r.more, 'more'));
    if (found) {
      const where = g.part === 'ob' ? g.name : BLOCKS[g.part] || [...r.langs].map((l) => LANG[l]).join(', ');
      li.append(el('p', where, 'more'));
    }
    return li;
  }

  const plain = (s) => s.toLowerCase().replaceAll('ё', 'е').replaceAll('−', '-').replace(/\s+/g, ' ').trim(),
    ALL = GROUPS.flatMap((g) => g.rows.map((r) => ({ r, g, name: plain(r.name), text: plain([r.text, r.more].join(' ')) })));
  /* Every word of the request stands in the row. First what is called so, then what begins with it, then where the name has it */
  function find(q) {
    const place = (x) => (x.name === q ? 0 : x.name.startsWith(q) ? 1 : x.name.includes(q) ? 2 : 3);
    return ALL.filter((x) => q.split(' ').every((w) => x.name.includes(w) || x.text.includes(w))).sort((a, b) => place(a) - place(b));
  }

  const listOf = () => (now.lang === 'B' ? now.blk : now.lang),
    groupsOf = (list) =>
      GROUPS.map((g) => (list in LANG && g.part === 'lang' ? { ...g, rows: g.rows.filter((r) => r.langs.includes(list)) } : g)).filter(
        (g) => (list in LANG ? g.part === 'lang' && g.rows.length : g.part === (list === 'O' ? 'ob' : list)),
      );
  function render() {
    const typed = $('cmFind').value,
      q = plain(typed),
      list = listOf(),
      groups = groupsOf(list),
      group = groups.find((g) => g.key === last[list]) || groups[0],
      rows = q ? find(q) : group.rows.map((r) => ({ r, g: group })),
      any = (test) => rows.some(test);
    app.choose('cmd', now);
    $('cmPick').hidden = !!q;
    $('cmGroups').replaceChildren(
      ...groups.map((g) => {
        const b = Object.assign(el('button', g.name, 'choice'), { type: 'button' });
        b.setAttribute('aria-pressed', String(g === group));
        b.addEventListener('click', () => {
          last[list] = g.key;
          render();
          document.querySelector('#cmGroups [aria-pressed="true"]').focus({ preventScroll: true });
        });
        return b;
      }),
    );
    $('cmSay').textContent = rows.length ? '' : 'Ничего не найдено.';
    $('cmCard').hidden = !rows.length;
    $('cmList').replaceChildren(...rows.map((x) => item(x.r, x.g, !!q)));
    $('cmStl').hidden = q ? !any((x) => x.r.langs?.length > 1 && x.r.langs.includes('A') && /[2g]/.test(x.r.cpus)) : now.lang !== 'A';
    $('cmG2').hidden = !any((x) => x.g.part !== 'ob' && /2(?!g)/.test(x.r.cpus) && (q || now.lang !== 'A'));
    $('cmOb85').hidden = !any((x) => x.r.without === '85');
    $('cmOb12').hidden = q || group.key !== 's12';
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...now, last, find: typed }));
    } catch (e) {}
  }

  $('cmFind').addEventListener('input', () => {
    render();
    scrollTo({ top: 0, behavior: 'instant' });
  });
  app.choices('cmd', now, render);
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('cmd', now, d);
    Object.assign(last, d.last);
    $('cmFind').value = String(d.find ?? '');
  } catch (e) {}
  render();
}
