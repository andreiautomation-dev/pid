/* Calculations: units, gas under normal conditions, temperature sensors, 24 V supply, IP subnets. What is typed stays as it is, the rest follows */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-tools',
    { toNum } = window.pidTune,
    app = window.pidApp;
  const now = { tool: 'units', q: 'p', gauge: '1', norm: '0', sensor: 'pt100', tc: 'K', area: '1.5' };
  /* by: the last field typed in of those that follow each other */
  const by = { p: 'uBar', t: 'uC', f: 'uM3h', gas: 'gQ', temp: 'sT', ip: 'iM' };
  const START = {
    uBar: '1',
    uC: '20',
    uM3h: '10',
    uRho: '1000',
    gP: '5',
    gT: '20',
    gQ: '100',
    sT: '100',
    sCold: '0',
    cU: '24',
    cI: '2',
    cL: '50',
    bA: '10',
    iA: '192.168.0.1',
    iM: '255.255.255.0',
    iB: '192.168.0.10',
  };
  const loads = [
    ['', '1', '500'],
    ['', '', ''],
    ['', '', ''],
  ];

  const get = (id) => toNum($(id).value);
  const local = (s) => s.replace('.', app.dec);
  const put = (id, x, digits = 6) => {
    $(id).value = isFinite(x) ? local(String(+x.toPrecision(digits))) : '';
  };
  const fixed = (x, d) => local((+x.toFixed(d) || 0).toFixed(d)).replace('-', '−');
  /* Rows of numbers: the points one under another in a centred column */
  const body = (rows) => {
    const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
    return rows.map((r) => `<tr>${r.map((x, i) => `<td><span style="width:${wide[i]}ch">${x}</span></td>`).join('')}</tr>`).join('');
  };
  const bad = (id, on) => (on ? $(id).setAttribute('aria-invalid', 'true') : $(id).removeAttribute('aria-invalid'));
  const pill = (id, [kind, name, say] = ['', '', '']) => {
    $(id + 'Pill').className = 'pill ' + kind;
    $(id + 'Pill').textContent = name;
    $(id + 'Say').textContent = say;
    $(id + 'Pill').parentNode.hidden = !name;
  };

  /* base = (x − zero) · k; a mass becomes a volume by the density */
  function units() {
    for (const box of document.querySelectorAll('#tools [data-link]')) {
      const q = box.dataset.link,
        rho = get('uRho'),
        from = $(by[q]);
      const scale = (e) => e.dataset.k / ('mass' in e.dataset ? rho : 1);
      const base = (toNum(from.value) - (from.dataset.zero || 0)) * scale(from);
      const wrong = q === 't' && base < 0;
      for (const e of box.querySelectorAll('[data-k]')) {
        if (e !== from) put(e.id, wrong ? NaN : base / scale(e) + +(e.dataset.zero || 0));
        bad(e.id, e === from && (isNaN(toNum(e.value)) || wrong));
      }
    }
    bad('uRho', !(get('uRho') > 0));
  }

  function gas() {
    const p = get('gP') + (now.gauge === '1' ? 1.01325 : 0),
      t = get('gT') + 273.15,
      k = (p / 1.01325) * ((+now.norm + 273.15) / t),
      ok = p > 0 && t > 0;
    bad('gP', !(p > 0));
    bad('gT', !(t > 0));
    if (by.gas === 'gQ') put('gN', ok ? get('gQ') * k : NaN);
    else put('gQ', ok ? get('gN') / k : NaN);
    for (const id of ['gQ', 'gN']) bad(id, id === by.gas && !(get(id) >= 0));
  }

  /* IEC 60751: ohms of a platinum resistor of 100 Ω at t °C */
  const platinum = (t) => 100 * (1 + 3.9083e-3 * t - 5.775e-7 * t * t - (t < 0 ? 4.183e-12 * (t - 100) * t ** 3 : 0));
  function volts(type, t) {
    const { parts, exp } = TC[type],
      [from, , ...c] = parts.find((p) => t <= p[1]) || parts[parts.length - 1];
    return c.reduceRight((s, a) => s * t + a, 0) + (exp && from >= 0 ? exp[0] * Math.exp(exp[1] * (t - exp[2]) ** 2) : 0);
  }
  const POINTS = {
    pt: [-50, 0, 50, 100, 150, 200, 300, 400],
    K: [0, 100, 200, 300, 400, 600, 800, 1000],
    J: [0, 100, 200, 300, 400, 500, 600, 700],
    T: [-100, 0, 50, 100, 150, 200, 300, 400],
    E: [0, 100, 200, 300, 400, 500, 600, 800],
    S: [0, 200, 400, 600, 800, 1000, 1200, 1400],
    B: [400, 600, 800, 1000, 1200, 1400, 1600, 1800],
  };
  /* The range of the table and the reading over the temperature. Type B is not used below 50 °C: there its voltage falls and rises again */
  function sensor() {
    const type = now.tc;
    if (now.sensor !== 'tc') return { lo: -200, hi: 850, d: 2, f: (t) => platinum(t) * (now.sensor === 'pt1000' ? 10 : 1), at: POINTS.pt };
    const cold = get('sCold'),
      { parts } = TC[type];
    return {
      lo: type === 'B' ? 50 : parts[0][0],
      hi: parts[parts.length - 1][1],
      d: 3,
      f: (t) => volts(type, t) - volts(type, cold),
      at: POINTS[{ N: 'K', R: 'S' }[type] || type],
      cold,
    };
  }
  function temp() {
    const s = sensor(),
      tc = now.sensor === 'tc',
      coldOk = !tc || (s.cold >= 0 && s.cold <= 100);
    $('sColdBox').hidden = !tc;
    $('sUnit').textContent = $('sHead').textContent = tc ? 'мВ' : 'Ом';
    bad('sCold', !coldOk);
    const x = get(by.temp);
    let ok = coldOk && !isNaN(x);
    if (by.temp === 'sT') {
      ok &&= x >= s.lo && x <= s.hi;
      $('sR').value = ok ? local(s.f(x).toFixed(s.d)) : '';
    } else {
      const half = 0.51 / 10 ** s.d; /* a rounded reading of the last degree is still in the range */
      ok &&= x >= s.f(s.lo) - half && x <= s.f(s.hi) + half;
      let [a, b] = [s.lo, s.hi];
      if (ok) for (let i = 0; i < 60; i++) s.f((a + b) / 2) < x ? (a = (a + b) / 2) : (b = (a + b) / 2);
      $('sT').value = ok ? local(String(+a.toFixed(1))) : '';
    }
    for (const id of ['sT', 'sR']) bad(id, id === by.temp && !ok);
    $('sSay').textContent = coldOk ? `От ${fixed(s.lo, 0)} до ${fixed(s.hi, 0)} °C` : 'Холодный спай: от 0 до 100 °C';
    $('sRows').innerHTML = coldOk ? body(s.at.map((t) => [fixed(t, 0), fixed(s.f(t), s.d)])) : '';
  }

  /* Ω/km at 20 °C, copper, class 5: IEC 60228 */
  const OHM = { 0.5: 39, 0.75: 26, 1: 19.5, 1.5: 13.3, 2.5: 7.98, 4: 4.95, 6: 3.3, 10: 1.91 };
  function wire() {
    const [u, i, l] = ['cU', 'cI', 'cL'].map(get),
      drop = (2 * OHM[now.area] * l * i) / 1000,
      end = u - drop,
      ok = u > 0 && i >= 0 && l >= 0;
    bad('cU', !(u > 0));
    bad('cI', !(i >= 0));
    bad('cL', !(l >= 0));
    $('cEnd').textContent = ok ? fixed(Math.max(0, end), 1) : '';
    $('cDrop').textContent = ok ? fixed(drop, 1) : '';
    $('cPart').textContent = ok ? fixed((100 * drop) / u, 1) : '';
    const max = ((u - 20.4) * 500) / (OHM[now.area] * i);
    $('cMax').textContent = ok && i > 0 && max > 0 ? `кабель не длиннее ${fixed(Math.floor(max), 0)} м` : '—';
    pill(
      'c',
      !ok
        ? undefined
        : end > 28.8
          ? ['bad', 'Много', 'Выше допуска 28,8 В.']
          : end >= 20.4
            ? ['good', 'Хватает', 'В допуске 20,4–28,8 В.']
            : end >= 19.2
              ? ['warn', 'На пределе', 'Годится только модулям с допуском от 19,2 В.']
              : ['bad', 'Мало', 'Ниже допуска 19,2 В.'],
    );
  }

  function rows() {
    $('bRows').innerHTML =
      '<b>Потребитель</b><b>Штук</b><b>мА</b>' +
      loads
        .map((_, r) =>
          ['Потребитель', 'Штук', 'мА']
            .map(
              (name, c) =>
                `<input type="text" ${c ? 'inputmode="decimal"' : 'maxlength="24"'} autocomplete="off" aria-label="${name}, строка ${r + 1}" data-r="${r}" data-c="${c}">`,
            )
            .join(''),
        )
        .join('');
    for (const e of $('bRows').querySelectorAll('input')) e.value = loads[e.dataset.r][e.dataset.c];
    $('bAdd').hidden = loads.length > 11;
  }
  function psu() {
    let sum = 0,
      ok = get('bA') > 0;
    bad('bA', !ok);
    for (const [r, [, n, ma]] of loads.entries()) {
      if (!n && !ma) continue;
      const good = [n, ma].map((x) => toNum(x) >= 0);
      ok &&= good[0] && good[1];
      sum += (toNum(n) * toNum(ma)) / 1000;
      good.forEach((g, i) => ($('bRows').querySelector(`[data-r="${r}"][data-c="${i + 1}"]`).ariaInvalid = g ? null : 'true'));
    }
    const rated = get('bA');
    $('bSum').textContent = ok ? fixed(sum, 2) : '';
    $('bPart').textContent = ok ? fixed((100 * sum) / rated, 0) : '';
    $('bRest').textContent = ok ? fixed(rated - sum, 2) : '';
    pill(
      'b',
      !ok ? undefined : sum > rated ? ['bad', 'Перегрузка', 'Нужен блок мощнее.'] : ['good', 'Хватает', 'Нагрузка не больше номинала.'],
    );
  }

  /* An address as a number; the keypad of a phone may give a comma for a point */
  const ip = (s) => {
    const m = s
      .trim()
      .replace(/,/g, '.')
      .match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    return m && m.slice(1).every((x) => x < 256) ? m.slice(1).reduce((a, x) => a * 256 + +x, 0) : NaN;
  };
  const dots = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
  const mask = (p) => (p ? (-1 << (32 - p)) >>> 0 : 0);
  function subnet() {
    /* 192.168.0.1/24 gives the prefix at once */
    const slash = $('iA').value.match(/^([^/]+)\/(\d+)$/);
    if (slash && slash[2] <= 32) {
      [, $('iA').value, $('iP').value] = slash;
      by.ip = 'iP';
    }
    let p = toNum($('iP').value);
    if (by.ip === 'iM') {
      const m = ip($('iM').value);
      p = [...Array(33).keys()].find((x) => mask(x) === m) ?? NaN;
      $('iP').value = isNaN(p) ? '' : p;
    } else {
      if (!(p >= 0 && p <= 32 && p === Math.round(p))) p = NaN;
      $('iM').value = isNaN(p) ? '' : dots(mask(p));
    }
    const a = ip($('iA').value),
      b = ip($('iB').value),
      second = $('iB').value.trim() !== '';
    bad('iA', isNaN(a));
    bad('iB', second && isNaN(b));
    bad('iM', by.ip === 'iM' && isNaN(p));
    bad('iP', by.ip === 'iP' && isNaN(p));
    if (isNaN(a) || isNaN(p)) {
      $('iFacts').innerHTML = '';
      return pill('i');
    }
    const net = (a & mask(p)) >>> 0,
      last = (net | ~mask(p)) >>> 0,
      small = p > 30;
    const taken = (x) => !small && (x === net || x === last);
    $('iFacts').innerHTML = [
      ['Сеть', `${dots(net)}/${p}`],
      ['Первый', dots(small ? net : net + 1)],
      ['Последний', dots(small ? last : last - 1)],
      ['Broadcast', small ? '—' : dots(last)],
      ['Устройств', String(2 ** (32 - p) - (small ? 0 : 2))],
    ]
      .map(([x, y]) => `<dt>${x}</dt><dd class="mono">${y}</dd>`)
      .join('');
    const same = (b & mask(p)) >>> 0 === net;
    pill(
      'i',
      taken(a) || (second && taken(b))
        ? ['bad', 'Занят', 'Адрес сети и Broadcast устройству не дают.']
        : !second || isNaN(b)
          ? undefined
          : a === b
            ? ['bad', 'Совпадают', 'У двух устройств один адрес.']
            : same
              ? ['good', 'Одна подсеть', 'Связь без маршрутизатора.']
              : ['warn', 'Разные подсети', 'Нужен маршрутизатор или другая маска.'],
    );
  }

  const CALC = { units, gas, temp, wire, psu, ip: subnet };
  function render() {
    app.choose('tools', now);
    CALC[now.tool]();
    const v = {};
    for (const id of new Set([...Object.keys(START), ...Object.values(by)])) v[id] = $(id).value;
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...now, by, v, loads }));
    } catch (e) {}
  }

  $('tools').addEventListener('input', ({ target: e }) => {
    if (e.dataset.r) loads[e.dataset.r][e.dataset.c] = e.value;
    const link = e.closest('[data-link]')?.dataset.link;
    if (link && e.id !== 'uRho') by[link] = e.id;
    for (const [k, ids] of [
      ['gas', ['gQ', 'gN']],
      ['temp', ['sT', 'sR']],
      ['ip', ['iM', 'iP']],
    ])
      if (ids.includes(e.id)) by[k] = e.id;
    render();
  });
  $('bAdd').addEventListener('click', () => {
    loads.push(['', '', '']);
    rows();
    render();
    $('bRows')
      .querySelector(`[data-r="${loads.length - 1}"]`)
      .focus();
  });
  app.choices('tools', now, (k) => {
    /* The other sensor at the same temperature */
    if (k === 'sensor' || k === 'tc') by.temp = 'sT';
    render();
  });
  for (const [id, x] of Object.entries(START)) $(id).value = local(x);
  for (const id of ['iA', 'iM', 'iB']) $(id).value = START[id];
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('tools', now, d);
    for (const k in by) if ($(d.by[k])) by[k] = d.by[k];
    for (const id in d.v) if ($(id)) $(id).value = String(d.v[id]);
    if (d.loads.length) loads.splice(0, loads.length, ...d.loads.slice(0, 12).map((r) => [0, 1, 2].map((c) => String(r[c] ?? ''))));
  } catch (e) {}
  if (/iP(hone|ad|od)/.test(navigator.userAgent))
    for (const id of ['uC', 'uF', 'gT', 'sT', 'sR']) $(id).inputMode = 'text'; /* no minus on its keypad */
  rows();
  for (const f of Object.values(CALC)) f();
  render();
}
