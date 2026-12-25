/* Protocol of a loop: five points of the scale, the measured next to the calculated, the error in % of the span (IEC 61298-2) */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-proto',
    KEPT = 'pid-proto-saved',
    { toNum } = window.pidTune,
    { SIG, digitsOf } = window.pidSignals,
    app = window.pidApp,
    { fixed } = app;
  const now = { kind: 'in', sig: 'ma4' };
  const FIELDS = { pcTag: '', pcTol: '0,5', pcLo: '0', pcHi: '100' };
  const NAME = { in: 'Вход', out: 'Выход', dev: 'Датчик' };
  const blank = () => Array.from({ length: 5 }, () => ['', '']);
  /* What is typed: [given, measured] of each point. An empty "given" stands for the exact point */
  const typed = { in: blank(), out: blank(), dev: blank() };

  const get = (id) => toNum($(id).value);
  const local = (s) => s.replace(/[.,]/, app.dec);
  const unit = app.unit($('pcUnit'), $('pcOwn'), render);
  const signalUnit = (p) => SIG[p.sig].u;
  const signalName = (p) => document.querySelector(`#proto [data-sig="${p.sig}"]`).textContent;

  /* p: kind, sig, lo, hi, tol and the points as numbers, null where nothing is typed.
     An input gets a signal and shows a value, an output and a transmitter get a value and give a signal */
  function solve(p) {
    const s = SIG[p.sig],
      sides = [
        { lo: s.lo, hi: s.hi, d: 3 },
        { lo: p.lo, hi: p.hi, d: digitsOf(p.lo, p.hi) },
      ];
    const [from, to] = p.kind === 'in' ? sides : sides.reverse();
    const rows = p.points.map(([given, read], i) => {
      const x = given ?? +(from.lo + ((from.hi - from.lo) * i) / 4).toFixed(6),
        must = to.lo + ((to.hi - to.lo) * (x - from.lo)) / (from.hi - from.lo);
      return { x, must, read, err: read === null ? null : +((100 * (read - must)) / Math.abs(to.hi - to.lo)).toFixed(6) };
    });
    const errs = rows.map((r) => r.err).filter((e) => e !== null);
    return { rows, from, to, count: errs.length, worst: errs.reduce((a, e) => (Math.abs(e) > Math.abs(a) ? e : a), 0) };
  }
  const signed = (e) => (e > 0 ? '+' : '') + fixed(e, 2);
  function verdict(p, r) {
    const say = `Ошибка до ${fixed(Math.abs(r.worst), 2)}\u00a0%.`;
    if (Math.abs(r.worst) > p.tol) return ['bad', 'Не годен', say];
    return r.count < r.rows.length ? ['warn', 'Не все точки', say] : ['good', 'Годен', say];
  }

  function read() {
    return {
      ...now,
      tag: $('pcTag').value.trim(),
      lo: get('pcLo'),
      hi: get('pcHi'),
      tol: get('pcTol'),
      unit: $('pcUnit').value,
      own: $('pcOwn').value.trim(),
      points: typed[now.kind].map((r) => r.map((x) => (x.trim() ? toNum(x) : null))),
    };
  }
  const bad = (e, on) => (on ? e.setAttribute('aria-invalid', 'true') : e.removeAttribute('aria-invalid'));

  const HEAD = [['Подано', 'Задано'], ['Расчёт'], ['Измерено'], ['Ошибка']];
  $('pcRows').innerHTML =
    HEAD.map(([a]) => `<b>${a}<span></span></b>`).join('') +
    blank()
      .map((_, i) =>
        ['Подано', '', 'Измерено', '']
          .map((name, c) =>
            name
              ? `<input type="text" inputmode="decimal" autocomplete="off" aria-label="${name}, точка ${i + 1}" data-r="${i}" data-c="${c / 2}">`
              : '<output></output>',
          )
          .join(''),
      )
      .join('');
  const heads = [...$('pcRows').querySelectorAll('b')],
    inputs = [...$('pcRows').querySelectorAll('input')],
    outs = [...$('pcRows').querySelectorAll('output')];

  function render() {
    app.choose('proto', now);
    unit.paint();
    const p = read(),
      noScale = isNaN(p.lo) || isNaN(p.hi) || p.lo === p.hi,
      wrong = p.points.map((r) => r.map((x) => x !== null && isNaN(x)));
    bad($('pcLo'), isNaN(p.lo));
    bad($('pcHi'), isNaN(p.hi) || p.lo === p.hi);
    bad($('pcTol'), !(p.tol >= 0));
    const names = [signalUnit(p), unit.name()];
    if (now.kind !== 'in') names.reverse();
    heads[0].firstChild.textContent = HEAD[0][now.kind === 'out' ? 1 : 0];
    [names[0], names[1], names[1], '%'].forEach((n, i) => (heads[i].lastChild.textContent = n || '\u00a0'));
    const r = noScale ? null : solve({ ...p, points: p.points.map((q, i) => q.map((x, c) => (wrong[i][c] ? null : x))) });
    for (const e of inputs) {
      const { r: i, c } = e.dataset;
      bad(e, wrong[i][c]);
      if (e !== document.activeElement) e.value = typed[now.kind][i][c] || (c === '0' && r ? local(String(r.rows[i].x)) : '');
    }
    outs.forEach((e, k) => {
      const row = r?.rows[k >> 1];
      e.className = '';
      if (!row || (k % 2 && row.err === null)) return (e.textContent = '');
      e.textContent = k % 2 ? signed(row.err) : fixed(row.must, r.to.d);
      if (k % 2 && Math.abs(row.err) > p.tol) e.className = 'over';
    });
    const missing = noScale
      ? 'Минимум и максимум шкалы должны быть разными числами.'
      : !(p.tol >= 0)
        ? 'Введите допуск: число от нуля.'
        : wrong.flat().includes(true)
          ? 'В таблице введено не число.'
          : !r.count && 'Заполните столбец «Измерено».';
    const [kind, name, say] = missing ? ['', '', missing] : verdict(p, r);
    $('pcPill').className = 'pill ' + kind;
    $('pcPill').textContent = name;
    $('pcPill').hidden = !name;
    $('pcSay').textContent = say;
    $('pcSave').disabled = !!missing;
    const v = { unit: p.unit, own: p.own };
    for (const id in FIELDS) v[id] = $(id).value;
    write(KEY, { ...now, v, typed });
  }
  function write(key, x) {
    try {
      localStorage.setItem(key, JSON.stringify(x));
      return true;
    } catch (e) {
      return false;
    }
  }
  function load(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (e) {
      return null;
    }
  }

  /* ---------- saved protocols: only the facts are kept, the page writes them in its own language ---------- */
  const el = (tag, cls, text = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = text;
    return e;
  };
  function record(p) {
    const r = solve(p),
      [kind, name] = verdict(p, r),
      own = p.unit === 'own' ? p.own : app.named(p.unit),
      box = el('details', 'acc'),
      head = box.appendChild(el('summary', '')),
      title = head.appendChild(el('span', '', p.tag || 'Без тега')),
      body = box.appendChild(el('div', 'acc-body'));
    const day = new Date(p.at).toLocaleString(document.documentElement.lang === 'en' ? 'en-GB' : 'ru', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    title.append(el('small', '', day));
    head.append(el('span', 'pill ' + kind, name));
    const units = p.kind === 'in' ? [signalUnit(p), own] : [own, signalUnit(p)],
      table = body.appendChild(el('table', 'even')),
      top = table.createTHead().insertRow();
    [
      [p.kind === 'out' ? 'Задано' : 'Подано', units[0]],
      ['Расчёт', units[1]],
      ['Измерено', units[1]],
      ['Ошибка', '%'],
    ].forEach(([n, u]) => {
      const th = top.appendChild(el('th', '', n));
      th.append(document.createElement('br'), u);
    });
    const d = Math.min(3, Math.max(...r.rows.map((x) => (String(x.x).split('.')[1] || '').length)));
    app.fill(
      table.createTBody(),
      r.rows.map((x) => [
        fixed(x.x, d),
        fixed(x.must, r.to.d),
        x.read === null ? '—' : fixed(x.read, r.to.d),
        x.err === null ? '—' : signed(x.err),
      ]),
      4,
    );
    const facts = body.appendChild(el('dl', 'facts'));
    for (const [k, v] of [
      [NAME[p.kind], signalName(p)],
      ['Шкала', `${local(String(p.lo))}…${local(String(p.hi))} ${own}`.replace(/-/g, '−').trim()],
      ['Допуск', `±${local(String(p.tol))} %`],
    ])
      facts.append(el('dt', '', k), el('dd', '', v));
    const del = body.appendChild(el('button', 'btn', 'Удалить'));
    del.type = 'button';
    app.twice(del, 'Точно удалить? Нажмите ещё раз', () => {
      write(
        KEPT,
        kept().filter((x) => x?.at !== p.at),
      );
      list();
    });
    return box;
  }
  /* Read anew each time: another window may have saved or deleted one */
  function kept() {
    const x = load(KEPT);
    return Array.isArray(x) ? x : [];
  }
  const good = (p) =>
    p &&
    Object.hasOwn(NAME, p.kind) &&
    Object.hasOwn(SIG, p.sig) &&
    [p.at, p.lo, p.hi, p.tol].every(Number.isFinite) &&
    p.lo !== p.hi &&
    p.points?.length === 5 &&
    p.points.every((r) => Array.isArray(r) && [r[0], r[1]].every((x) => x === null || Number.isFinite(x)));
  const list = () => $('pcSaved').replaceChildren(...kept().filter(good).map(record));
  window.addEventListener('storage', (e) => e.key === KEPT && list());
  $('pcSave').addEventListener('click', () => {
    const p = { at: Date.now(), ...read() };
    if (!write(KEPT, [p, ...kept()])) return window.pidTune.toast('Не сохранилось: браузер не даёт места');
    navigator.storage?.persist?.(); /* the browser then does not clear it to free some space */
    list();
    /* the next loop has the same scale more often than not, but a tag and readings of its own */
    typed[now.kind] = blank();
    $('pcTag').value = '';
    render();
    window.pidTune.toast('Протокол сохранён');
  });

  app.choices('proto', now, render);
  for (const id in FIELDS) $(id).addEventListener('input', render);
  $('pcRows').addEventListener('input', ({ target: e }) => {
    typed[now.kind][e.dataset.r][e.dataset.c] = e.value;
    render();
  });
  $('pcRows').addEventListener('focusout', () => setTimeout(render)); /* an emptied point gets its exact value back */

  const d = load(KEY) || {};
  app.chosen('proto', now, d);
  for (const id in FIELDS) {
    const x = typeof d.v?.[id] === 'string' ? d.v[id] : FIELDS[id];
    $(id).value = id === 'pcTag' ? x : local(x);
  }
  if (d.v?.unit === 'own' || app.named(d.v?.unit)) $('pcUnit').value = d.v.unit;
  if (typeof d.v?.own === 'string') $('pcOwn').value = d.v.own;
  for (const k in typed)
    for (const [i, r] of typed[k].entries())
      for (const c of [0, 1]) if (typeof d.typed?.[k]?.[i]?.[c] === 'string') r[c] = local(d.typed[k][i][c]);
  app.minus($('pcLo'), $('pcHi'), ...inputs);
  list();
  render();
}
