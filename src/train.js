/* Trainer: a situation has one hidden cause, every check takes time and shows what it would show with that cause.
   The data: train_data.js. Stands inside the block of diag.js and takes $, esc, whole and choose from it */
const TKEY = 'pid-train',
  WRONG = 30 /* minutes for a wrong answer */,
  GRP = { look: 'Посмотреть', meas: 'Измерить и осмотреть', act: 'Вмешаться' };
/* best: level → situation → cause → minutes. run: the hidden cause, the checks done, the wrong answers */
let tr = { level: 'easy', id: null, run: null, best: { easy: {}, hard: {} } };
const keep = () => {
  try {
    localStorage.setItem(TKEY, JSON.stringify(tr));
  } catch (e) {}
};
/* 24 V, 2 %, OB 86 and IP-address stay in one line */
const text = (s) =>
  whole(esc(s))
    .replace(/(\d) (?=\S{1,3}([\s.,:;]|$))/g, '$1\u00a0')
    .replace(/([A-Z]{2}) (?=\d)/g, '$1\u00a0')
    .replace(/([A-Z])-(?=\S)/g, '$1-\u2060');
const bullets = (rows) => `<ul>${rows.map((r) => `<li>${text(r)}</li>`).join('')}</ul>`;
const minutes = (ids) => ids.reduce((sum, k) => sum + CASES[tr.id].checks[k].min, 0);

/* ---------- the list, on a phone it folds into one button ---------- */
function items() {
  for (const b of document.querySelectorAll('#train [data-lvl]')) b.setAttribute('aria-pressed', String(b.dataset.lvl === tr.level));
  $('trPick').firstChild.textContent = tr.id ? CASES[tr.id].name : '';
  $('trPick').hidden = !tr.id;
  const entry = ([id, c]) => {
    const done = Object.values(tr.best[tr.level][id] || {});
    return (
      `<button class="choice" type="button" data-id="${id}" aria-pressed="${id === tr.id}"><b>${text(c.name)}</b>` +
      `<span>Найдено ${done.length} из ${Object.keys(c.faults).length}${done.length ? `, лучшее ${Math.min(...done)} мин` : ''}</span></button>`
    );
  };
  $('trItems').innerHTML = Object.entries(TOPICS)
    .map(
      ([t, topic]) =>
        `<h3 class="acc-group">${text(topic.name)}</h3>` +
        Object.entries(CASES)
          .filter(([, c]) => c.topic === t)
          .map(entry)
          .join(''),
    )
    .join('');
}
function unfold(on) {
  $('train').classList.toggle('picking', on);
  $('trPick').setAttribute('aria-expanded', String(on));
}

/* A cause that was not found yet, and never the same twice in a row */
function begin(id) {
  const last = tr.id === id && tr.run?.f,
    found = tr.best[tr.level][id] || {},
    rest = Object.keys(CASES[id].faults).filter((f) => f !== last),
    fresh = rest.filter((f) => !(f in found)),
    from = fresh.length ? fresh : rest;
  tr.id = id;
  tr.run = { f: from[Math.floor(Math.random() * from.length)], did: [], wrong: [], hint: false, over: false };
  show();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ---------- the trend: the flow above, the output of the controller below ---------- */
function trend(kind) {
  const line = (f, y0, h) =>
    Array.from({ length: 241 }, (_, i) => `${i ? 'L' : 'M'}${52 + i} ${(y0 - h * f((i / 240) * 4)).toFixed(1)}`).join('');
  const wave = (shift) => (t) => Math.sin(2 * Math.PI * (t + shift)),
    stick = kind === 'stick',
    flow = stick ? (t) => (t % 1 < 0.5 ? -1 : 1) : wave(0),
    out = stick ? (t) => 1 - 4 * Math.abs((t % 1) - 0.5) : wave(0.4);
  return (
    '<svg class="trend" viewBox="0 0 300 120" role="img" aria-label="Тренд расхода и выхода регулятора">' +
    '<path class="sp" d="M52 32H292"/><path class="ax" d="M52 116H292M52 70H292"/>' +
    `<path class="pv" d="${line(flow, 32, 16)}"/><path class="out" d="${line(out, kind === 'low' ? 112.5 : 93, kind === 'low' ? 2.5 : 10)}"/>` +
    '<text x="0" y="36">Расход</text><text x="0" y="73">100 %</text><text x="0" y="96">Выход</text><text x="0" y="119">0 %</text></svg>'
  );
}

/* ---------- the situation ---------- */
function show() {
  const c = CASES[tr.id],
    run = tr.run;
  items();
  unfold(!tr.id);
  keep();
  if (!tr.id) return ($('trWork').innerHTML = '');
  const f = c.faults[run.f],
    said = (k) => f.find[k] ?? c.checks[k].ok,
    time = minutes(run.did) + WRONG * run.wrong.length,
    slips = run.did.filter((k) => c.checks[k].risk).length + run.wrong.length,
    next = f.path.find((k) => !run.did.includes(k));

  const done = (k) =>
    `<div class="did${c.checks[k].risk ? ' bad' : ''}" data-did="${k}" tabindex="-1"><b>${text(c.checks[k].name)}</b><p>${text(said(k))}</p>` +
    (c.checks[k].draw ? trend(f.trend) : '') +
    (c.checks[k].risk ? `<p class="risk">${text(c.checks[k].risk)}</p>` : '') +
    '</div>';
  const check = (k) =>
    run.did.includes(k)
      ? done(k)
      : run.over
        ? ''
        : `<button class="choice" type="button" data-check="${k}"><b>${text(c.checks[k].name)}</b><span>${c.checks[k].min} мин</span></button>`;
  const checks = Object.entries(GRP)
    .map(([g, name]) => {
      const rows = Object.keys(c.checks)
        .filter((k) => c.checks[k].grp === g)
        .map(check)
        .join('');
      return rows && `<h4 class="acc-group">${name}</h4>${rows}`;
    })
    .join('');

  const answers = Object.entries(c.faults)
    .map(([id, x]) =>
      run.wrong.includes(id)
        ? `<div class="did bad" data-not="${id}" tabindex="-1"><b>${text(x.name)}</b><p>Нет, причина не в этом. Плюс ${WRONG} мин.</p></div>`
        : `<button class="btn" type="button" data-fault="${id}">${text(x.name)}</button>`,
    )
    .join('');

  const proved = run.did.some((k) => f.proof.includes(k));
  const review = () =>
    `<div class="card key" id="trEnd" tabindex="-1"><div class="code-head"><h3>${text(f.name)}</h3><span class="pill ${proved ? 'good' : 'warn'}">${proved ? 'Верно' : 'Угадано'}</span></div>` +
    (proved
      ? ''
      : `<p>Причина названа верно, но проверками не доказана и не засчитана. Доказывает её проверка «${text(c.checks[f.proof[0]].name)}».</p>`) +
    `<p>${text(f.why)}</p><h4>Что сделать</h4><p>${text(f.fix)}</p>` +
    `<h4>Рекомендуемый путь, ${minutes(f.path)} мин</h4><ol>${f.path.map((k) => `<li>${text(c.checks[k].name)}</li>`).join('')}</ol>` +
    '<div class="links two"><button class="btn" type="button" data-again>Ещё раз</button><button class="btn" type="button" data-list>К списку</button>' +
    (c.route ? '<button class="btn" type="button" data-route>Маршрут в «Диагностике»</button>' : '') +
    '</div></div>';

  $('trWork').innerHTML =
    `<div class="card"><h3>Ситуация</h3>${bullets([...c.sees, ...(f.sees || []), ...(tr.level === 'hard' ? c.noise : [])])}</div>` +
    `<details class="acc"><summary>Теория</summary><div class="acc-body">${bullets(TOPICS[c.topic].know)}</div></details>` +
    `<div class="card"><div class="outs"><div><b>Время, мин</b><output>${time}</output></div><div><b>Проверок</b><output>${run.did.length}</output></div><div><b>Ошибок</b><output>${slips}</output></div></div></div>` +
    (run.over ? review() : '') +
    (checks ? `<div class="card checks"><h3>Проверки</h3>${checks}` : '') +
    (run.over || tr.level === 'hard'
      ? ''
      : run.hint
        ? `<p class="callout info" id="trHint" tabindex="-1">${next ? `Следующая проверка: «${text(c.checks[next].name)}».` : 'Проверок достаточно, назовите причину.'}</p>`
        : '<button class="btn" type="button" data-hint>Подсказка</button>') +
    (checks ? '</div>' : '') +
    (run.over ? '' : `<div class="card checks"><h3>Причина</h3>${answers}</div>`);
  for (const b of document.querySelectorAll('#trWork [data-fault]'))
    window.pidApp.twice(b, 'Точно? Нажмите ещё раз', () => answer(b.dataset.fault));
}
function answer(id) {
  const run = tr.run,
    c = CASES[tr.id];
  if (id !== run.f) {
    run.wrong.push(id);
    show();
    return focusOn(`[data-not="${id}"]`);
  }
  run.over = true;
  if (run.did.some((k) => c.faults[id].proof.includes(k))) {
    const mine = (tr.best[tr.level][tr.id] ??= {});
    mine[id] = Math.min(mine[id] ?? Infinity, minutes(run.did) + WRONG * run.wrong.length);
  }
  show();
  focusOn('#trEnd').scrollIntoView({ block: 'center' });
}
function focusOn(what) {
  const e = document.querySelector('#trWork ' + what);
  e.focus({ preventScroll: true });
  return e;
}

$('train').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { lvl, id, check } = b.dataset;
  if (b.id === 'trPick') unfold(b.getAttribute('aria-expanded') === 'false');
  else if (lvl && lvl !== tr.level) {
    tr.level = lvl;
    if (tr.id) begin(tr.id);
    else show();
  } else if (id) {
    if (id === tr.id && !tr.run.over) unfold(false);
    else begin(id);
  } else if (check) {
    tr.run.did.push(check);
    tr.run.hint = false;
    show();
    focusOn(`[data-did="${check}"]`);
  } else if ('hint' in b.dataset) {
    tr.run.hint = true;
    show();
    focusOn('#trHint');
  } else if ('again' in b.dataset) begin(tr.id);
  else if ('list' in b.dataset) {
    tr.id = tr.run = null;
    show();
    window.scrollTo({ top: 0, behavior: 'instant' });
  } else if ('route' in b.dataset) {
    choose('route', CASES[tr.id].route);
    window.pidApp.show('diag');
  }
});

try {
  const d = JSON.parse(localStorage.getItem(TKEY)),
    known = (id, f) => !!CASES[id]?.faults[f];
  if (d.level === 'hard') tr.level = 'hard';
  for (const l of ['easy', 'hard'])
    for (const [id, found] of Object.entries(d.best?.[l] || {}))
      for (const [f, min] of Object.entries(found)) if (known(id, f) && min >= 0) (tr.best[l][id] ??= {})[f] = min;
  const { did, wrong, over } = d.run || {};
  if (known(d.id, d.run?.f) && did.every((k) => CASES[d.id].checks[k]) && wrong.every((f) => known(d.id, f)))
    Object.assign(tr, { id: d.id, run: { f: d.run.f, did, wrong, hint: false, over: !!over } });
} catch (e) {}
show();
