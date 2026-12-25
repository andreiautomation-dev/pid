/* The sandbox tab. Its markup and styles sit in a shadow tree and do not meet those of the calculator and the handbook */
const root = document.getElementById('box').attachShadow({ mode: 'open' });
root.append(document.getElementById('boxTpl').content.cloneNode(true));
const $ = (id) => root.getElementById(id);
const look = getComputedStyle(document.documentElement),
  css = (v) => look.getPropertyValue(v).trim(); /* the style object stays live */
/* Live mode calls these many times a second: the page is touched only where something changed */
const say = (el, v) => {
  if (el.said !== v) el.textContent = el.said = v;
};
const attr = (el, k, v) => {
  const was = (el.attrs ??= {});
  if (was[k] !== v) {
    was[k] = v;
    el.setAttribute(k, v);
  }
};
const KEY = 'pid-sandbox-v1';
const fmt = (x, d = 4) => {
  if (x === null || !isFinite(x)) return '—';
  const s = Math.abs(x) >= 1000 ? String(Math.round(x)) : String(+x.toPrecision(d));
  return (s.includes('e') ? (+x).toFixed(8).replace(/0+$/, '') : s).replace('.', window.pidApp.dec).replace('-', '−');
};
const fix = (x, n = 1) =>
  x
    .toFixed(n)
    .replace(/^-(0\.?0*)$/, '$1')
    .replace('.', window.pidApp.dec)
    .replace('-', '−');
const unit = () => (S.unit === 'min' ? 'мин' : 'с');
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- fields: path, label, hint, limits. geo = step grows with the value, opt = may be empty ---------- */
const F = {
  'obj.K': { l: 'K', h: 'усиление: на сколько % меняется PV от 1 % выхода', lo: 0.01, hi: 100, geo: 1 },
  'obj.T': { l: 'T, {u}', h: 'инерция: время от начала реакции до 63 % пути', lo: 0.01, hi: 1e5, geo: 1 },
  'obj.T2': {
    l: 'T вниз, {u}',
    h: 'инерция, когда PV снижается; пусто — как вверх',
    lo: 0.01,
    hi: 1e5,
    geo: 1,
    opt: 'как вверх',
    s0: () => S.obj.T,
  },
  'obj.kr': { l: 'Скорость, 1/{u}', h: 'на сколько % в {u} меняется PV от 1 % выхода', lo: 1e-5, hi: 100, geo: 1 },
  'obj.L': { l: 'L, {u}', h: 'запаздывание до начала реакции', lo: 0, hi: 1e5, geo: 1, s0: 0.5 },
  'c.p': { l: 'Kp', h: 'усиление, % выхода на % PV', lo: 0.001, hi: 1000, geo: 1 },
  'c.i': {
    l: 'Ti, {u}',
    h: 'время интегрирования, 0 — без интеграла',
    lp: 'Ki, 1/{u}',
    hp: 'Kp/Ti, 0 — без интеграла',
    lo: 0,
    hi: 1e6,
    geo: 1,
    s0: 1,
  },
  'c.d': { l: 'Td, {u}', h: 'время дифференцирования, 0 — без D', lp: 'Kd, {u}', hp: 'Kp·Td, 0 — без D', lo: 0, hi: 1e6, geo: 1, s0: 0.5 },
  'c.p2': { l: 'Kp расхода', h: 'внутренний регулятор каскада', lo: 0.001, hi: 1000, geo: 1 },
  'c.i2': { l: 'Ti расхода, {u}', h: '0 — без интеграла', lp: 'Ki расхода, 1/{u}', lo: 0, hi: 1e6, geo: 1, s0: 1 },
  'c.kf': { l: 'Упреждение', h: '% выхода на 1 % нагрузки', lo: -10, hi: 10, st: 0.1 },
  'c.umin': { l: 'Выход, минимум, %', lo: 0, hi: 100, st: 5 },
  'c.umax': { l: 'Выход, максимум, %', lo: 0, hi: 100, st: 5 },
  'c.imin': { l: 'Интегральная часть, минимум, %', h: 'пусто — без предела', lo: -10000, hi: 10000, st: 5, opt: 'нет', s0: 0 },
  'c.imax': { l: 'Интегральная часть, максимум, %', h: 'пусто — без предела', lo: -10000, hi: 10000, st: 5, opt: 'нет', s0: 100 },
  'c.n': { l: 'Фильтр D, N', h: 'постоянная фильтра Td/N: меньше N — сильнее фильтр, 0 — без фильтра', lo: 0, hi: 1000, geo: 1, s0: 1 },
  'c.db': { l: 'Зона нечувствительности, ±%', h: 'внутри неё ошибка считается нулевой', lo: 0, hi: 50, st: 0.1 },
  'obj.Tq': { l: 'Инерция расхода, {u}', h: 'клапан, труба и расходомер', lo: 0.01, hi: 1e5, geo: 1 },
  'obj.ld0': { l: 'Нагрузка в начале, %', h: 'при ней объект стоит на месте', lo: 10, hi: 90, st: 5 },
  'obj.sw': { l: 'Вскипание, %', h: 'подъём уровня от 1 % прибавки пара', lo: 0, hi: 10, st: 0.1 },
  'obj.sh': { l: 'Просадка, %', h: 'снижение уровня от 1 % прибавки холодной воды', lo: 0, hi: 10, st: 0.05 },
  'obj.Ts': { l: 'Время вскипания, {u}', h: 'за него набирается 63 % подъёма или просадки', lo: 0.01, hi: 1e5, geo: 1 },
  'valve.rate': { l: 'Скорость хода, %/{u}', h: 'пусто — клапан успевает мгновенно', lo: 0.01, hi: 1e5, geo: 1, opt: 'мгновенно', s0: 10 },
  'valve.st': { l: 'Залипание, %', h: 'шток стоит, пока команда не уйдёт дальше', lo: 0, hi: 50, st: 0.5 },
  'valve.bl': { l: 'Люфт, %', h: 'свободный ход при смене направления', lo: 0, hi: 50, st: 0.5 },
  'meas.noise': { l: 'Шум PV, ±%', h: 'помеха измерения, при сравнении одинаковая', lo: 0, hi: 20, st: 0.1 },
  'meas.ts': { l: 'Такт расчёта, {u}', h: 'как часто вызывается регулятор', lo: 0.001, hi: 1000, geo: 1 },
  'act.sp0': { l: 'Уставка в начале, %', h: 'PV стартует с этого же значения', lo: 0, hi: 100, st: 5 },
  'act.sp1': { l: 'Уставка после ступеньки, %', lo: 0, hi: 100, st: 5 },
  'act.tsp': { l: 'Момент ступеньки, {u}', lo: 0, hi: 1e6, st: 5 },
  'act.u0': { l: 'Выход в начале, %', h: 'при нём объект стоит на месте', lo: 0, hi: 100, st: 5 },
  'act.d': {
    l: 'Возмущение, % выхода',
    h: 'как если бы клапан сам сместился, 0 — нет',
    lm: 'Нагрузка, %',
    hm: 'прибавка к начальной, 0 — нет',
    lo: -100,
    hi: 100,
    st: 5,
  },
  'act.td': { l: 'Момент возмущения, {u}', lm: 'Момент нагрузки, {u}', lo: 0, hi: 1e6, st: 5 },
  'act.d2': { l: 'Перепад на клапане, %', h: 'изменение, 0 — нет', lo: -90, hi: 100, st: 5 },
  'act.td2': { l: 'Момент перепада, {u}', lo: 0, hi: 1e6, st: 5 },
  'act.um': { l: 'Выход в ручном, %', lo: 0, hi: 100, st: 5 },
  'act.t0': { l: 'Момент ступеньки выхода, {u}', h: 'до неё выход равен начальному', lo: 0, hi: 1e6, st: 5 },
  'act.t1': { l: 'Перейти в ручной, {u}', lo: 0, hi: 1e6, st: 5 },
  'act.t2': { l: 'Вернуть автомат, {u}', h: 'безударно: интеграл подстроен под выход', lo: 0, hi: 1e6, st: 5 },
  'act.dur': { l: 'Длина графика, {u}', lo: 1, hi: 1e6, geo: 1 },
};
const def = (path) => F[path.replace(/^[AB]\./, 'c.')];
const get = (path) => path.split('.').reduce((o, k) => o[k], S);
const set = (path, v) => {
  const [a, b] = path.split('.');
  S[a][b] = v;
};
/* A process where the flow and the load are measured: a cascade and a feedforward are possible */
const multi = () => !!PROC[S.proc].multi;
const lbl = (f, k) => ((S.form === 'par' && f[k + 'p']) || (multi() && f[k + 'm']) || f[k] || '').replaceAll('{u}', unit());

/* ---------- markup of the parameters ---------- */
const stepper = (path, cls = '', name = '') =>
  `<div class="st ${cls}" data-box="${path}"><button type="button" data-st="${path}" data-d="-1" aria-label="Меньше: ${name}">−</button><input id="${'f-' + path.replace('.', '-')}" data-f="${path}" type="text" inputmode="decimal" autocomplete="off" placeholder="${def(path).opt || ''}"><button type="button" data-st="${path}" data-d="1" aria-label="Больше: ${name}">+</button></div>`;
const plain = (f) => f.l.replace(/,[^,]*$/, '');
const one = (path) =>
  `<div class="f" data-row="${path}"><label for="${'f-' + path.replace('.', '-')}"><span data-l="${path}"></span><small data-h="${path}"></small></label>${stepper(path, '', plain(def(path)))}</div>`;
const coef = (w, keys = ['p', 'i', 'd']) =>
  keys.map((k) => stepper(w + '.' + k, w.toLowerCase() + (w === 'B' ? ' ob' : ''), plain(F['c.' + k]) + (w === 'B' ? ', B' : ''))).join('');
const pair = (k) =>
  `<div class="p"><div><span data-l="c.${k}"></span> <small data-h="c.${k}"></small></div>${stepper('A.' + k, 'a', plain(F['c.' + k]))}${stepper('B.' + k, 'b ob', plain(F['c.' + k]) + ', B')}</div>`;
const seg = (id, label, opts) =>
  `<div class="seg" role="group" aria-label="${label}" id="${id}">${opts.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>`;
const group = (id, title, body, open) =>
  `<details id="g-${id}"${open ? ' open' : ''}><summary><span><h2>${title}</h2><small data-sum="${id}"></small></span></summary><div class="body">${body}</div></details>`;
const key = (w) =>
  `<span class="key ob"><svg viewBox="0 0 22 10" aria-hidden="true"><path d="M0 5H22" stroke="var(--${w})" stroke-width="3"${w === 'b' ? ' stroke-dasharray="6 3"' : ''}/></svg>${w.toUpperCase()}</span>`;
$('k3').innerHTML =
  '<span class="ob"></span>' +
  ['p', 'i', 'd'].map((k) => `<label for="f-A-${k}"><span data-l="c.${k}"></span> <small data-off="${k}"></small></label>`).join('') +
  key('a') +
  coef('A') +
  key('b') +
  coef('B');
const LOOP2 = ['p2', 'i2', 'kf'];
$('k3m').innerHTML =
  '<span class="ob"></span>' +
  LOOP2.map((k) => `<label for="f-A-${k}" data-l="c.${k}"></label>`).join('') +
  key('a') +
  coef('A', LOOP2) +
  key('b') +
  coef('B', LOOP2);
const OWN = 'pid-sandbox-own';
let own = null;
/* An object that came from the calculator joins the list as one more process */
function setOwn(o) {
  own = o;
  const i = SCN.findIndex((s) => s.id === 'own');
  if (i >= 0) SCN.splice(i, 1);
  if (o)
    SCN.unshift({
      id: 'own',
      proc: 1,
      name: 'Из расчёта',
      ...window.pidApp.about(o),
      make: () => base(clone(o.S)),
    }); /* base adds what an older saved object lacks */
  options();
}
function options() {
  $('pick').innerHTML = [
    ['Процесс', 1],
    ['Каскад и упреждение', 2],
    ['Примеры сравнения A и B', undefined],
  ]
    .map(
      ([t, p]) =>
        `<optgroup label="${t}">${SCN.filter((s) => s.proc === p)
          .map((s) => `<option value="${s.id}">${s.name}</option>`)
          .join('')}</optgroup>`,
    )
    .join('');
}
$('ctl').innerHTML =
  group(
    'obj',
    'Объект',
    seg('type', 'Тип объекта', [
      ['self', 'Самовырав­нивающийся'],
      ['int', 'Интегри­рующий'],
    ]) +
      one('obj.K') +
      one('obj.T') +
      one('obj.T2') +
      one('obj.kr') +
      one('obj.L') +
      ['Tq', 'ld0', 'sw', 'sh', 'Ts'].map((k) => one('obj.' + k)).join('') +
      seg('unit', 'Единица времени', [
        ['s', 'секунды'],
        ['min', 'минуты'],
      ]) +
      '<p class="hint">Единица общая для всей страницы, при переключении числа не пересчитываются. Объект обратного действия задавайте без минуса: картина будет зеркальной.</p>',
    true,
  ) +
  group(
    'reg',
    'Регулятор',
    seg('form', 'Запись коэффициентов', [
      ['isa', 'Kp, Ti, Td'],
      ['par', 'Kp, Ki, Kd'],
    ]) +
      `<div class="p"><div>Защита от насыщения <small>интеграл не копится, пока выход на упоре</small></div>${['A', 'B'].map((w) => `<label class="sw${w === 'B' ? ' ob' : ''}"><input type="checkbox" id="aw${w}" aria-label="Защита от насыщения, ${w}"><span id="awt${w}"></span></label>`).join('')}</div>` +
      ['umin', 'umax', 'imin', 'imax', 'n', 'db'].map(pair).join('') +
      `<div class="heads"><button class="btn" type="button" data-copy="A"></button><button class="btn ob" type="button" data-copy="B">Скопировать B</button><button class="btn ob" type="button" data-move="AB">Перенести A в B</button><button class="btn ob" type="button" data-move="BA">Перенести B в A</button></div><textarea id="clip" aria-label="Коэффициенты для копирования" readonly hidden></textarea>`,
  ) +
  group(
    'valve',
    'Клапан',
    '<div id="chBox"><span class="cap">Характеристика: расход от хода</span>' +
      seg('ch', 'Расходная характеристика клапана', [
        ['lin', 'Линейная'],
        ['eq', 'Равнопро­центная'],
      ]) +
      '<p class="hint" id="chH"></p></div>' +
      one('valve.rate') +
      one('valve.st') +
      one('valve.bl'),
  ) +
  group('meas', 'Измерение', one('meas.noise') + one('meas.ts')) +
  group(
    'act',
    'Ход опыта',
    one('act.sp0') +
      one('act.sp1') +
      one('act.tsp') +
      one('act.d') +
      one('act.td') +
      one('act.d2') +
      one('act.td2') +
      seg('mode', 'Режим регулятора', [
        ['auto', 'Автомат'],
        ['man', 'Ручной'],
        ['win', 'Ручной на время'],
      ]) +
      one('act.um') +
      one('act.t0') +
      one('act.t1') +
      one('act.t2') +
      one('act.u0') +
      one('act.dur'),
  );
window.pidApp.minus($('lv-d'), $('lv-d2'), ...[...root.querySelectorAll('[data-f]')].filter((e) => def(e.dataset.f).lo < 0));

/* ---------- state ---------- */
let S,
  R = {},
  cur = null,
  bad = {},
  live = null;
let asleep = true,
  ready = false,
  good = null; /* hidden tab; shown at least once; the last settings that could be computed */
/* spd 0 = by the process or the time unit: real time for seconds, a minute per second for minutes */
/* cmp = the second controller is shown. The examples are about comparing, a process starts with one */
const isProc = (id) => !!SCN.find((s) => s.id === id).proc;
const shown = (k) => (S.cmp ? !S.hide[k] : k === 'A');
const fresh = (id) => ({
  ...SCN.find((s) => s.id === id).make(),
  scn: id,
  dirty: false,
  spd: 0,
  cmp: !isProc(id),
  hide: { A: false, B: false },
});
const usual = () => PROC[S.proc].spd || (S.unit === 'min' ? 60 : 1);
const speed = () => S.spd || usual();
/* Saved data is merged into a full default state, so a missing or broken value cannot stop the page */
function restore(d) {
  const id = SCN.some((s) => s.id === d?.scn) ? d.scn : 'flow',
    out = fresh(id);
  if (!d || typeof d !== 'object') return out;
  /* Saved by the version that always showed two: open with one, and an untouched example gives way to a process */
  if (typeof d.cmp !== 'boolean') {
    if (!d.dirty && !isProc(id)) return fresh('flow');
    out.cmp = false;
  }
  const mix = (a, b) => {
    for (const k in a) {
      if (a[k] && typeof a[k] === 'object') mix(a[k], b?.[k]);
      else if (b && typeof b === 'object' && k in b && (typeof b[k] === typeof a[k] || a[k] === null || b[k] === null)) a[k] = b[k];
    }
  };
  /* An untouched scenario follows the current presets, own settings stay as saved */
  if (d.dirty === false) {
    for (const k of ['spd', 'cmp']) if (typeof d[k] === typeof out[k]) out[k] = d[k];
    if (d.form === 'par') {
      out.form = 'par';
      convert(out.A, 'par');
      convert(out.B, 'par');
    }
  } else {
    mix(out, d);
    out.scn = id; /* the saved one may be gone */
  }
  const one = (o, k, all, dflt) => {
    if (!all.includes(o[k])) o[k] = dflt;
  };
  one(out, 'form', ['isa', 'par'], 'isa');
  one(out, 'unit', ['s', 'min'], 's');
  one(out.valve, 'ch', ['lin', 'eq'], 'lin');
  one(out.obj, 'type', ['self', 'int'], 'self');
  one(out.act, 'mode', ['auto', 'man', 'win'], 'auto');
  one(out, 'spd', [0, 1, 5, 20, 60], 0);
  one(out, 'proc', Object.keys(PROC), 'any');
  if (PROC[out.proc].multi) for (const w of ['A', 'B']) one(out[w], 'sch', ['one', 'cas', 'ff', 'both'], 'one');
  const dflt = fresh(id);
  for (const w of ['A', 'B', 'obj', 'valve', 'meas', 'act'])
    for (const k in out[w]) {
      const f = def(w + '.' + k),
        v = out[w][k];
      if (f && !(v === null ? f.opt : typeof v === 'number' && v >= f.lo && v <= f.hi)) out[w][k] = dflt[w][k];
    }
  return out;
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {}
};
/* Ti = Kp/Ki and Ki = Kp/Ti: the same step works both ways */
function convert(c, to) {
  const r = (x) => +x.toPrecision(12);
  c.i = c.i > 0 ? r(c.p / c.i) : 0;
  c.d = r(to === 'par' ? c.p * c.d : c.d / c.p);
  if (c.i2 > 0) c.i2 = r(c.p2 / c.i2);
}
function openScenario(id) {
  const { form, spd, cmp, scn } = S,
    was = usual();
  S = fresh(id);
  if (isProc(id) && (isProc(scn) || id === scn)) S.cmp = cmp;
  else if (id === scn) S.cmp = cmp;
  if (usual() === was) S.spd = spd;
  if (form === 'par') {
    S.form = 'par';
    convert(S.A, 'par');
    convert(S.B, 'par');
  }
  bad = {};
  const g = { stick: 'valve', noise: 'meas' }[id];
  if (g) $('g-' + g).open = true;
  if (id === 'stick') $('g-all').open = true;
  cur = null;
  if (live) startLive(live.on);
  update();
  transport();
}

/* ---------- checks between fields ---------- */
function problem() {
  const k = Object.keys(bad)[0];
  if (k) {
    const f = def(k),
      w = S.cmp && /^[AB]\./.test(k) ? ', регулятор ' + k[0] : '';
    return `${lbl(f, 'l')}${w}: нужно число от ${fmt(f.lo)} до ${fmt(f.hi)}. На графике прежнее значение.`;
  }
  for (const w of S.cmp ? ['A', 'B'] : ['A']) {
    const who = S.cmp ? `Регулятор ${w}: ` : '',
      lead = (t) => who + (who ? t : t[0].toUpperCase() + t.slice(1));
    if (S[w].umin >= S[w].umax) return lead('минимум выхода должен быть меньше максимума.');
    if (S[w].imin !== null && S[w].imax !== null && S[w].imin >= S[w].imax)
      return lead(`минимум интегральной части должен быть меньше максимума.`);
  }
  if (S.act.dur / S.meas.ts > 50000) return 'Такт слишком мал для такой длины графика: увеличьте такт или сократите график.';
  if (S.act.dur / S.meas.ts < 10) return 'Такт слишком велик: на графике меньше 10 вызовов регулятора.';
  if (S.act.mode === 'win' && S.act.t2 <= S.act.t1) return 'Возврат в автомат должен быть позже перехода в ручной.';
  return '';
}

/* ---------- update everything ---------- */
function update() {
  const p = problem(),
    blocked = p && !Object.keys(bad).length;
  if (live) {
    live.wait = blocked;
    /* These set the step or the start point, so the run begins again */
    if (!blocked && live.sig !== signature()) startLive(live.on);
  } else {
    if (!blocked) good = clone(S);
    else good ??= fresh(S.scn);
    R = { A: Sim.run(good, 'A'), B: S.cmp ? Sim.run(good, 'B') : null };
  }
  ready = true;
  $('err').hidden = !p;
  $('err').textContent = p;
  fields();
  texts();
  mimic();
  if (live) liveView();
  panel();
  metrics();
  draw();
  save();
}
const press = (id, v) =>
  $(id)
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v));
function fields() {
  root.querySelectorAll('[data-f]').forEach((el) => {
    const path = el.dataset.f,
      isBad = path in bad,
      v = get(path);
    if (!isBad && el !== root.activeElement) el.value = v === null ? '' : fmt(v);
    el.setAttribute('aria-invalid', isBad);
    el.parentNode.classList.toggle('bad', isBad);
    const w = S.cmp && /^[AB]\./.test(path) ? ', регулятор ' + path[0] : '';
    el.setAttribute('aria-label', lbl(def(path), 'l') + w);
  });
  root.querySelectorAll('[data-l]').forEach((el) => {
    el.textContent = lbl(def(el.dataset.l), 'l');
  });
  root.querySelectorAll('[data-h]').forEach((el) => {
    el.textContent = lbl(def(el.dataset.h), 'h');
  });
  if (S.valve.ch === 'eq')
    root.querySelector('[data-h="obj.K"]').textContent =
      Sim.zeroOf(S) === null ? 'усиление при начальном открытии клапана' : 'на сколько % меняется PV от 1 % расхода через клапан';
  const show = (path, on) => {
    root.querySelector(`[data-row="${path}"]`).hidden = !on;
  };
  const self = S.obj.type === 'self',
    m = S.act.mode;
  show('obj.K', self);
  show('obj.T', self);
  show('obj.T2', self);
  show('obj.kr', !self);
  const two = multi(),
    drum = S.proc === 'drum';
  for (const k of ['obj.Tq', 'obj.ld0', 'act.d2', 'act.td2']) show(k, two);
  for (const k of ['sw', 'sh', 'Ts']) show('obj.' + k, drum);
  $('type').hidden = two;
  $('loop2').hidden = $('sch').hidden = $('supBox').hidden = !two;
  if (two) structure();
  show('act.um', m !== 'auto');
  show('act.t0', m === 'man');
  show('act.t1', m === 'win');
  show('act.t2', m === 'win');
  show('act.u0', Sim.zeroOf(S) === null && !drum);
  for (const k of ['sp1', 'tsp']) show('act.' + k, m !== 'man');
  press('ch', S.valve.ch);
  $('chBox').hidden = S.proc === 'draft';
  press('form', S.form);
  press('type', S.obj.type);
  press('unit', S.unit);
  press('mode', m);
  for (const w of ['A', 'B']) {
    $('aw' + w).checked = S[w].aw;
    $('awt' + w).textContent = (S.cmp ? w + ': ' : '') + (S[w].aw ? 'включена' : 'выключена');
    $('k' + w).setAttribute('aria-pressed', shown(w));
  }
  $('main').classList.toggle('solo', !S.cmp);
  $('mim').classList.toggle('one', !S.cmp);
  $('cmp').setAttribute('aria-pressed', S.cmp);
  $('kA').disabled = !S.cmp;
  $('kAt').textContent = S.cmp ? 'A' : 'Контур';
  $('mhA').textContent = S.cmp ? 'A' : 'Значение';
  root.querySelector('[data-copy="A"]').textContent = S.cmp ? 'Скопировать A' : 'Скопировать коэффициенты';
  root.querySelectorAll('[data-off]').forEach((el) => {
    const k = el.dataset.off;
    el.textContent = k !== 'p' && S.A[k] === 0 && (!S.cmp || S.B[k] === 0) ? 'выкл' : '';
  });
}
/* Buttons of the structure, and the settings that take no part in it */
let schOf = '';
function structure() {
  if (schOf !== S.proc) {
    schOf = S.proc;
    $('sch').innerHTML = ['A', 'B']
      .map(
        (w) =>
          `<span class="key ob">${w}</span>` +
          (S.proc === 'drum'
            ? seg('sch' + w, 'Схема регулятора ' + w, [
                ['one', '1 импульс'],
                ['ff', '2 импульса'],
                ['both', '3 импульса'],
              ]).replace('class="seg"', w === 'B' ? 'class="seg ob"' : 'class="seg"')
            : `<div class="two${w === 'B' ? ' ob' : ''}" role="group" aria-label="Схема регулятора ${w}">${[
                ['cas', 'Каскад'],
                ['ff', 'Упреждение'],
              ]
                .map(([v, t]) => `<button class="btn" type="button" data-w="${w}" data-sch="${v}">${t}</button>`)
                .join('')}</div>`),
      )
      .join('');
  }
  for (const w of ['A', 'B']) {
    const c = S[w],
      on = { cas: Sim.hasFlow(c), ff: Sim.hasLoad(c) };
    if (S.proc === 'drum') press('sch' + w, c.sch === 'cas' ? 'both' : c.sch);
    root.querySelectorAll(`[data-w="${w}"]`).forEach((b) => b.setAttribute('aria-pressed', on[b.dataset.sch]));
    for (const k of LOOP2)
      root.querySelectorAll(`[data-box="${w}.${k}"] > *`).forEach((e) => {
        e.disabled = !(k === 'kf' ? on.ff : on.cas);
      });
  }
}
function setStructure(w, v) {
  S[w].sch = v;
  touch();
  update();
}
function texts() {
  $('pick').value = S.scn;
  $('chH').textContent = valveText();
  const sc = SCN.find((s) => s.id === S.scn),
    see = [S.cmp && !S.dirty && sc.see, sc.note].filter(Boolean).join(' ');
  $('see').hidden = !see;
  $('see').textContent = see;
  $('back').hidden = !S.dirty;
  const u = unit(),
    o = S.obj,
    a = S.act,
    v = S.valve,
    sum = (k, t) => {
      root.querySelector(`[data-sum="${k}"]`).textContent = t;
    };
  const same = (k, name, f = fmt) => (!S.cmp || S.A[k] === S.B[k] ? `${name} ${f(S.A[k])}` : `${name} ${f(S.A[k])} / ${f(S.B[k])}`);
  sum('reg', `${S.form === 'isa' ? 'Kp, Ti, Td' : 'Kp, Ki, Kd'}, ${same('n', 'N')}, ${same('db', 'зона ±')} %`);
  root.querySelectorAll('[data-sum="obj"]').forEach((el) => {
    el.textContent =
      o.type === 'self'
        ? `K ${fmt(o.K)}, T ${fmt(o.T)}${o.T2 === null ? '' : ' / ' + fmt(o.T2)} ${u}, L ${fmt(o.L)} ${u}`
        : `скорость ${fmt(o.kr)} 1/${u}, L ${fmt(o.L)} ${u}`;
  });
  sum(
    'valve',
    (v.ch === 'eq' ? 'равнопроцентный, ' : '') +
      `залипание ${fmt(v.st)} %, люфт ${fmt(v.bl)} %` +
      (v.rate === null ? '' : `, ход ${fmt(v.rate)} %/${u}`),
  );
  sum('meas', `шум ±${fmt(S.meas.noise)} %, такт ${fmt(S.meas.ts)} ${u}`);
  sum(
    'act',
    a.mode === 'man'
      ? `ручной режим, выход ${fmt(Sim.startOut(S), 3)} → ${fmt(a.um)} %`
      : `уставка ${fmt(a.sp0)} → ${fmt(a.sp1)} %, возмущение ${fmt(a.d)} %` +
          (a.mode === 'win' ? `, ручной с ${fmt(a.t1)} до ${fmt(a.t2)} ${u}` : ''),
  );
}
/* What the characteristic does to this very loop: how strongly the valve acts at its working openings */
function valveText() {
  if (S.valve.ch === 'lin') return 'Клапан действует одинаково при любом открытии.';
  if (multi()) return 'Расход растёт тем быстрее, чем больше открыт клапан (R = 50).';
  const x0 = Sim.startOut(S),
    a = S.act,
    times = (r) => (Math.abs(r - 1) < 0.05 ? 'так же' : r > 1 ? `в ${fmt(r, 2)} раза сильнее` : `в ${fmt(1 / r, 2)} раза слабее`);
  const lead = 'Расход растёт тем быстрее, чем больше открыт клапан (R = 50, перепад постоянный). ';
  if (S.obj.type === 'int') {
    const x1 = x0 < 70 ? 80 : 40;
    return (
      lead +
      `Скорость задана для начального открытия ${fmt(x0, 3)} %. При ${x1} % клапан действует ${times(Sim.slope(S, x1) / Sim.slope(S, x0))}.`
    );
  }
  const at = (pv) => {
    const x = Sim.openFor(S, pv);
    return x === null
      ? `Для PV ${fmt(pv)} % не хватит и полного открытия.`
      : `При PV ${fmt(pv)} % клапан открыт на ${fmt(x, 2)} %, и 1 % хода меняет PV на ${fmt(Sim.gainAt(S, x), 2)} %.`;
  };
  return lead + at(a.sp0) + (a.sp1 === a.sp0 ? '' : ' ' + at(a.sp1));
}
function metrics() {
  const u = unit(),
    A = R.A,
    B = R.B,
    a = S.act;
  const st = A.metrics.step;
  let info = '';
  const sg = (v, t) => (v > 0 ? '+' : '') + t;
  if (a.mode === 'man' && !live)
    info = !st
      ? 'Ручной режим: регулятор не работает.'
      : `Ручной режим, ступенька выхода ${sg(a.um - Sim.startOut(S), fmt(a.um - Sim.startOut(S), 3))} %. ` +
        (st.slope !== undefined
          ? `PV меняется со скоростью ${sg(st.slope, fmt(st.slope, 3))} % в ${u === 'с' ? 'секунду' : 'минуту'} и сама не останавливается.`
          : `PV изменилась на ${sg(st.d, fix(st.d))} %, 63 % пути пройдено через ${fix(st.t63)} ${u}.`);
  let hi = 0;
  for (const r of S.cmp ? [A, B] : [A]) for (const v of r.pv) if (v > hi) hi = v;
  if (hi > 100.5)
    info += (info ? ' ' : '') + `PV ушла выше шкалы, до ${fmt(hi, 3)} %. Датчик показывает упор 100 %, и регулятор видит только его.`;
  $('info').hidden = !info;
  $('info').textContent = info;
  const all = live ? 'с момента пуска' : 'за весь график';
  const rows = [
    ['Перерегулирование', 'от величины ступеньки', (r) => r.metrics.os, (v) => fix(v) + ' %'],
    ['Время установления', 'до полосы ±2 % ступеньки', (r) => r.metrics.ts, (v) => fix(v, v < 10 ? 2 : 1) + ' ' + u],
    [
      multi() ? 'Отклонение после нагрузки' : 'Отклонение после возмущения',
      'наибольшее, % шкалы',
      (r) => r.metrics.dev,
      (v) => fix(v, 2) + ' %',
    ],
    ...(multi() ? [['Отклонение после перепада', 'наибольшее, % шкалы', (r) => r.metrics.sup, (v) => fix(v, 2) + ' %']] : []),
    ['IAE', `сумма модуля ошибки ${all}, %·${u}`, (r) => r.iae, (v) => fix(v)],
    [S.proc === 'draft' ? 'Общий ход привода' : 'Общий ход клапана', `${all}, %`, (r) => r.travel, (v) => fix(v, 0) + ' %'],
  ];
  $('met').innerHTML = rows
    .map(([n, h, f, t]) => {
      const x = S.cmp ? [f(A), f(B)] : [f(A)],
        top = Math.max(...x.filter((v) => v !== null && isFinite(v)), 1e-9);
      return (
        `<tr><th scope="row">${n}<small>${h}</small></th>` +
        x
          .map(
            (v, i) =>
              `<td class="${i ? 'cb' : 'ca'}">` +
              (v === null ? '—' : !isFinite(v) ? (live && (i ? B : A).metrics.open ? 'идёт' : 'не успел') : t(v)) +
              `<i style="width:${v === null ? 0 : !isFinite(v) ? 100 : Math.max(0, (v / top) * 100).toFixed(1)}%"${!S.cmp || v === null || v <= 0 ? ' hidden' : ''}></i></td>`,
          )
          .join('') +
        '</tr>'
      );
    })
    .join('');
  const brief = (f, t) =>
    (S.cmp ? [A, B] : [A])
      .map((r) => {
        const v = f(r);
        return v === null ? '—' : !isFinite(v) ? (live && r.metrics.open ? 'идёт' : 'не успел') : t(v);
      })
      .join(' / ');
  const [os, ts] = [brief(rows[0][2], rows[0][3]), brief(rows[1][2], rows[1][3])];
  root.querySelector('[data-sum="met"]').textContent =
    /^—( \/ —)?$/.test(os + '') && /^—( \/ —)?$/.test(ts + '')
      ? 'перерегулирование, установление, ход клапана'
      : `перерегулирование ${os}, установление ${ts}`;
}

/* ---------- chart ---------- */
const cv = $('cv'),
  cx = cv.getContext('2d');
let G = null;
function ticks(lo, hi, n) {
  const raw = (hi - lo) / n,
    m = 10 ** Math.floor(Math.log10(raw)),
    e = raw / m,
    s = (e > 5 ? 10 : e > 2 ? 5 : e > 1 ? 2 : 1) * m,
    out = [];
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + 1e-9 * s; v += s) out.push(+v.toFixed(10));
  return out;
}
function range(arrs, pad, min) {
  let lo = Infinity,
    hi = -Infinity;
  for (const a of arrs)
    for (const v of a) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  if (hi - lo < min) {
    const m = (hi + lo) / 2;
    lo = m - min / 2;
    hi = m + min / 2;
  }
  const p = (hi - lo) * pad;
  return [lo - p, hi + p];
}
const plus = (v) => (v > 0 ? '+' : '') + fmt(v);
const evName = (e) =>
  ({
    sp: `уставка ${fmt(e.v)}`,
    d: multi() ? `нагрузка ${plus(e.v)}` : e.v ? `возмущение ${fmt(e.v)}` : 'возмущение снято',
    d2: `перепад ${plus(e.v)}`,
    man: 'ручной',
    auto: 'автомат',
    um: `выход ${fmt(e.v)}`,
  })[e.k];
/* Sizes, scales and colours of the chart for the present state */
function geometry(W, H) {
  const a = S.act,
    end = R.A.t[R.A.t.length - 1],
    span = live ? a.dur : end,
    T0 = live ? Math.max(0, end - span) : 0,
    narrow = W < 500;
  const L = narrow ? 32 : 44,
    right = W - 6,
    top = 38,
    gap = 30,
    bot = 20,
    w = right - L,
    free = H - top - gap - bot,
    h1 = Math.round(free * 0.6),
    h2 = free - h1,
    y2 = top + h1 + gap;
  const vis = ['A', 'B'].filter(shown),
    man = a.mode === 'man' && !(live && live.ov.man === false);
  let [p0, p1] = range(
    [...vis.map((k) => R[k].pvm), man ? [a.sp0] : R.A.sp, live && live.ov.sp === null && !man ? [a.sp0, a.sp1] : []],
    live ? 0.02 : 0.07,
    2,
  );
  let [u0, u1] = range(
    vis.length ? vis.flatMap((k) => (multi() ? [R[k].u, R[k].f, R[k].ld] : [R[k].u, R[k].pos])) : [[a.u0]],
    live ? 0.02 : 0.08,
    5,
  );
  /* Live: whole steps of the scale, so it does not tremble with every new point */
  if (live) {
    const s = p1 - p0 > 12 ? 5 : 2;
    p0 = Math.floor(p0 / s) * s;
    p1 = Math.ceil(p1 / s) * s;
    u0 = Math.floor(u0 / 10) * 10;
    u1 = Math.ceil(u1 / 10) * 10;
  }
  u0 = Math.max(u0, -4);
  u1 = Math.min(u1, 104);
  const X = (t) => L + ((t - T0) / span) * w,
    Y1 = (v) => top + ((p1 - v) / (p1 - p0)) * h1,
    Y2 = (v) => y2 + ((u1 - v) / (u1 - u0)) * h2;
  const ink = css('--ink'),
    muted = css('--muted'),
    line = css('--line'),
    amber = css('--amber');
  return { W, H, L, right, top, bot, w, h1, h2, y2, T0, span, end, narrow, vis, man, p0, p1, u0, u1, X, Y1, Y2, ink, muted, line, amber };
}
function segment(x0, y0, x1, y1) {
  cx.beginPath();
  cx.moveTo(x0, y0);
  cx.lineTo(x1, y1);
  cx.stroke();
}
function drawAxes({ H, L, right, bot, w, T0, span, narrow, p0, p1, u0, u1, X, Y1, Y2, muted, line }) {
  const grid = (lo, hi, Y, n) => {
    for (const v of ticks(lo, hi, n)) {
      const y = Math.round(Y(v)) + 0.5;
      cx.strokeStyle = line;
      segment(L, y, right, y);
      cx.fillStyle = muted;
      cx.textAlign = 'right';
      cx.textBaseline = 'middle';
      cx.fillText(fmt(v), L - 5, y);
    }
  };
  grid(p0, p1, Y1, narrow ? 4 : 6);
  grid(u0, u1, Y2, narrow ? 3 : 4);
  cx.textBaseline = 'top';
  cx.fillStyle = muted;
  const times = ticks(T0, T0 + span, Math.max(3, Math.floor(w / 90)));
  times.forEach((t, i) => {
    const x = X(t);
    cx.textAlign = x < L + 14 ? 'left' : x > right - 28 ? 'right' : 'center';
    cx.fillText(fmt(t, 6) + (i === times.length - 1 ? ' ' + unit() : ''), Math.min(x, right), H - bot + 5);
  });
}
/* Titles double as the legend: a string is text, [width, dash, colour] is a sample of a line */
function drawTitles({ right, y2, man, ink, muted, amber }) {
  const P = PROC[S.proc];
  cx.textAlign = 'left';
  cx.textBaseline = 'alphabetic';
  const title = (y, parts) => {
    let x = 0;
    for (const q of parts) {
      if (typeof q === 'string') {
        cx.fillStyle = ink;
        cx.fillText(q, x, y);
        x += cx.measureText(q).width + 6;
      } else {
        const [width, dash, colour = muted] = q;
        cx.strokeStyle = colour;
        cx.lineWidth = width;
        cx.globalAlpha = width > 3 ? 0.5 : 1;
        cx.setLineDash(dash);
        segment(x, y - 4, x + 20, y - 4);
        cx.setLineDash([]);
        cx.globalAlpha = 1;
        x += 26;
      }
    }
    return x;
  };
  const x1 = title(12, man ? ['PV, %'] : ['PV, %', [1.5, [2, 3], ink], 'уставка']);
  title(
    y2 - 11,
    P.multi
      ? ['Выход', [1.5, []], P.flow, [6, []], P.use, [1.5, [6, 3], amber], '%']
      : ['Выход', [1.5, []], S.proc === 'draft' ? 'дымосос' : 'клапан', [6, []], '%'],
  );
  if (P.u === '%') return;
  const scale = P.lo ? `шкала ±${fmt(P.hi)} ${P.u}` : `100 % = ${fmt(P.hi)} ${P.u}`;
  if (x1 + cx.measureText(scale).width >= right) return;
  cx.fillStyle = muted;
  cx.textAlign = 'right';
  cx.fillText(scale, right, 12);
  cx.textAlign = 'left';
}
/* Neighbours of one kind merge, a label with no room near its line is left out */
function drawEvents({ W, H, right, top, bot, h1, y2, T0, end, X, amber }) {
  const list = [];
  for (const e of R.A.events) {
    if (e.t < T0 || e.t > end) continue;
    const q = list[list.length - 1];
    if (q && q.k === e.k && X(e.t) - X(q.t) < 10) list[list.length - 1] = e;
    else list.push(e);
  }
  let edge = 0;
  for (const e of list) {
    const x = Math.round(X(e.t)) + 0.5,
      name = evName(e),
      tw = cx.measureText(name).width;
    cx.strokeStyle = amber;
    cx.lineWidth = 1;
    cx.globalAlpha = 0.7;
    cx.setLineDash([3, 4]);
    segment(x, top - 4, x, top + h1);
    segment(x, y2, x, H - bot);
    cx.setLineDash([]);
    cx.globalAlpha = 1;
    const tx = Math.max(edge, Math.min(x - tw / 2, right - tw));
    if (tx <= x + 4 && tx + tw <= W) {
      cx.fillStyle = amber;
      cx.fillText(name, tx, 27);
      edge = tx + tw + 8;
    }
  }
}
/* One vertical min–max stroke per half pixel column: noise peaks survive any zoom */
function curve(t, v, X, Y) {
  cx.beginPath();
  let col = null,
    lo = 0,
    hi = 0,
    last = 0,
    x = 0,
    start = true;
  const flush = () => {
    if (col === null) return;
    if (start) cx.moveTo(x, lo);
    start = false;
    if (hi - lo > 0.5) {
      cx.lineTo(x, lo);
      cx.lineTo(x, hi);
    }
    cx.lineTo(x, last);
  };
  for (let i = 0; i < t.length; i++) {
    const px = X(t[i]),
      c = Math.floor(px * 2),
      y = Y(v[i]);
    if (c !== col) {
      flush();
      col = c;
      x = px;
      lo = hi = last = y;
    } else {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      last = y;
    }
  }
  flush();
  cx.stroke();
}
function drawCurves({ L, top, w, h1, h2, y2, narrow, vis, man, X, Y1, Y2, ink, amber }) {
  const pane = (y, h, f) => {
    cx.save();
    cx.beginPath();
    cx.rect(L, y - 2, w + 1, h + 4);
    cx.clip();
    f();
    cx.restore();
  };
  const each = (f) => {
    for (const k of vis) {
      cx.strokeStyle = css(k === 'A' ? '--a' : '--b');
      cx.setLineDash(k === 'A' ? [] : [8, 4]);
      f(R[k]);
    }
  };
  pane(top, h1, () => {
    if (!man) {
      cx.strokeStyle = ink;
      cx.lineWidth = 1.5;
      cx.setLineDash([2, 3]);
      curve(R.A.t, R.A.sp, X, Y1);
    }
    each((r) => {
      cx.lineWidth = 2.2;
      curve(r.t, r.pvm, X, Y1);
    });
  });
  pane(y2, h2, () => {
    each((r) => {
      cx.globalAlpha = 0.38;
      cx.lineWidth = narrow ? 4.5 : 6;
      curve(r.t, r.f || r.pos, X, Y2);
      cx.globalAlpha = 1;
      cx.lineWidth = 1.5;
      curve(r.t, r.u, X, Y2);
    });
    if (!R.A.ld) return;
    cx.strokeStyle = amber;
    cx.setLineDash([6, 3]);
    curve(R.A.t, R.A.ld, X, Y2);
  });
  cx.setLineDash([]);
}
function drawCursor({ W, H, L, top, bot, X, ink }) {
  const x = Math.round(X(cur)) + 0.5,
    text = `${fix(cur)} ${unit()}`,
    tw = cx.measureText(text).width + 10,
    bx = Math.max(L, Math.min(x - tw / 2, W - tw));
  cx.strokeStyle = ink;
  cx.lineWidth = 1;
  segment(x, top, x, H - bot);
  cx.fillStyle = ink;
  cx.fillRect(bx, H - bot + 2, tw, bot - 2);
  cx.fillStyle = css('--paper');
  cx.textAlign = 'left';
  cx.textBaseline = 'top';
  cx.fillText(text, bx + 5, H - bot + 5);
}
function draw() {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    dpr = window.devicePixelRatio || 1;
  if (!W || !R.A) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cx.clearRect(0, 0, W, H);
  G = geometry(W, H);
  cx.font = '12px ' + css('--f-mono');
  cx.lineWidth = 1;
  cx.lineJoin = 'round';
  drawAxes(G);
  drawTitles(G);
  drawEvents(G);
  drawCurves(G);
  if (cur !== null && (cur < G.T0 || cur > G.end)) cur = cur > G.end && !live ? G.end : null;
  if (cur !== null) drawCursor(G);
  readout();
}
function readout() {
  const t = cur === null ? G.end : cur,
    u = unit(),
    P = PROC[S.proc];
  say($('rT'), `t = ${fix(t)} ${u}`);
  for (const k of ['A', 'B']) {
    if (k === 'B' && !S.cmp) {
      for (const j of [0, 1, 2]) say($('rB' + j), '');
      continue;
    }
    const r = R[k],
      i = Math.max(0, Math.min(r.t.length - 1, Math.round((t - r.t[0]) / r.dt)));
    [r.pvm, r.u, r.pos].forEach((v, j) => {
      say($('r' + k + j), shown(k) ? fix(v[i]) : '');
    });
    showMimic(k, r.pvm[i], r.sp[i], r.u[i], r.pos[i], P, r.f && [r.f[i], r.ld[i]]);
  }
  attr(cv, 'aria-valuemin', +G.T0.toFixed(3));
  attr(cv, 'aria-valuemax', +(G.T0 + G.span).toFixed(3));
  attr(cv, 'aria-valuenow', +t.toFixed(3));
  attr(
    cv,
    'aria-valuetext',
    S.cmp
      ? `${fix(t)} ${u}: PV от A ${$('rA0').textContent}, PV от B ${$('rB0').textContent}`
      : `${fix(t)} ${u}: PV ${$('rA0').textContent} %, выход ${$('rA1').textContent} %`,
  );
}

/* A value of PV in the unit of the process */
const inUnit = (v, P) => fix((P.lo || 0) + (v / 100) * (P.hi - (P.lo || 0)), P.dg) + ' ' + P.u;

/* ---------- mimic: actuator on the left, process and its gauge on the right ---------- */
const polar = (cx0, cy0, r, v) => {
  const a = ((135 + 2.7 * Math.max(0, Math.min(100, v))) * Math.PI) / 180;
  return [cx0 + r * Math.cos(a), cy0 + r * Math.sin(a)].map((x) => x.toFixed(1));
};
const arc = (x, y, r, v) => {
  const [x1, y1] = polar(x, y, r, 0),
    [x2, y2] = polar(x, y, r, v);
  return `M${x1} ${y1}A${r} ${r} 0 ${v * 2.7 > 180 ? 1 : 0} 1 ${x2} ${y2}`;
};
const gauge = (x, y, r) =>
  `<circle class="bg" cx="${x}" cy="${y}" r="${r}"/><path class="trk" d="${arc(x, y, r - 7, 100)}"/><path class="arc" data-g="${x} ${y} ${r - 7}"/><path class="spm" data-gs="${x} ${y} ${r}"/><line class="nd" data-n="${x} ${y}" x1="${x}" y1="${y}" x2="${x}" y2="${y - r + 9}"/>`;
const column = (x, y, w, h) =>
  `<rect class="bg" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/><rect class="fill" data-col="${y + 1} ${h - 2}" x="${x + 1}" width="${w - 2}" opacity=".75"/><path class="spm" data-cs="${x - 4} ${w + 8} ${y + 1} ${h - 2}"/>`;
const PIC = {
  any: `<path class="p" d="M0 96H92"/><path class="fl" d="M0 96H92"/><rect class="bg" x="92" y="24" width="50" height="84" rx="4"/><text x="117" y="70" text-anchor="middle" style="font-size:13px">объект</text>${column(156, 24, 14, 84)}`,
  flow: `<path class="p" d="M0 90H180M0 102H180"/><path class="fl" data-by="pv" d="M0 96H180"/><path class="p" d="M130 76V90"/>${gauge(130, 42, 34)}`,
  press: `<path class="p" d="M0 96H86"/><path class="fl" d="M0 96H86"/><rect class="bg" x="86" y="82" width="88" height="28" rx="14"/><path class="p" d="M130 70V82"/>${gauge(130, 38, 32)}`,
  level: `<path class="p" d="M0 96H80V12H112V24"/><path class="fl" d="M0 96H80V12H112V24"/>${column(94, 26, 74, 78)}<path class="p" d="M168 98H180"/>`,
  temp: `<path class="p" d="M0 96H92"/><path class="fl" d="M0 96H92"/><rect class="bg" x="92" y="24" width="50" height="84" rx="4"/><path class="p" d="M92 96h34v-14h-22v-14h22v-14h-22"/>${column(158, 20, 12, 74)}<circle class="fill" cx="164" cy="101" r="9"/>`,
  draft: `<path class="p" d="M96 96H0"/><path class="fl" data-rev="1" d="M96 96H0"/><rect class="bg" x="96" y="82" width="78" height="30" rx="3"/><text x="135" y="101" text-anchor="middle">топка</text><path class="p" d="M130 70V82"/>${gauge(130, 38, 32)}`,
};
PIC.tank = PIC.level;
PIC.exch = PIC.temp;
/* The drum is a vessel with steam above the water */
PIC.drum = `<path class="p" d="M0 96H92V85"/><path class="fl" d="M0 96H92V85"/><path class="p" d="M130 34V14H180"/><path class="fl" data-by="ld" d="M130 34V14H180"/>${column(74, 34, 96, 50)}<path class="cut" d="M73 33H90A16 16 0 0 0 74 50V68A16 16 0 0 0 90 84V85H73ZM171 33H154A16 16 0 0 1 170 50V68A16 16 0 0 1 154 84V85H171Z"/><rect class="p" x="74" y="34" width="96" height="50" rx="16"/>`;
const VALVE = '<path class="p" d="M44 96V72"/><path class="v" d="M30 86L58 106V86L30 106Z"/><path class="v" d="M32 72a12 10 0 0 1 24 0Z"/>';
const FAN =
  '<circle class="v" cx="44" cy="96" r="17"/><g data-fan><path class="p" d="M44 96q-3-9 4-14M44 96q9-3 14 4M44 96q3 9-4 14M44 96q-9 3-14-4"/></g>';
let picOf = '',
  M = {};
function mimic() {
  if (picOf === S.proc) return;
  picOf = S.proc;
  $('rAct').textContent = PROC[S.proc].act + ', %';
  const fan = S.proc === 'draft';
  $('mim').innerHTML = ['A', 'B']
    .map(
      (
        k,
      ) => `<div style="--c: var(--${k.toLowerCase()})"><div class="hd"><span><svg viewBox="0 0 22 10" aria-hidden="true"><path d="M0 5H22" stroke="var(--c)" stroke-width="3"${k === 'B' ? ' stroke-dasharray="6 3"' : ''}/></svg>${k}</span><b data-pv></b></div><small data-sp></small><small data-u></small><small data-f2></small><small data-f3></small>
    <svg class="pic" viewBox="0 3 180 114" role="img" aria-label="${PROC[S.proc].act} и процесс, контур ${k}">${PIC[S.proc]}${fan ? FAN : VALVE}${column(8, 14, 10, 62)}<path class="cmd" data-cmd/><text class="val" x="26" y="${fan ? 62 : 52}" data-pos></text><text x="26" y="${fan ? 43 : 33}">${PROC[S.proc].act}</text></svg></div>`,
    )
    .join('');
  M = {};
  [...$('mim').children].forEach((el, i) => {
    const q = (s) => el.querySelector(s);
    M['AB'[i]] = {
      pv: q('[data-pv]'),
      sp: q('[data-sp]'),
      u: q('[data-u]'),
      f2: q('[data-f2]'),
      f3: q('[data-f3]'),
      pos: q('[data-pos]'),
      cmd: q('[data-cmd]'),
      cols: el.querySelectorAll('[data-col]'),
      sps: el.querySelectorAll('[data-cs]'),
      g: q('[data-g]'),
      gs: q('[data-gs]'),
      n: q('[data-n]'),
      fl: el.querySelectorAll('.fl'),
      fan: q('[data-fan]'),
      phase: [0, 0],
      speed: {},
      turn: 0,
    };
  });
  /* The actuator column has no setpoint: its mark is the command */
  for (const k of 'AB') M[k].sps[M[k].sps.length - 1].remove();
}
function showMimic(k, pv, sp, u, pos, P, flows) {
  const m = M[k],
    lim = (v) => Math.max(0, Math.min(100, v)),
    manual = S.act.mode === 'man' && !live;
  if (!m) return;
  const eng = (v) => inUnit(v, P);
  say(m.pv, eng(pv));
  say(m.sp, manual ? 'ручной режим' : 'уставка ' + eng(sp));
  say(m.pos, fix(pos, 0) + ' %');
  say(m.u, `выход ${fix(u, 0)} %`);
  say(m.f2, flows ? `${P.flow} ${fix(flows[0], 0)} %` : '');
  say(m.f3, flows ? `${P.use} ${fix(flows[1], 0)} %` : '');
  const cols = [...m.cols],
    own = cols.pop();
  const setCol = (el, v) => {
    const [y, h] = el.dataset.col.split(' ').map(Number),
      z = (h * lim(v)) / 100;
    attr(el, 'y', y + h - z);
    attr(el, 'height', z);
  };
  setCol(own, pos);
  cols.forEach((c) => setCol(c, pv));
  {
    const [y, h] = own.dataset.col.split(' ').map(Number),
      z = y + h - (h * lim(u)) / 100;
    attr(m.cmd, 'd', `M4 ${z.toFixed(1)}H22`);
  }
  if (cols.length) {
    const q = m.sps[0],
      [x, w, y, h] = q.dataset.cs.split(' ').map(Number);
    attr(q, 'd', manual ? '' : `M${x} ${(y + h - (h * lim(sp)) / 100).toFixed(1)}h${w}`);
  }
  if (m.g) {
    const [x, y, r] = m.g.dataset.g.split(' ').map(Number);
    attr(m.g, 'd', arc(x, y, r, Math.max(0.1, lim(pv))));
    const [a1, b1] = polar(x, y, r - 5, sp),
      [a2, b2] = polar(x, y, r + 7, sp);
    attr(m.gs, 'd', manual ? '' : `M${a1} ${b1}L${a2} ${b2}`);
    attr(m.n, 'transform', `rotate(${(-135 + 2.7 * lim(pv)).toFixed(1)} ${x} ${y})`);
  }
  m.speed = { pv, ld: flows?.[1] };
  m.v = flows ? flows[0] : pos;
}
/* The medium runs faster with a wider opening */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function spin(sec) {
  if (calm.matches) return;
  for (const k of 'AB') {
    const m = M[k];
    m.fl.forEach((e, i) => {
      m.phase[i] = (m.phase[i] - sec * (m.speed[e.dataset.by] ?? m.v) * 0.7) % 14;
      e.setAttribute('stroke-dashoffset', m.phase[i].toFixed(1));
    });
    if (m.fan) {
      m.turn = (m.turn + sec * m.v * 7) % 360;
      m.fan.setAttribute('transform', `rotate(${m.turn.toFixed(0)} 44 96)`);
    }
  }
}

/* ---------- live run: both loops step with the clock, every change acts from this moment on ---------- */
const signature = () => [S.valve.ch, S.meas.ts, S.obj.type, S.unit, S.act.sp0, S.act.u0, S.obj.ld0, S.scn].join();
function startLive(on = true) {
  const ov = { sp: null, d: null, d2: null, man: null, um: null };
  cancelAnimationFrame(live?.raf);
  live = {
    ov,
    on,
    sig: signature(),
    S,
    acc: 0,
    last: 0,
    shown: 0,
    wait: false,
    loop: { A: Sim.makeLoop(S, 'A', { live: true, ov }), B: Sim.makeLoop(S, 'B', { live: true, ov }) },
  };
  live.loop.A.step();
  live.loop.B.step();
  cur = null;
  live.raf = requestAnimationFrame(frame);
}
function stopLive() {
  cancelAnimationFrame(live?.raf);
  live = null;
  cur = null;
}
function liveView() {
  const from = live.loop.A.now.t - S.act.dur - live.loop.A.dt;
  for (const k of ['A', 'B']) R[k] = live.loop[k].view(from);
}
/* One panel for both views: live it takes over from this moment, on the whole chart it edits the planned step */
function panel() {
  const P = PROC[S.proc],
    n = live?.loop.A.now,
    a = S.act,
    man = live ? n.man : a.mode === 'man';
  const v = live
    ? { sp: n.sp, d: n.d, d2: n.d2, um: live.ov.man && live.ov.um === null ? null : +n.um.toFixed(1) }
    : { sp: man ? a.sp0 : a.sp1, d: a.d, d2: a.d2 ?? 0, um: a.um };
  for (const k in v) {
    const el = $('lv-' + k);
    const x = v[k] === null ? '' : fmt(v[k]);
    if (el !== root.activeElement && el.value !== x) el.value = x;
  }
  $('lv-um').placeholder = 'держит';
  $('umBox').hidden = !man;
  $('lvm').classList.toggle('solo-row', !man);
  const off = !live && man;
  $('lv-sp').disabled = off;
  $('pult')
    .querySelectorAll('[data-lv="sp"]')
    .forEach((b) => {
      b.disabled = off;
    });
  say($('lh-sp'), P.u === '%' ? '' : '= ' + inUnit(v.sp, P));
  say($('lh-d'), P.load.replace('например, ', ''));
  say($('lh-d2'), P.sup || '');
  say($('ll-d'), P.multi ? 'Нагрузка, %' : 'Возмущение, %');
  press('lvm', live ? (man ? 'man' : 'auto') : a.mode);
}
function frame(now) {
  if (!live) return;
  if (!live.on || asleep) {
    live.last = 0;
    return;
  }
  live.raf = requestAnimationFrame(frame);
  if (!live.last) {
    live.last = now;
    return;
  }
  if (now - live.last < 30) return; /* about 30 frames a second is enough */
  const sec = Math.min(0.25, (now - live.last) / 1000),
    { A, B } = live.loop;
  live.last = now;
  if (live.wait) return;
  live.acc += (sec * speed()) / (S.unit === 'min' ? 60 : 1);
  let k = Math.floor(live.acc / A.dt + 1e-9);
  live.acc -= k * A.dt;
  for (k = Math.min(k, 20000); k > 0; k--) {
    A.step();
    B.step();
  }
  liveView();
  panel();
  spin(sec);
  if (now - live.shown > 250) {
    live.shown = now;
    metrics();
  }
  draw();
}
function transport() {
  const run = live?.on;
  $('goT').textContent = run ? 'Пауза' : live ? 'Дальше' : 'Пуск';
  $('goI').setAttribute('d', run ? 'M2 1h4v12H2zM8 1h4v12H8z' : 'M2 1l11 6-11 6z');
  $('again').hidden = !live;
  $('spd').value = live ? String(speed()) : 'all';
  document.dispatchEvent(new Event('pid-run'));
}
const pace = () => {
  const x = speed();
  return x === 1
    ? '×1: реальное время'
    : S.unit === 'min' && x === 60
      ? '×60: секунда на экране = минута процесса'
      : `×${x}: секунда на экране = ${x} с процесса`;
};

/* ---------- events ---------- */
const at = (e) => {
  const b = cv.getBoundingClientRect();
  cur = Math.min(G.end, G.T0 + Math.max(0, Math.min(1, (e.clientX - b.left - G.L) / G.w)) * G.span);
  draw();
};
cv.addEventListener('pointermove', at);
cv.addEventListener('pointerdown', at);
for (const n of ['pointerleave', 'pointerup', 'pointercancel'])
  cv.addEventListener(n, (e) => {
    if (e.pointerType === 'mouse' ? n === 'pointerleave' : live?.on) {
      cur = null;
      draw();
    }
  });
cv.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
  if (e.key === 'Escape') cur = null;
  else if (e.key === 'Home') cur = G.T0;
  else if (e.key === 'End') cur = G.end;
  else if (d) cur = Math.max(G.T0, Math.min(G.end, (cur ?? G.end) + (d * G.span) / 200));
  else return;
  e.preventDefault();
  draw();
});
/* The colours follow the light and dark switch of the page */
new MutationObserver(() => S && draw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui', 'data-theme'] });
new ResizeObserver(() => S && draw()).observe(cv);
document.fonts?.ready.then(() => S && draw());

const touch = () => {
  S.dirty = true;
};
function put(path, v) {
  const f = def(path);
  v = Math.max(f.lo, Math.min(f.hi, +v.toPrecision(10)));
  delete bad[path];
  set(path, v);
  touch();
  update();
}
function nudge(path, dir) {
  const f = def(path),
    v = get(path);
  if (path in bad) {
    delete bad[path];
  }
  if (v === null || (v === 0 && f.geo)) {
    if (v === null || dir > 0) put(path, typeof f.s0 === 'function' ? f.s0() : f.s0);
    else update();
    return;
  }
  let st = f.st;
  if (f.geo) {
    const x = v * (dir < 0 ? 0.0999 : 0.1001),
      m = 10 ** Math.floor(Math.log10(x)),
      e = x / m;
    st = (e >= 5 ? 5 : e >= 2 ? 2 : 1) * m;
  }
  const k = v / st,
    next = dir > 0 ? Math.floor(k + 1e-6) + 1 : Math.ceil(k - 1e-6) - 1;
  put(path, next * st);
}
const ctlEl = $('main');
const LV = { sp: [0, 100], d: [-100, 100], d2: [-90, 100], um: [0, 100] };
const PLAN = { sp: 'act.sp1', d: 'act.d', d2: 'act.d2', um: 'act.um' };
function setLive(k, v) {
  if (!isFinite(v)) return;
  v = Math.max(LV[k][0], Math.min(LV[k][1], +v.toFixed(3)));
  if (live) live.ov[k] = v;
  else put(PLAN[k], v);
}
function nudgeLive(k, dir) {
  const v = live ? (live.ov[k] ?? live.loop.A.now[k]) : get(PLAN[k]);
  setLive(k, (dir > 0 ? Math.floor(v / 5 + 1e-6) + 1 : Math.ceil(v / 5 - 1e-6) - 1) * 5);
  if (live && !live.on) $('lv-' + k).value = fmt(live.ov[k]);
}
$('pult').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.lv) {
    if (held) {
      held = false;
      return;
    }
    nudgeLive(b.dataset.lv, +b.dataset.d);
  }
  if (b.closest('#lvm') && !live) {
    if (b.dataset.v === S.act.mode) return;
    S.act.mode = b.dataset.v;
    touch();
    update();
  } else if (b.closest('#lvm')) {
    const man = b.dataset.v === 'man';
    if (man !== live.loop.A.now.man) {
      live.ov.man = man;
      live.ov.um = null;
    }
    if (!live.on) press('lvm', b.dataset.v);
  }
});
$('pult').addEventListener('change', (e) => {
  const k = e.target.dataset.lvf,
    raw = e.target.value.trim().replace(',', '.').replace('−', '-');
  if (k && raw !== '') setLive(k, Number(raw));
});
$('pult').addEventListener('keydown', (e) => {
  const k = e.target.dataset.lvf;
  if (!k) return;
  if (e.key === 'Enter') e.target.blur();
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    nudgeLive(k, e.key === 'ArrowUp' ? 1 : -1);
    e.target.value = fmt(live ? live.ov[k] : get(PLAN[k]));
  }
});
$('go').addEventListener('click', () => {
  if (!live) {
    startLive(true);
    update();
    if (speed() > 1) setTimeout(() => toast(pace()));
  } else {
    live.on = !live.on;
    live.last = 0;
    if (live.on) {
      cur = null;
      live.raf = requestAnimationFrame(frame);
    } else metrics();
  }
  transport();
});
$('again').addEventListener('click', () => {
  startLive(true);
  update();
  transport();
});
$('spd').addEventListener('change', (e) => {
  if (e.target.value === 'all') {
    stopLive();
    update();
  } else {
    S.spd = +e.target.value;
    if (!live) {
      startLive(true);
      update();
    }
    save();
    toast(pace());
  }
  transport();
});
$('cmp').addEventListener('click', () => {
  S.cmp = !S.cmp;
  if (!S.cmp) for (const k in bad) if (k.startsWith('B.')) delete bad[k];
  update();
});
/* A tap is one step, holding repeats it */
let hold = 0,
  held = false;
const stop = () => {
  clearTimeout(hold);
  clearInterval(hold);
  hold = 0;
};
ctlEl.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-st], [data-lv]');
  held = false;
  if (!b) return;
  stop();
  hold = setTimeout(() => {
    held = true;
    hold = setInterval(
      () => {
        root.activeElement?.matches?.('[data-f], [data-lvf]') && root.activeElement.blur();
        if (b.dataset.lv) nudgeLive(b.dataset.lv, +b.dataset.d);
        else nudge(b.dataset.st, +b.dataset.d);
      },
      b.dataset.lv ? 180 : 90,
    );
  }, 450);
});
for (const n of ['pointerup', 'pointercancel', 'blur']) addEventListener(n, stop);
ctlEl.addEventListener('pointerleave', stop);
ctlEl.addEventListener('contextmenu', (e) => {
  if (e.target.closest('[data-st], [data-lv]')) e.preventDefault();
});
$('pult').addEventListener('focusout', () => setTimeout(panel));
ctlEl.addEventListener('scroll', stop, true);
ctlEl.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.st) {
    if (held) {
      held = false;
      return;
    }
    nudge(d.st, +d.d);
    return;
  }
  if (d.copy) return copy(d.copy);
  if (d.move) {
    const [from, to] = d.move;
    S[to] = clone(S[from]);
    for (const k in bad) if (k[0] === to && k[1] === '.') delete bad[k];
    touch();
    update();
    toast(`Настройка ${from} перенесена в ${to}`);
    return;
  }
  if (d.sch) {
    const on = { cas: Sim.hasFlow(S[d.w]), ff: Sim.hasLoad(S[d.w]) };
    on[d.sch] = !on[d.sch];
    return setStructure(d.w, on.cas ? (on.ff ? 'both' : 'cas') : on.ff ? 'ff' : 'one');
  }
  const g = b.closest('.seg')?.id;
  if (g === 'schA' || g === 'schB') return setStructure(g[3], d.v);
  if (g === 'form' && d.v !== S.form) {
    bad = {};
    S.form = d.v;
    convert(S.A, d.v);
    convert(S.B, d.v);
    update();
  }
  if (g === 'unit' && d.v !== S.unit) {
    S.unit = d.v;
    S.spd = 0;
    touch();
    update();
    transport();
  }
  if (g === 'ch' && d.v !== S.valve.ch) {
    S.valve.ch = d.v;
    touch();
    update();
  }
  if (g === 'type' && d.v !== S.obj.type) {
    S.obj.type = d.v;
    bad = {};
    touch();
    update();
  }
  if (g === 'mode' && d.v !== S.act.mode) {
    S.act.mode = d.v;
    for (const k of ['um', 't0', 't1', 't2', 'sp1', 'tsp']) delete bad['act.' + k];
    touch();
    update();
  }
});
ctlEl.addEventListener('input', (e) => {
  const path = e.target.dataset.f;
  if (!path) return;
  const f = def(path),
    raw = e.target.value.trim().replace(',', '.').replace('−', '-').replace(/\s/g, ''),
    v = Number(raw);
  if (raw === '' && f.opt) {
    delete bad[path];
    set(path, null);
  } else if (raw === '' || !isFinite(v) || v < f.lo || v > f.hi) bad[path] = 1;
  else {
    delete bad[path];
    set(path, v);
  }
  touch();
  update();
});
/* On leaving, a wrong entry returns to the last good value */
ctlEl.addEventListener('focusout', (e) => {
  const p = e.target.dataset?.f;
  if (p) {
    delete bad[p];
    setTimeout(update);
  }
});
ctlEl.addEventListener('keydown', (e) => {
  const p = e.target.dataset.f;
  if (!p) return;
  if (e.key === 'Enter') e.target.blur();
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    nudge(p, e.key === 'ArrowUp' ? 1 : -1);
    e.target.value = get(p) === null ? '' : fmt(get(p));
  }
});
for (const w of ['A', 'B']) {
  $('aw' + w).addEventListener('change', (e) => {
    S[w].aw = e.target.checked;
    touch();
    update();
  });
  $('k' + w).addEventListener('click', () => {
    S.hide[w] = !S.hide[w];
    update();
  });
}
$('pick').addEventListener('change', (e) => openScenario(e.target.value));
$('back').addEventListener('click', () => openScenario(S.scn));

let tt;
function toast(t) {
  $('toast').textContent = t;
  $('toast').classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(() => $('toast').classList.remove('on'), 2200);
}
async function copy(w) {
  const c = S[w],
    g = Sim.gains(c, S.form),
    u = unit(),
    ti = g.ki > 0 ? g.kp / g.ki : 0,
    td = g.kd / g.kp;
  const text = [
    S.cmp ? `Регулятор ${w}, песочница ПИД` : 'Коэффициенты из песочницы ПИД',
    `Kp = ${fmt(g.kp)}, Ti = ${ti ? fmt(ti) + ' ' + u : 'выключено'}, Td = ${fmt(td)} ${u}`,
    `Kp = ${fmt(g.kp)}, Ki = ${fmt(g.ki)} 1/${u}, Kd = ${fmt(g.kd)} ${u}`,
    ...(multi() && Sim.hasFlow(c)
      ? [`Регулятор расхода: Kp = ${fmt(c.p2)}, ${S.form === 'par' ? 'Ki' : 'Ti'} = ${fmt(c.i2)} ${S.form === 'par' ? '1/' : ''}${u}`]
      : []),
    ...(multi() && Sim.hasLoad(c) ? [`Упреждение: ${fmt(c.kf)} % выхода на 1 % нагрузки`] : []),
    `Выход ${fmt(c.umin)}–${fmt(c.umax)} %, фильтр D: N = ${fmt(c.n)}, зона нечувствительности ±${fmt(c.db)} %, защита от насыщения ${c.aw ? 'включена' : 'выключена'}` +
      (c.imin !== null || c.imax !== null
        ? `, интегральная часть от ${c.imin === null ? '−∞' : fmt(c.imin)} до ${c.imax === null ? '+∞' : fmt(c.imax)} %`
        : ''),
    'Проверено только на модели: перед вводом нужен шаговый тест на контуре.',
  ].join('\n');
  const box = $('clip');
  try {
    await navigator.clipboard.writeText(text);
    box.hidden = true;
    toast(S.cmp ? `Коэффициенты ${w} скопированы` : 'Коэффициенты скопированы');
  } catch (e) {
    box.hidden = false;
    box.value = text;
    box.focus();
    box.select();
    toast('Буфер недоступен: скопируйте текст из поля');
  }
}

/* ---------- start ---------- */
function start(d) {
  let saved = d?.S;
  if (!saved)
    try {
      saved = JSON.parse(localStorage.getItem(KEY));
    } catch (e) {}
  try {
    const o = JSON.parse(localStorage.getItem(OWN));
    if (o?.S?.obj && o.S.A && o.S.B && o.S.act && PROC[o.S.proc]) own = o;
  } catch (e) {}
  setOwn(own);
  S = restore(saved);
  if (!asleep) {
    update();
    transport();
  } /* else on the first visit to the tab */
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ S }));
if (hot?.ready) hot.ready(start);
else start(hot?.data);

/* ---------- links with the other tabs ---------- */
$('toTune').addEventListener('click', (e) => {
  e.preventDefault();
  window.pidApp.show('tune');
});
$('calc').addEventListener('click', () => window.pidApp.calculate(clone(S)));
window.pidBox = {
  /* A hidden tab neither starts nor steps: a run goes on from the same moment */
  sleep(on) {
    asleep = on;
    document.dispatchEvent(new Event('pid-run'));
    if (on || !S) return;
    if (!ready) {
      update();
      transport();
      return;
    }
    if (live?.on) {
      live.last = 0;
      cancelAnimationFrame(live.raf);
      live.raf = requestAnimationFrame(frame);
    }
    draw();
  },
  running: () => !asleep && !!live?.on,
  redraw() {
    if (ready && !asleep) draw();
  },
  open(id) {
    openScenario(id);
  },
  own(o) {
    if (!S) return;
    if (live) stopLive();
    setOwn(o);
    try {
      localStorage.setItem(OWN, JSON.stringify(o));
    } catch (e) {}
    S.cmp = false;
    openScenario('own');
    S.cmp = false;
    S.spd = o.spd;
    update();
    transport();
    save();
  },
  base,
};
