/* Calculations: units, gas under normal conditions, steam, flow and level by pressure, level in a boiler drum, temperature sensors, 24 V supply, motor,
  IP subnets, CRC, Kv of a valve, error of a measuring loop.
  What is typed stays as it is, the rest follows */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-tools',
    { toNum } = window.pidTune,
    app = window.pidApp,
    { fixed, pill } = app,
    { boils, pressure, water, steam: vapour } = window.pidSteam,
    ATM = 1.01325,
    MOST = 165; /* bar absolute, the limit of the formulas for steam */
  const now = {
    tool: 'units',
    q: 'p',
    gauge: '1',
    norm: '0',
    root: 'plc',
    leg: 'dry',
    sensor: 'pt100',
    tc: 'K',
    dc: 'wire',
    area: '1.5',
    crc: 'make',
    medium: 'liquid',
    find: 'kv',
    kind: 'air',
    steam: 'sat',
    loop: 'ma',
    class: 'a',
    wires: '2',
  };
  /* by: the last field typed in of those that follow each other */
  const by = {
    p: 'uBar',
    t: 'uC',
    f: 'uM3h',
    gas: 'gQ',
    flow: 'fY',
    level: 'lX',
    steam: 'wP',
    drum: 'dX',
    temp: 'sT',
    motor: 'rF',
    ip: 'iM',
  };
  const START = {
    uBar: '1',
    uC: '20',
    uM3h: '10',
    uRho: '1000',
    gP: '5',
    gT: '20',
    gQ: '100',
    fP: '100',
    fQ: '50',
    fY: '25',
    lLo: '0',
    lHi: '5',
    lRho: '1000',
    lRho2: '1000',
    lH: '6',
    lX: '2.5',
    sT: '100',
    sCold: '0',
    cU: '24',
    cI: '2',
    cL: '50',
    bA: '10',
    mP: '5.5',
    mU: '400',
    mCos: '0.83',
    mEta: '91.9',
    mF: '50',
    mN: '1470',
    rF: '25',
    iA: '192.168.0.1',
    iM: '255.255.255.0',
    iB: '192.168.0.10',
    xB: '',
    vQ: '10',
    vN: '1000',
    vK: '10',
    vD: '1',
    vR: '1000',
    v1: '4',
    v2: '2',
    vT: '20',
    vG: '1.293',
    vX: '0.7',
    vF: '1',
    vS: '250',
    wP: '4',
    wX: '250',
    dBase: '600',
    dZ: '300',
    dT: '50',
    dW: '40',
    dP: '0',
    dX: '0',
    eLo: '0',
    eHi: '100',
    eS: '0.2',
    eM: '0.3',
    eR: '20',
    eT: '100',
    eK: '1',
    eL: '20',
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
  const bad = (id, on) => (on ? $(id).setAttribute('aria-invalid', 'true') : $(id).removeAttribute('aria-invalid'));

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
    const p = get('gP') + (now.gauge === '1' ? ATM : 0),
      t = get('gT') + 273.15,
      k = (p / ATM) * ((+now.norm + 273.15) / t),
      ok = p > 0 && t > 0;
    bad('gP', !(p > 0));
    bad('gT', !(t > 0));
    if (by.gas === 'gQ') put('gN', ok ? get('gQ') * k : NaN);
    else put('gQ', ok ? get('gN') / k : NaN);
    for (const id of ['gQ', 'gN']) bad(id, id === by.gas && !(get(id) >= 0));
  }

  /* Four digits, whatever the size */
  const four = (x) => fixed(x, Math.max(0, 3 - Math.floor(Math.log10(x.toPrecision(4)))));
  /* As many decimals as a number of this size needs in a table */
  const places = (x) => (x <= 10 ? 3 : x <= 100 ? 2 : x <= 1000 ? 1 : 0);
  /* Fields that follow each other: the one typed in gives x by its "from", the others show their "to". Returns x, NaN if it is out of the limits */
  function follow(q, fields, lo, hi) {
    const [from] = fields[by[q]],
      x = from(get(by[q])),
      ok = x >= lo && x <= hi;
    for (const id in fields) {
      if (id !== by[q]) put(id, ok ? fields[id][1](x) : NaN, 5);
      bad(id, id === by[q] && !ok);
    }
    return ok ? x : NaN;
  }
  const positive = (ids) => ids.map((id) => (bad(id, !(get(id) > 0)), get(id) > 0)).every(Boolean);
  const CHECK = [0, 0.25, 0.5, 0.75, 1];

  /* x is the share of the largest flow; its square is the share of the differential pressure */
  function flow() {
    const ok = positive(['fP', 'fQ']),
      [dp, q] = [get('fP'), get('fQ')],
      sensor = now.root === 'sensor';
    const mA = (x) => 4 + 16 * (sensor ? x : x * x),
      back = (i) => (sensor ? (i - 4) / 16 : Math.sqrt((i - 4) / 16));
    follow(
      'flow',
      { fX: [(p) => Math.sqrt(p / dp), (x) => x * x * dp], fY: [(f) => f / q, (x) => x * q], fA: [back, mA] },
      0,
      ok ? 1.05 : -1,
    );
    app.fill($('fRows'), ok ? CHECK.map((x) => [fixed(x * x * dp, places(dp)), fixed(x * q, places(q)), fixed(mA(x), 2)]) : [], 0);
  }

  /* SITRANS P, 4.4.3: Δp = g · (h · ρ − hV · ρ'), a dry line has no second part. In mbar, heights from the transmitter */
  function level() {
    const wet = now.leg === 'wet';
    for (const id of ['lRho2', 'lH']) $(id).closest('label').hidden = !wet;
    $('lRho').closest('label').classList.toggle('wide', !wet);
    const [lo, hi, rho] = ['lLo', 'lHi', 'lRho'].map(get),
      dense = positive(wet ? ['lRho', 'lRho2', 'lH'] : ['lRho']),
      ok = dense && hi > lo;
    bad('lLo', isNaN(lo));
    bad('lHi', !(hi > lo));
    const mbar = (h) => 0.0980665 * (h * rho - (wet ? get('lH') * get('lRho2') : 0)),
      zero = mbar(0),
      mA = (h) => 4 + (16 * (h - lo)) / (hi - lo);
    follow(
      'level',
      {
        lX: [(h) => h, (h) => h],
        lP: [(p) => ((p - zero) * (hi - lo)) / (mbar(hi) - mbar(lo)), mbar],
        lA: [(i) => lo + ((i - 4) / 16) * (hi - lo), mA],
      },
      ok ? lo - 0.0125 * (hi - lo) : 1,
      ok ? hi + 0.03125 * (hi - lo) : 0,
    ); /* 3.8 to 20.5 mA */
    const d = places(Math.max(Math.abs(mbar(lo)), Math.abs(mbar(hi))));
    app.fill(
      $('lRows'),
      ok ? CHECK.map((x) => [lo + x * (hi - lo), x]).map(([h, x]) => [fixed(h, 2), fixed(mbar(h), d), fixed(4 + 16 * x, 0)]) : [],
      0,
    );
  }

  const cold = (boil) => ['bad', 'Вода', `При этом давлении пар не холоднее ${fixed(boil, 1)} °C.`];
  function steam() {
    const add = now.gauge === '1' ? ATM : 0,
      hot = now.steam === 'hot',
      p = follow(
        'steam',
        {
          wP: [(x) => x + add, (x) => +(x - add).toFixed(4)],
          wT: [(t) => (t >= 0 && t <= 350 ? pressure(t) : NaN), (x) => +boils(x).toFixed(2)],
        },
        0.0061,
        MOST,
      ),
      boil = boils(p),
      t = hot ? get('wX') : boil,
      ok = t >= boil && t <= 800;
    bad('wX', p && !ok);
    $('wS').textContent = ok ? four(vapour(p, t)) : '—';
    $('wW').textContent = ok ? four(water(p, boil)) : '—';
    $('wOver').textContent = ok ? fixed(t - boil, 1) : '—';
    pill('w', t < boil ? cold(boil) : undefined);
  }

  /* A condensate pot holds the plus line full up to the height H above the lower tap: Δp = g · (H · ρline − h · ρwater − (H − h) · ρsteam).
     Heights in mm, pressures in bar gauge. A transmitter without correction reads by the densities of the working pressure */
  function drum() {
    const [H, zero, line, work, p] = ['dBase', 'dZ', 'dT', 'dW', 'dP'].map(get),
      right = {
        dBase: H > 0,
        dZ: zero >= 0 && zero <= H,
        dT: line >= 0 && line < 100,
        dW: work > 0 && work + ATM <= MOST,
        dP: p >= 0 && p + ATM <= MOST,
      },
      ok = Object.values(right).every(Boolean);
    for (const id in right) bad(id, !right[id]);
    const rho = (bar) => [water(bar + ATM, line), water(bar + ATM, boils(bar + ATM)), vapour(bar + ATM, boils(bar + ATM))],
      G = 9.80665e-5 /* mbar of 1 mm at 1 kg/m³ */,
      mbar = (bar, h, [l, w, s] = rho(bar)) => G * (H * (l - s) - h * (w - s)),
      height = (bar, d, [l, w, s] = rho(bar)) => (H * (l - s) - d / G) / (w - s),
      shown = (bar, h) => height(work, mbar(bar, h));
    const h = follow(
      'drum',
      {
        dX: [(x) => x + zero, (h) => +(h - zero).toFixed(1)],
        dM: [(d) => height(p, d), (h) => +mbar(p, h).toFixed(2)],
        dE: [(x) => height(p, mbar(work, x + zero)), (h) => +(shown(p, h) - zero).toFixed(1)],
      },
      ok ? -0.5 : 1,
      ok ? H + 0.5 : 0,
    ); /* half a millimetre for rounded readings */
    const here = ok && rho(p),
      off = Math.round(shown(p, h) - h);
    $('dRho').textContent = ok ? `вода ${fixed(here[1], 0)}, пар ${fixed(here[2], 1)}, линия ${fixed(here[0], 0)}` : '—';
    pill(
      'd',
      isNaN(h)
        ? undefined
        : off
          ? ['warn', off > 0 ? 'Завышает' : 'Занижает', `на ${Math.abs(off)} мм без поправки.`]
          : ['good', 'Совпадает', ''],
    );
    app.fill(
      $('dRows'),
      isNaN(h)
        ? []
        : CHECK.map((k) => [k * work, shown(k * work, h)]).map(([bar, x]) => [
            fixed(bar, 1),
            fixed(x - zero, 0),
            (Math.round(x - h) > 0 ? '+' : '') + fixed(x - h, 0),
          ]),
      3,
    );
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
    app.fill($('sRows'), coldOk ? s.at.map((t) => [fixed(t, 0), fixed(s.f(t), s.d)]) : [], 2);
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

  /* The plate of an asynchronous motor. The slip in hertz is the same at every frequency while the torque is the rated one: SINAMICS r0330 */
  function motor() {
    const [kw, u, cos, eta, f, n] = ['mP', 'mU', 'mCos', 'mEta', 'mF', 'mN'].map(get),
      power = positive(['mP', 'mU', 'mCos', 'mEta']) && cos <= 1 && eta <= 100,
      pairs = Math.floor((60 * f) / n + 1e-9),
      speed = positive(['mF', 'mN']) && pairs > 0;
    bad('mCos', !(cos > 0 && cos <= 1));
    bad('mEta', !(eta > 0 && eta <= 100));
    bad('mN', !(n > 0 && !(pairs < 1)));
    const amps = (kw * 1e5) / (Math.sqrt(3) * u * cos * eta),
      torque = (9550 * kw) / n,
      slip = f - (n * pairs) / 60,
      rpm = (hz) => (60 * hz) / pairs;
    $('mI').textContent = power ? fixed(amps, places(10 * amps)) : '';
    $('mM').textContent = kw > 0 && speed ? fixed(torque, places(10 * torque)) : '';
    $('mS').textContent = speed ? fixed((100 * slip) / f, 1) : '';
    $('mPoles').textContent = speed ? `${2 * pairs}, синхронная ${fixed(rpm(f), 0)} об/мин` : '—';
    $('mSlip').textContent = speed ? `${fixed(slip, 2)} Гц, в SINAMICS это r0330` : '—';
    follow(
      'motor',
      { rF: [(hz) => hz, (hz) => hz], rS: [(x) => (x * pairs) / 60, rpm], rN: [(x) => (x * pairs) / 60 + slip, (hz) => rpm(hz - slip)] },
      speed ? slip : 1,
      speed ? f : 0,
    );
    app.fill(
      $('mRows'),
      speed ? [0.2, 0.4, 0.6, 0.8, 1].map((k) => [fixed(k * f, +(f % 5 > 0)), fixed(rpm(k * f), 0), fixed(rpm(k * f - slip), 0)]) : [],
      0,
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
    const taken = (x) => !small && (x === net || x === last),
      odd = (x) => x < 2 ** 24 || x >>> 24 === 127 || x >>> 24 > 223; /* 0, loopback, multicast and above */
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
        : odd(a) || (second && odd(b))
          ? ['bad', 'Служебный', 'Адреса 0.x, 127.x и от 224.x устройству не дают.']
          : !second || isNaN(b)
            ? undefined
            : a === b
              ? ['bad', 'Совпадают', 'У двух устройств один адрес.']
              : same
                ? ['good', 'Одна подсеть', 'Связь без маршрутизатора.']
                : ['warn', 'Разные подсети', 'Нужен маршрутизатор или другая маска.'],
    );
  }

  /* MODBUS over serial line V1.02, 6.2.2: the low byte of the CRC goes first */
  function crc() {
    const bytes = app.bytesOf($('xB').value),
      check = now.crc === 'check',
      body = check ? bytes?.slice(0, -2) : bytes,
      ok = body?.length > 0 && bytes.length + (check ? 0 : 2) <= 256;
    let c = 0xffff;
    if (ok)
      for (const b of body) {
        c ^= b;
        for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1;
      }
    const [lo, hi] = [c & 255, c >> 8];
    $('xSent').textContent = ok ? app.hex(lo) + ' ' + app.hex(hi) : '';
    $('xWord').textContent = ok ? '16#' + app.hex(hi) + app.hex(lo) : '';
    bad('xB', !bytes || (bytes.length > 0 && !ok));
    pill(
      'x',
      !bytes
        ? ['bad', 'Не HEX', 'Нужны цифры 0–9 и буквы A–F.']
        : !bytes.length || (ok && !check)
          ? undefined
          : !ok
            ? ['bad', bytes.length > 9 ? 'Много байтов' : 'Мало байтов', `Введено ${bytes.length}.`]
            : bytes.at(-2) === lo && bytes.at(-1) === hi
              ? ['good', 'CRC верна', '']
              : ['bad', 'CRC не та', `В телеграмме ${bytes.slice(-2).map(app.hex).join(' ')}.`],
    );
  }

  /* Parts of the error in % of the scale. Siemens gives the error of a module in % of the end of the range: 20 mA, and the scale is 16 mA of it.
     The insulation lets 24 V / R past the sensor. IEC 60751: the classes of Pt100 */
  function error() {
    const [lo, hi, s, m, r, t, k, l] = ['eLo', 'eHi', 'eS', 'eM', 'eR', 'eT', 'eK', 'eL'].map(get),
      ma = now.loop === 'ma',
      two = now.wires === '2',
      a = now.class === 'a',
      right = {
        eLo: !isNaN(lo),
        eHi: hi > lo,
        ...(ma
          ? { eS: s >= 0, eM: m >= 0, eR: r > 0 }
          : { eT: a ? t >= -100 && t <= 450 : t >= -196 && t <= 600, eK: k >= 0, eL: !two || l >= 0 }),
      };
    for (const id in right) bad(id, !right[id]);
    const part = 100 / (hi - lo),
      parts = ma
        ? [s, (100 * 0.024) / r / 16, (m * 20) / 16]
        : [
            a ? 0.15 + 0.002 * Math.abs(t) : 0.3 + 0.005 * Math.abs(t),
            two ? (2 * OHM[now.area] * l) / 1000 / (platinum(t + 0.5) - platinum(t - 0.5)) : 0,
            k,
          ].map((x) => x * part),
      all = [...parts, parts[0] + parts[1] + parts[2], Math.hypot(...parts)];
    $('eUnit').textContent = ma ? '±ед.' : '±°C';
    app.fill(
      $('eRows'),
      Object.values(right).every(Boolean)
        ? ['Датчик', 'Кабель', 'Модуль', 'Сумма', 'Вероятная'].map((name, i) => [
            name,
            fixed(all[i], 3),
            fixed(all[i] / part, places((hi - lo) / 10)),
          ])
        : [],
      -1,
    );
  }

  /* "Control Valve Handbook", chapters 5 and 13. A gas: molar mass, ratio of specific heats */
  const GASES = { air: [28.97, 1.4], ng: [17.38, 1.32], n2: [28.02, 1.4], o2: [32, 1.4], co2: [44.01, 1.29], h2: [2.016, 1.4] };
  /* IEC 60534-2-1 for a valve without reducers: kg/h = √1000 · Kv · Y · √(Δp · ρ), bar and kg/m³, Y = 1 for a liquid */
  function valve() {
    const isGas = now.medium === 'gas',
      isSteam = now.medium === 'steam',
      toKv = now.find === 'kv',
      from = toKv ? { liquid: 'vQ', gas: 'vN', steam: 'vF' }[now.medium] : 'vK';
    let ok = positive([from, ...(isGas ? ['vG', 'vX'] : isSteam ? ['vX'] : ['vD', 'vR'])]),
      rho = get('vR'),
      dp = get('vD'),
      y = 1,
      choked = false,
      wet; /* what is said when the steam is colder than it can be */
    if (isGas || isSteam) {
      const [p1, p2] = [get('v1') + ATM, get('v2') + ATM],
        most = ((isGas ? GASES[now.kind][1] : 1.33) / 1.4) * get('vX'),
        x = Math.min(1 - p2 / p1, most);
      let good = p1 > 0;
      if (isGas) {
        const t = get('vT') + 273.15;
        bad('vT', !(t > 0));
        ok &&= t > 0;
        rho = get('vG') * (p1 / ATM) * (273.15 / t);
      } else {
        good = p1 > 0.0061 && p1 <= MOST;
        const boil = boils(p1),
          t = now.steam === 'hot' ? get('vS') : boil,
          dry = !good || (t >= boil && t <= 800);
        bad('vS', !dry);
        ok &&= dry;
        if (good && t < boil) wet = cold(boil);
        rho = vapour(p1, t);
        $('vBoil').textContent = good ? `${fixed(boil, 1)} °C при давлении до клапана` : '—';
        $('vRho').textContent = good && dry ? `${four(rho)} кг/м³ до клапана` : '—';
      }
      bad('v1', !good);
      bad('v2', !(p2 >= 0 && p2 < p1));
      ok &&= good && p2 >= 0 && p2 < p1;
      choked = 1 - p2 / p1 >= most;
      y = 1 - x / (3 * most);
      dp = x * p1;
    }
    /* What passes at Kv = 1, in kg/h; a m³ of the flow is a normal one for a gas */
    const mass = Math.sqrt(1000 * dp * rho) * y,
      per = isSteam ? 1000 : get(isGas ? 'vG' : 'vR'),
      kv = toKv ? (get(from) * per) / mass : get(from),
      say = (id, x) => ($(id).textContent = ok ? four(x) : '—');
    say('vKv', kv);
    say('vCv', kv / 0.865);
    say('vKg', kv * mass);
    for (const id of ['vM3', 'vNm3', 'vTh']) say(id, (kv * mass) / per);
    pill(
      'v',
      wet ||
        (ok && y < 1
          ? choked
            ? ['warn', 'Критический', 'Расход больше не растёт, даже если давление после клапана опустить.']
            : ['good', 'Докритический', '']
          : undefined),
    );
  }

  const CALC = { units, gas, steam, flow, level, drum, temp, dc: () => (wire(), psu()), motor, ip: subnet, crc, kv: valve, error };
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
    if (k === 'kind') put('vG', GASES[now.kind][0] / 22.414, 4);
    render();
  });
  for (const [id, x] of Object.entries(START)) $(id).value = local(x);
  for (const id of ['iA', 'iM', 'iB', 'xB']) $(id).value = START[id];
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('tools', now, d);
    for (const k in by) if ($(d.by[k])) by[k] = d.by[k];
    for (const id in d.v) if ($(id)) $(id).value = String(d.v[id]);
    if (d.loads.length) loads.splice(0, loads.length, ...d.loads.slice(0, 12).map((r) => [0, 1, 2].map((c) => String(r[c] ?? ''))));
  } catch (e) {}
  app.minus(
    ...document.querySelectorAll('#tools [data-link=p] input'),
    ...['uC', 'uF', 'gP', 'gT', 'lLo', 'lHi', 'lX', 'lP', 'sT', 'sR', 'sCold', 'v1', 'v2', 'vT', 'wP', 'dX', 'dE', 'eLo', 'eHi', 'eT'].map(
      $,
    ),
  );
  rows();
  for (const f of Object.values(CALC)) f();
  render();
}
