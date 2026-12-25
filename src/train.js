/* Trainer: a situation has one hidden cause, every check takes time and shows what it would show with that cause.
   The data: train_data.js. Stands inside the block of diag.js and takes $, esc, whole and choose from it */
const TKEY = 'pid-train',
  WRONG = 30 /* minutes for a wrong answer */,
  GRP = { look: 'Посмотреть', meas: 'Измерить и осмотреть', act: 'Вмешаться' };
/* best: situation → cause → minutes. run: the hidden cause, the checks done, the wrong answers */
let tr = { id: null, run: null, best: {} };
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

/* ---------- the list by topics, on a phone it folds into one button ---------- */
function items() {
  $('trPick').firstChild.textContent = tr.id ? CASES[tr.id].name : '';
  $('trPick').hidden = !tr.id;
  const entry = ([id, c]) => {
    const done = Object.values(tr.best[id] || {});
    return (
      `<button class="choice" type="button" data-id="${id}" aria-pressed="${id === tr.id}"><b>${text(c.name)}</b>` +
      `<span>Найдено ${done.length} из ${Object.keys(c.faults).length}${done.length ? `, лучшее ${Math.min(...done)} мин` : ''}</span></button>`
    );
  };
  const open = $('trItems').querySelector('[open]')?.dataset.topic ?? CASES[tr.id]?.topic;
  $('trItems').innerHTML = Object.entries(TOPICS)
    .map(([t, topic]) => {
      const rows = Object.entries(CASES).filter(([, c]) => c.topic === t),
        found = rows.reduce((n, [id]) => n + Object.keys(tr.best[id] || {}).length, 0),
        all = rows.reduce((n, [, c]) => n + Object.keys(c.faults).length, 0);
      return (
        `<details class="acc" name="trTopic" data-topic="${t}"${t === open ? ' open' : ''}><summary><span>${text(topic.name)}</span>` +
        `<small>${found} из ${all}</small></summary><div class="acc-body">${rows.map(entry).join('')}</div></details>`
      );
    })
    .join('');
}
function unfold(on) {
  $('train').classList.toggle('picking', on);
  $('trPick').setAttribute('aria-expanded', String(on));
}

/* A cause that was not found yet, and never the same twice in a row */
function begin(id) {
  const last = tr.id === id && tr.run?.f,
    found = tr.best[id] || {},
    rest = Object.keys(CASES[id].faults).filter((f) => f !== last),
    fresh = rest.filter((f) => !(f in found)),
    from = fresh.length ? fresh : rest;
  tr.id = id;
  tr.run = { f: from[Math.floor(Math.random() * from.length)], did: [], wrong: [], over: false };
  show();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ---------- the trend: PV around the setpoint above, the output of the controller in % below ---------- */
const wave = (t, shift = 0) => Math.sin(2 * Math.PI * (t + shift)),
  noise = (t) => (wave(7.3 * t) + wave(11.9 * t, 0.3) + wave(17.1 * t, 0.7)) / 3,
  TRENDS = {
    sine: [wave, (t) => 50 + 22 * wave(t, 0.4)],
    low: [wave, (t) => 7.6 + 5.4 * wave(t, 0.4)],
    stick: [(t) => (t % 1 < 0.5 ? -1 : 1), (t) => 72 - 88 * Math.abs((t % 1) - 0.5)],
    noise: [(t) => 0.25 * noise(t), (t) => 50 + 25 * noise(t)],
    rough: [noise, (t) => 50 + 25 * noise(t)],
    short: [() => -1, () => 100],
    flat: [() => -1, () => 56],
    wind: [
      (t) => (t < 2.1 ? 3.1 * Math.sin((Math.PI * t) / 4.2) ** 2 - 1.7 : 1.4 * Math.exp(-(((t - 2.1) / 0.8) ** 2))),
      (t) => (t < 1.7 ? 100 : 45 + 55 * Math.exp(1.36 - 0.8 * t) * Math.cos(2 * t - 3.4)),
    ],
  };
function trend(kind) {
  const line = (f, y) => Array.from({ length: 241 }, (_, i) => `${i ? 'L' : 'M'}${52 + i} ${y(f(i / 60)).toFixed(1)}`).join('');
  return (
    '<svg class="trend" viewBox="0 0 300 120" role="img" aria-label="Тренд PV и выхода регулятора">' +
    '<path class="sp" d="M52 32H292"/><path class="ax" d="M52 116H292M52 70H292"/>' +
    `<path class="pv" d="${line(TRENDS[kind][0], (v) => 32 - 16 * v)}"/><path class="out" d="${line(TRENDS[kind][1], (v) => 116 - 0.46 * v)}"/>` +
    '<text x="0" y="36">PV</text><text x="0" y="73">100 %</text><text x="0" y="96">Выход</text><text x="0" y="119">0 %</text></svg>'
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
    slips = run.did.filter((k) => c.checks[k].risk).length + run.wrong.length;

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
    `<div class="card"><h3>Ситуация</h3>${bullets([...c.sees, ...(f.sees || []), ...c.noise])}</div>` +
    `<details class="acc"><summary>Теория</summary><div class="acc-body">${bullets(TOPICS[c.topic].know)}</div></details>` +
    `<div class="card"><div class="outs"><div><b>Время, мин</b><output>${time}</output></div><div><b>Проверок</b><output>${run.did.length}</output></div><div><b>Ошибок</b><output>${slips}</output></div></div></div>` +
    (run.over ? review() : '') +
    (checks ? `<div class="card checks"><h3>Проверки</h3>${checks}</div>` : '') +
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
    const mine = (tr.best[tr.id] ??= {});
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
  const { id, check } = b.dataset;
  if (b.id === 'trPick') unfold(b.getAttribute('aria-expanded') === 'false');
  else if (id) {
    if (id === tr.id && !tr.run.over) unfold(false);
    else begin(id);
  } else if (check) {
    tr.run.did.push(check);
    show();
    focusOn(`[data-did="${check}"]`);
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
  /* 1.39 kept the score by levels */
  for (const best of [d.best, d.best?.easy, d.best?.hard])
    for (const [id, found] of Object.entries(best || {}))
      for (const [f, min] of Object.entries(found))
        if (known(id, f) && min >= 0) (tr.best[id] ??= {})[f] = Math.min(tr.best[id][f] ?? min, min);
  const { did, wrong, over } = d.run || {};
  if (known(d.id, d.run?.f) && did.every((k) => CASES[d.id].checks[k]) && wrong.every((f) => known(d.id, f)))
    Object.assign(tr, { id: d.id, run: { f: d.run.f, did, wrong, over: !!over } });
} catch (e) {}
show();
