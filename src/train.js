/* Trainer: a situation has one hidden cause, every check takes time and shows what it would show with that cause.
   The data: train_data.js. Stands inside the block of diag.js and takes $, esc, whole and choose from it */
const TKEY = 'pid-train',
  WRONG = 30 /* minutes and points for a wrong answer */,
  IDLE = 10; /* points for a check that rules nothing out */
/* best: situation → cause → minutes, pts: the same in points. run: the hidden cause, the checks done, the wrong answers,
   log: both in their order, a wrong answer with "!", at: the place of the scheme that is open */
let tr = { id: null, run: null, best: {}, pts: {} };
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
const minutes = (c, ids) => ids.reduce((sum, k) => sum + c.checks[k].min, 0);

/* What every step costs. A check is useful while it shows something that sets the cause apart from another one, as normal differs from not normal,
   or proves it for the first time */
function score(c, id, log) {
  const f = c.faults[id],
    odd = (x, k) => k in c.faults[x].find;
  let left = Object.keys(c.faults),
    proved = false;
  return log.map((step) => {
    if (step[0] === '!') {
      left = left.filter((x) => x !== step.slice(1));
      return WRONG;
    }
    const rest = left.filter((x) => odd(x, step) === odd(id, step)),
      proof = f.proof.includes(step),
      useful = !proved && (proof || rest.length < left.length);
    left = rest;
    proved ||= proof;
    return useful ? 0 : IDLE;
  });
}
const points = (lost) =>
  Math.max(
    0,
    lost.reduce((sum, x) => sum - x, 100),
  );
/* The recommended order without the steps that cost points, or the own useful steps if they proved the cause sooner */
function shortest(c, id, log) {
  const { path, proof } = c.faults[id],
    useful = (way) => {
      const lost = score(c, id, way);
      return way.filter((k, i) => !lost[i]);
    },
    way = useful(path.slice(0, path.findIndex((k) => proof.includes(k)) + 1)),
    own = useful(log),
    safe = own.some((k) => proof.includes(k)) && !own.some((k) => c.checks[k].risk);
  return safe && minutes(c, own) < minutes(c, way) ? own : way;
}

/* ---------- the list by topics, on a phone it folds into one button ---------- */
function items() {
  $('trPick').firstChild.textContent = tr.id ? CASES[tr.id].name : '';
  $('trPick').hidden = !tr.id;
  const entry = ([id, c]) => {
    const done = Object.keys(tr.best[id] || {}),
      top = Object.values(tr.pts[id] || {});
    return (
      `<button class="choice" type="button" data-id="${id}" aria-pressed="${id === tr.id}"><b>${text(c.name)}</b>` +
      `<span>Найдено ${done.length} из ${Object.keys(c.faults).length}${top.length ? `, лучший счёт ${Math.max(...top)}` : ''}</span></button>`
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
  if (!Object.keys(tr.best).length) return;
  $('trItems').insertAdjacentHTML('beforeend', '<button class="btn" type="button" data-clear>Сбросить статистику</button>');
  window.pidApp.twice($('trItems').lastChild, 'Точно? Нажмите ещё раз', () => {
    tr.best = {};
    tr.pts = {};
    keep();
    items();
  });
}
function unfold(on) {
  $('train').classList.toggle('picking', on);
  $('trPick').setAttribute('aria-expanded', String(on));
}

const fresh = (f) => ({ f, did: [], wrong: [], log: [], at: 0, over: false });
/* A cause that was not found yet, and never the same twice in a row */
function begin(id) {
  const last = tr.id === id && tr.run?.f,
    found = tr.best[id] || {},
    rest = Object.keys(CASES[id].faults).filter((f) => f !== last),
    left = rest.filter((f) => !(f in found)),
    from = left.length ? left : rest;
  tr.id = id;
  tr.run = fresh(from[Math.floor(Math.random() * from.length)]);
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

/* ---------- the scheme: places joined by a line, three in a row, every second row runs back ---------- */
const ICONS = {
    sensor: 'M12 3v5M7 8h10v7H7zM12 15v6M9.500 11.500h5',
    box: 'M4 7h16v10H4zM9.300 7v10M14.700 7v10M6.700 12h.01M12 12h.01M17.300 12h.01',
    cable: 'M3 9c6 0 6 6 12 6h6M3 15c6 0 6-6 12-6h6',
    mod: 'M7 3h10v18H7zM10 6.500h.01M10 9.500h.01M10 12.500h.01M13 6.500h1.500M13 9.500h1.500M13 12.500h1.500M7 16.500h10',
    cpu: 'M7 7h10v10H7zM10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3',
    prog: 'M9 7l-5 5l5 5M15 7l5 5l-5 5',
    hmi: 'M3 5h18v11H3zM9 20h6M12 16v4M6 12.500l3-3l3 2l4-3.500',
    net: 'M9 4h6v5H9zM3 15h6v5H3zM15 15h6v5h-6zM12 9v3M6 15v-3h12v3',
    server: 'M5 4h14v6H5zM5 14h14v6H5zM8 7h.01M8 17h.01M12 7h4M12 17h4',
    power: 'M13 3L6 13.500h5L10 21l7-10.500h-5z',
    valve: 'M4 10v9l16-9v9zM12 14.500V8M8.500 8a3.500 3.500 0 0 1 7 0z',
    tank: 'M6 6c0-3 12-3 12 0v12c0 3-12 3-12 0zM6 12.500h12',
    motor: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16zM8.500 15.500v-7l3.500 4.500l3.500-4.500v7',
    drive: 'M5 3h14v18H5zM8 6.500h8v4H8zM8 14.500c1.300-2.500 2.700-2.500 4 0s2.700 2.500 4 0',
  },
  READ = /^(?:(?:Около|Меньше|Больше) )?[\d,.–]+ (?:м?В|м?А|[кМ]?Ом)(?=[.,]|$)/;
/* The display of the multimeter: a value with its unit at the start of what a measurement shows */
const lcd = (check, said) => (check.grp === 'meas' && said.match(READ)?.[0]) || '';
function scheme(c, { id, run }, said) {
  const place = ([icon, name, ids], i) => {
    const last = run.did.filter((k) => ids.split(' ').includes(k) && lcd(c.checks[k], said(k))).pop(),
      row = Math.floor(i / 3),
      from = !i ? '' : i % 3 ? (row % 2 ? ' right' : ' left') : ' top';
    return (
      `<button class="place${from}" type="button" data-at="${i}" aria-pressed="${i === run.at}" style="grid-column:${row % 2 ? 3 - (i % 3) : 1 + (i % 3)};grid-row:${row + 1}">` +
      `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[icon]}"/></svg><b>${text(name)}</b>` +
      (last ? `<span class="lcd">${text(lcd(c.checks[last], said(last)))}</span>` : '') +
      '</button>'
    );
  };
  return `<div class="scheme" role="group" aria-label="Схема">${MAPS[id].map(place).join('')}</div>`;
}

/* ---------- the situation ---------- */
/* q: a situation and its run. missed: the wrong answer of a test */
const proved = ({ id, run }) => run.did.some((k) => CASES[id].faults[run.f].proof.includes(k));
const spent = ({ id, run }) => minutes(CASES[id], run.did) + WRONG * run.wrong.length;
const slips = ({ id, run }) => run.did.filter((k) => CASES[id].checks[k].risk).length + run.wrong.length;
const earned = (q) => (q.run.over && !q.run.missed && proved(q) ? points(score(CASES[q.id], q.run.f, q.run.log)) : 0);
function review(q) {
  const { id, run } = q,
    c = CASES[id],
    f = c.faults[run.f],
    lost = score(c, run.f, run.log),
    way = shortest(c, run.f, run.log),
    guess = run.over && !run.missed && !proved(q);
  const step = (name, cost) => `<li>${text(name)}${cost ? ` <i>−${cost}</i>` : ''}</li>`;
  const [kind, word] = run.missed
    ? ['bad', 'Неверно']
    : guess
      ? ['warn', 'Угадано']
      : run.over
        ? ['good', 'Верно']
        : ['warn', 'Нет ответа'];
  return (
    `<div class="code-head"><h3>${text(f.name)}</h3><span class="pill ${kind}">${word}</span></div>` +
    (run.missed ? `<p>Ваш ответ: ${text(c.faults[run.missed].name)}.</p>` : '') +
    (guess
      ? `<p>Причина названа верно, но проверками не доказана и не засчитана. Доказывает её проверка «${text(c.checks[f.proof[0]].name)}».</p>`
      : '') +
    `<p>${text(f.why)}</p><h4>Что сделать</h4><p>${text(f.fix)}</p>` +
    `<div class="ways"><div><h4>Ваши шаги,<br />${spent(q)} мин</h4><ol>${run.log.map((x, i) => (x[0] === '!' ? step(c.faults[x.slice(1)].name, lost[i]) : step(c.checks[x].name, lost[i]))).join('')}</ol></div>` +
    `<div><h4>Короткий путь,<br />${minutes(c, way)} мин</h4><ol>${way.map((k) => step(c.checks[k].name)).join('')}</ol></div></div>`
  );
}
/* The situation with its scheme, results and answers, or with the review when it is over; end: the buttons under the review.
   Without them it is a question of a test: no theory and no word about mistakes */
function sheet(q, end) {
  const blind = !end,
    { id, run } = q,
    c = CASES[id],
    f = c.faults[run.f],
    said = (k) => f.find[k] ?? c.checks[k].ok,
    value = (k) => lcd(c.checks[k], said(k)),
    risk = (k) => !blind && c.checks[k].risk;
  const done = (k) =>
    `<div class="did${risk(k) ? ' bad' : ''}" data-did="${k}" tabindex="-1"><b>${text(c.checks[k].name)}</b>` +
    (value(k) ? `<span class="lcd">${text(value(k))}</span>` : '') +
    (said(k) === `${value(k)}.` ? '' : `<p>${text(said(k))}</p>`) +
    (c.checks[k].draw ? trend(f.trend) : '') +
    (risk(k) ? `<p class="risk">${text(risk(k))}</p>` : '') +
    '</div>';
  const checks = MAPS[id][run.at][2]
    .split(' ')
    .filter((k) => !run.did.includes(k))
    .map(
      (k) =>
        `<button class="choice" type="button" data-check="${k}"><b>${text(c.checks[k].name)}</b><span>${c.checks[k].min} мин</span></button>`,
    )
    .join('');
  /* The last one first: it stands right under the scheme */
  const shown = run.did.map(done).reverse().join('');

  const answers = Object.entries(c.faults)
    .map(([id, x]) =>
      run.wrong.includes(id)
        ? `<div class="did bad" data-not="${id}" tabindex="-1"><b>${text(x.name)}</b><p>Нет, причина не в этом. Плюс ${WRONG} мин.</p></div>`
        : `<button class="btn" type="button" data-fault="${id}">${text(x.name)}</button>`,
    )
    .join('');

  return (
    `<div class="card"><h3>Ситуация</h3>${bullets([...c.sees, ...(f.sees || []), ...c.noise])}</div>` +
    (blind ? '' : `<details class="acc"><summary>Теория</summary><div class="acc-body">${bullets(TOPICS[c.topic].know)}</div></details>`) +
    `<div class="card"><div class="outs">${run.over ? `<div><b>Очки</b><output>${earned(q)}</output></div>` : ''}<div><b>Время, мин</b><output>${spent(q)}</output></div>` +
    `${run.over ? '' : `<div><b>Проверок</b><output>${run.did.length}</output></div>`}${blind ? '' : `<div><b>Ошибок</b><output>${slips(q)}</output></div>`}</div></div>` +
    (run.over
      ? `<div class="card key" data-end tabindex="-1">${review(q)}<p class="note">Проверка, которая не сузила круг причин: −${IDLE}. Неверный диагноз: −${WRONG}.</p>${end}</div>`
      : `<div class="card checks"><h3>Схема</h3>${scheme(c, q, said)}${checks || '<p class="note">Здесь всё проверено.</p>'}</div>`) +
    (shown ? `<div class="card checks"><h3>Результаты</h3>${shown}</div>` : '') +
    (run.over ? '' : `<div class="card checks"><h3>Причина</h3>${answers}</div>`)
  );
}
/* An answer takes two presses */
function arm(box, act) {
  for (const b of box.querySelectorAll('[data-fault]')) window.pidApp.twice(b, 'Точно? Нажмите ещё раз', () => act(b.dataset.fault));
}
/* A press on the scheme or on a check */
function press({ at, check }, run, redraw, box) {
  if (at) run.at = +at;
  else {
    run.did.push(check);
    run.log.push(check);
  }
  redraw();
  focusOn(at ? `[data-at="${at}"]` : `[data-did="${check}"]`, box);
}

function show() {
  items();
  unfold(!tr.id);
  keep();
  $('trWork').innerHTML = tr.id
    ? sheet(
        tr,
        '<div class="links two"><button class="btn" type="button" data-again>Ещё раз</button><button class="btn" type="button" data-list>К списку</button>' +
          (CASES[tr.id].route ? '<button class="btn" type="button" data-route>Маршрут в «Диагностике»</button>' : '') +
          '</div>',
      )
    : '';
  arm($('trWork'), answer);
}
function answer(id) {
  const run = tr.run;
  if (id !== run.f) {
    run.wrong.push(id);
    run.log.push('!' + id);
    show();
    return focusOn(`[data-not="${id}"]`);
  }
  run.over = true;
  if (proved(tr)) {
    const mine = (tr.best[tr.id] ??= {});
    mine[id] = Math.min(mine[id] ?? Infinity, spent(tr));
    const best = (tr.pts[tr.id] ??= {});
    best[id] = Math.max(best[id] ?? 0, earned(tr));
  }
  show();
  focusOn('[data-end]').scrollIntoView({ block: 'center' });
}
function focusOn(what, box = $('trWork')) {
  const e = box.querySelector(what);
  e.focus({ preventScroll: true });
  return e;
}

$('train').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { id, check, at } = b.dataset;
  if (b.id === 'trPick') unfold(b.getAttribute('aria-expanded') === 'false');
  else if (id) {
    if (id === tr.id && !tr.run.over) unfold(false);
    else begin(id);
  } else if (at || check) press(b.dataset, tr.run, show, $('trWork'));
  else if ('again' in b.dataset) begin(tr.id);
  else if ('list' in b.dataset) {
    tr.id = tr.run = null;
    show();
    window.scrollTo({ top: 0, behavior: 'instant' });
  } else if ('route' in b.dataset) {
    choose('route', CASES[tr.id].route);
    window.pidApp.show('diag');
  }
});

/* A search from the memory, null if its situation or a step is not known */
const known = (id, f) => !!CASES[id]?.faults[f];
function restored({ id, run }) {
  const { f, did, wrong, over, at, missed } = run || {};
  if (!known(id, f) || !did.every((k) => CASES[id].checks[k]) || !wrong.every((x) => known(id, x))) return null;
  /* Up to 1.53 the order of checks and answers was not kept */
  const steps = [...did, ...wrong.map((x) => '!' + x)],
    log = run.log?.length === steps.length && run.log.every((x) => steps.includes(x)) ? run.log : steps;
  return { id, run: { f, did, wrong, log, at: MAPS[id][at] ? at : 0, over: !!over, ...(known(id, missed) && { missed }) } };
}

try {
  const d = JSON.parse(localStorage.getItem(TKEY));
  /* 1.39 kept the score by levels */
  for (const best of [d.best, d.best?.easy, d.best?.hard])
    for (const [id, found] of Object.entries(best || {}))
      for (const [f, min] of Object.entries(found))
        if (known(id, f) && min >= 0) (tr.best[id] ??= {})[f] = Math.min(tr.best[id][f] ?? min, min);
  for (const [id, found] of Object.entries(d.pts || {}))
    for (const [f, n] of Object.entries(found)) if (known(id, f) && n >= 0) (tr.pts[id] ??= {})[f] = n;
  const q = restored(d);
  if (q) Object.assign(tr, q);
} catch (e) {}
show();
