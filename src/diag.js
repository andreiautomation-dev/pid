/* Diagnostics: an answer by the LEDs of a device, and search routes whose steps follow the answers. The data: diag_data.js, diag_routes.js */
const $ = (id) => document.getElementById(id),
  KEY = 'pid-diag';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* ET 200SP, 155-6, F-CPU, 0–10 stay in one line */
const whole = (s) => s.replace(/ET (?=200)/g, 'ET\u00a0').replace(/(\d|\bF)([-–])(?=\S)/g, '$1$2\u2060');
const list = (a) => (a?.length ? `<ul>${a.map((t) => `<li>${whole(esc(t))}</li>`).join('')}</ul>` : '');
const led = (state, colour) => `<i class="led ${(ST[state]?.[1] ?? '').replace('x', colour)}"></i>`;
const now = { mode: 'led', dev: null, leds: {}, route: null, ans: {} };
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch (e) {}
};

/* ---------- the list on the left, on a phone it folds into one button ---------- */
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/\u0451/g, '\u0435')
    .replace(/[\u2010-\u2015\u2212]/g, '-');
const words = (nodes) =>
  nodes
    .map((n) => [n.h, n.k, n.q, n.p, n.warn, ...(n.li || []), ...(n.o || []).map((o) => `${o.l} ${o.stop || ''} ${words(o.flow || [])}`)])
    .flat()
    .filter(Boolean)
    .join(' ');
for (const r of Object.values(SCN))
  r.text = norm([r.grp, r.name, r.sub, r.kw, ...r.sym, ...Object.values(r.hyp).flat(), words(r.flow)].join(' '));

/* The words in a row; where no route has them so, all of them anywhere */
function found(q) {
  const all = Object.keys(SCN),
    whole = all.filter((id) => SCN[id].text.includes(q));
  return whole.length ? whole : all.filter((id) => q.split(' ').every((w) => SCN[id].text.includes(w)));
}
function side() {
  const route = now.mode === 'route',
    from = route ? SCN : DEV,
    cur = route ? now.route : now.dev,
    ids = route ? found(norm($('dgQ').value).trim().replace(/\s+/g, ' ')) : Object.keys(DEV);
  for (const b of document.querySelectorAll('#diag [data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === now.mode));
  $('dgPick').firstChild.textContent = cur ? from[cur].name : '';
  $('dgPick').hidden = !cur;
  $('dgQ').hidden = !route;
  $('dgNone').hidden = ids.length > 0;
  $('dgItems').innerHTML = [...new Set(ids.map((id) => from[id].grp))]
    .map(
      (g) =>
        `<h3 class="acc-group">${g}</h3><div class="choices${route ? ' one' : ''}">` +
        ids
          .filter((id) => from[id].grp === g)
          .map(
            (id) =>
              `<button class="choice" type="button" data-id="${id}" aria-pressed="${id === cur}"><b>${whole(esc(from[id].name))}</b><span>${whole(esc(from[id].sub))}</span></button>`,
          )
          .join('') +
        '</div>',
    )
    .join('');
}
function open(on) {
  $('diag').classList.toggle('picking', on);
  $('dgPick').setAttribute('aria-expanded', String(on));
}
function choose(mode, id) {
  now.mode = mode;
  if (mode === 'route') now.route = id ?? now.route;
  else if (id && id !== now.dev) {
    now.dev = id;
    now.leds = {};
  }
  const cur = mode === 'route' ? now.route : now.dev;
  side();
  open(!cur);
  $('dgWork').innerHTML = !cur ? '' : mode === 'route' ? routePage() : ledPage();
  if (cur && mode === 'route') renderRoute();
  if (cur && mode === 'led') renderLeds();
  save();
}

/* ---------- LEDs ---------- */
const pattern = (r, d) =>
  `<p class="pat">${Object.entries(r.l)
    .map(
      ([k, v]) =>
        `<b>${esc(k)}</b><span>${[v]
          .flat()
          .map((s) => led(s, d.leds.find((l) => l.k === k).c) + ST[s][0])
          .join(' или ')}</span>`,
    )
    .join('')}</p>`;
const rule = (r, d, exact) =>
  `<article class="${exact ? 'rcard' : 'card'}" data-rule><h4>${esc(r.m)}</h4>${pattern(r, d)}${list(r.a)}</article>`;

function ledPage() {
  const d = DEV[now.dev];
  return (
    `<div class="panel"><div class="leds${d.leds.length > 5 ? ' two' : ''}">${d.leds
      .map(
        (l, i) =>
          `<label class="fl" for="dgL${i}"><span><b>${esc(l.k)}</b> ${esc(l.d || '')}</span><span class="state"><i class="led"></i><select id="dgL${i}" data-led="${esc(l.k)}"><option value="">—</option>` +
          l.s.map((s) => `<option value="${s}">${ST[s][0]}</option>`).join('') +
          '</select></span></label>',
      )
      .join('')}</div></div>` +
    '<div class="result" id="dgRes" aria-live="polite"></div>' +
    `<details class="acc" id="dgAll"><summary>Все состояния</summary><div class="acc-body">${d.rules.map((r) => rule(r, d)).join('')}</div></details>` +
    d.x.map((id) => $(id).innerHTML).join('') +
    `<div class="card"><h3>Маршруты поиска</h3><div class="links">${d.routes
      .map((id) => `<button class="btn" type="button" data-route="${id}">${esc(SCN[id].name)}</button>`)
      .join('')}</div></div>`
  );
}
function renderLeds() {
  const d = DEV[now.dev],
    keys = Object.keys(now.leds),
    fits = (r, k) => [r.l[k]].flat().includes(now.leds[k]);
  for (const s of document.querySelectorAll('#diag [data-led]')) {
    s.value = now.leds[s.dataset.led] || '';
    s.previousSibling.className = `led ${(ST[s.value]?.[1] ?? '').replace('x', d.leds.find((l) => l.k === s.dataset.led).c)}`;
  }
  /* A rule fits when no chosen LED contradicts it; it is exact when it names all chosen LEDs and no others */
  const hits = d.rules
    .map((r) => ({
      r,
      bad: keys.some((k) => k in r.l && !fits(r, k)),
      hit: keys.filter((k) => k in r.l).length,
      n: Object.keys(r.l).length,
    }))
    .filter((x) => !x.bad && x.hit)
    .map((x) => ({ ...x, exact: x.hit === keys.length && x.n === keys.length }))
    .sort((a, b) => b.exact - a.exact || b.hit - a.hit || b.n - a.n);
  $('dgRes').hidden = !keys.length;
  $('dgRes').innerHTML =
    '<div class="code-head"><h3>Диагноз</h3><button class="btn" type="button" data-reset>Сбросить</button></div>' +
    (hits.map((x) => rule(x.r, d, x.exact)).join('') ||
      '<p class="card">Такое сочетание в руководстве Siemens не описано. Проверьте светодиоды ещё раз и прочитайте буфер диагностики.</p>');
}
function codes(q) {
  $('dgCodes').innerHTML =
    ERRORS.g120
      .filter((f) => norm(f.join(' ')).includes(norm(q.trim())))
      .map(
        ([code, name, cause, fix]) =>
          `<details><summary><b>${code}</b> ${esc(name)}</summary><div><p>${esc(cause)}</p><h4>Что сделать</h4><p>${esc(fix)}</p></div></details>`,
      )
      .join('') || '<p class="hint">Ничего не найдено</p>';
}

/* ---------- routes ---------- */
let opened = new Set() /* the steps and causes that are open */,
  copied = '';
const tagOf = (r, n) => n.tl || r.tags?.[n.tag] || TAG[n.tag];

function routePage() {
  const r = SCN[now.route];
  opened = new Set([r.flow[0].id]);
  return (
    `<div class="card"><h3>Когда подходит</h3>${list(r.sym)}` +
    (r.own ? '<p class="note">Маршрут составлен по опыту и форуму Siemens, документами не подтверждён.</p>' : '') +
    (r.dev.length
      ? `<h3>Светодиоды</h3><div class="links two">${r.dev.map((id) => `<button class="btn" type="button" data-dev="${id}">${esc(DEV[id].name)}</button>`).join('')}</div>`
      : '') +
    '</div><div class="card"><h3>Вероятные причины</h3><div class="causes" id="dgCauses"></div><p class="note">Оценка инженерная, не из документов.</p></div>' +
    '<ol class="flow" id="dgFlow"></ol>' +
    '<div class="links two"><button class="btn" type="button" data-reset>Сбросить ответы</button><button class="btn" type="button" data-copy>Скопировать</button></div>'
  );
}
function renderRoute() {
  const r = SCN[now.route],
    ans = now.ans[now.route] || {},
    seen = [] /* the visible questions with their answers */,
    checks = {},
    tx = [];
  let n = 0,
    stopped = false;
  const end = (title, text) => {
    tx.push(`${title}. ${text}`);
    return `<li class="card end"><h4>${title}</h4><p>${whole(esc(text))}</p></li>`;
  };
  const step = (s) => {
    n++;
    for (const h of s.chk || []) (checks[h] ??= []).push(n);
    tx.push(`${n}. ${s.h} [${tagOf(r, s)}]`, ...[s.p, ...(s.li || []), s.warn].filter(Boolean).map((t) => '   - ' + t));
    return (
      `<li class="card" id="dgS${n}"><details class="step" data-open="${s.id}"${opened.has(s.id) ? ' open' : ''}><summary><i>${n}</i><h4>${esc(s.h)}</h4><span class="pill ${s.tag}">${tagOf(r, s)}</span></summary><div>` +
      (s.p ? `<p>${esc(s.p)}</p>` : '') +
      list(s.li) +
      (s.warn ? `<p class="callout">${esc(s.warn)}</p>` : '') +
      '</div></details></li>'
    );
  };
  const ask = (q) => {
    const a = q.o.find((o) => o.v === (ans[q.id] ?? q.def));
    if (a) seen.push([q, a]);
    tx.push(`? ${q.q} ${a ? a.l : '—'}`);
    let html =
      `<li class="card ask"><h4>${esc(q.q)}</h4>${q.p ? `<p class="hint">${esc(q.p)}</p>` : ''}<div class="choices${q.o.some((o) => o.l.length + (o.led ? 3 : 0) > 14) ? ' long' : ''}" role="group" aria-label="${esc(q.k)}" data-ask="${q.id}">` +
      q.o
        .map(
          (o) =>
            `<button class="choice" type="button" data-v="${o.v}" aria-pressed="${o === a}"><b>${o.led ? led(...o.led) : ''}${esc(o.l)}</b></button>`,
        )
        .join('') +
      '</div></li>' +
      walk(a?.flow || []);
    if (a?.stop && !stopped) {
      stopped = true;
      html += end('Маршрут остановлен', a.stop);
    }
    return html;
  };
  const walk = (nodes) => nodes.map((x) => (stopped ? '' : x.t === 'step' ? step(x) : ask(x))).join('');
  const flow = walk(r.flow);
  $('dgFlow').innerHTML = flow + (stopped ? '' : end('Если не помогло', r.end));

  /* Levels of the causes: the base, then exact values, then lower limits, then upper limits */
  const level = { ...r.base },
    why = {};
  for (const [kind, fits] of [
    ['set', (was, x) => was !== x],
    ['up', (was, x) => was < x],
    ['max', (was, x) => was > x],
  ])
    for (const [q, a] of seen)
      for (const [h, x] of Object.entries(a[kind] || {}))
        if (fits(level[h], x)) {
          (why[h] ??= []).push(`${x > level[h] ? '▲' : '▼'} ${q.k}: ${a.l}`);
          level[h] = x;
        }
  const order = Object.keys(r.hyp).sort((a, b) => level[b] - level[a]);
  $('dgCauses').innerHTML = order
    .map(
      (h) =>
        `<details data-open="${h}" data-level="${level[h]}"${opened.has(h) ? ' open' : ''}><summary><b>${esc(r.hyp[h][0])}</b><span class="meter" aria-hidden="true">${'<i></i>'.repeat(4)}</span><span>${LV[level[h]]}</span></summary><div>` +
        `<p>${whole(esc(r.hyp[h][1]))}</p>` +
        (why[h] || []).map((t) => `<p>${esc(t)}</p>`).join('') +
        (checks[h]
          ? `<p class="links steps">${checks[h].map((k) => `<button class="btn" type="button" data-go="${k}">Шаг ${k}</button>`).join('')}</p>`
          : '') +
        '</div></details>',
    )
    .join('');
  copied = [
    r.name,
    '',
    ...r.sym.map((t) => '- ' + t),
    '',
    ...tx,
    '',
    'Вероятные причины:',
    ...order.map((h) => `- ${r.hyp[h][0]}: ${LV[level[h]]}`),
  ].join('\n');
}

$('diag').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { mode, id, dev, route, go, v } = b.dataset;
  if (b.id === 'dgPick') open(b.getAttribute('aria-expanded') === 'false');
  else if (mode) choose(mode);
  else if (id || dev || route) {
    choose(id ? now.mode : dev ? 'led' : 'route', id || dev || route);
    window.scrollTo({ top: 0, behavior: 'instant' });
  } else if ('copy' in b.dataset) window.pidTune.copy(copied, 'Маршрут скопирован');
  else if (go) {
    const s = $('dgS' + go);
    s.firstChild.open = true;
    s.scrollIntoView();
    s.classList.remove('flash');
    void s.offsetWidth; /* the animation starts anew */
    s.classList.add('flash');
  } else if ('reset' in b.dataset) {
    if (now.mode === 'led') now.leds = {};
    else delete now.ans[now.route];
    choose(now.mode);
    if (now.mode === 'route') window.scrollTo({ top: 0, behavior: 'instant' });
  } else if (v) {
    /* The question stays where it was on the screen, whatever changed above it */
    const q = b.parentNode.dataset.ask,
      at = () => document.querySelector(`#dgFlow [data-ask="${q}"]`),
      y = at().getBoundingClientRect().top;
    (now.ans[now.route] ??= {})[q] = v;
    renderRoute();
    window.scrollBy({ top: at().getBoundingClientRect().top - y, behavior: 'instant' });
    at().querySelector(`[data-v="${v}"]`).focus({ preventScroll: true });
    save();
  }
});
$('diag').addEventListener('change', (e) => {
  const k = e.target.dataset.led;
  if (!k) return;
  if (e.target.value) now.leds[k] = e.target.value;
  else delete now.leds[k];
  renderLeds();
  save();
});
$('diag').addEventListener('input', (e) => {
  if (e.target.id === 'dgQ') side();
  if (e.target.id === 'dgF') codes(e.target.value);
});
$('diag').addEventListener(
  'toggle',
  (e) => {
    const h = e.target.dataset.open;
    if (h) opened[e.target.open ? 'add' : 'delete'](h);
    if (e.target.querySelector(':scope #dgF') && !$('dgCodes').firstChild) codes('');
  },
  true,
);

try {
  const d = JSON.parse(localStorage.getItem(KEY));
  if (d.mode === 'route') now.mode = 'route';
  if (d.dev in DEV) Object.assign(now, { dev: d.dev, leds: d.leds || {} });
  if (d.route in SCN) now.route = d.route;
  if (d.ans && typeof d.ans === 'object') now.ans = d.ans;
} catch (e) {}
choose(now.mode);
