/* Calculations. Measuring: units, flow and level by pressure, orifice plate, boiler drum, temperature sensors, error of a loop. Plant: gas under
  normal conditions, steam, Kv of a valve, tank, pipe, pump, heat. Electrics: cable and supply 24 V, 4–20 mA loop, motor, IP subnets, CRC.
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
    part: 'meter',
    tool: 'units',
    q: 'p',
    gauge: '1',
    norm: '0',
    root: 'plc',
    leg: 'dry',
    sensor: 'pt100',
    tc: 'K',
    area: '1.5',
    crc: 'make',
    medium: 'liquid',
    find: 'kv',
    kind: 'air',
    steam: 'sat',
    loop: 'ma',
    class: 'a',
    wires: '2',
    fluid: 'liquid',
    taps: 'corner',
    lay: 'up',
    ends: 'plate',
    pipe: 'speed',
    heat: 'flow',
    hart: 'no',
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
    orifice: 'oP',
    tank: 'zH',
    pipe: 'qD',
    pump: 'pH',
    heat: 'hQ',
    batch: 'hT',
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
    gZ: '1',
    lNow: '950',
    bK: '20',
    oD: '100',
    oB: '50',
    oR: '1000',
    oG: '1.293',
    oV: '1',
    o1: '4',
    oT: '20',
    oP: '250',
    zD: '2',
    zL: '4',
    zH: '1',
    zA: '0.5',
    zB: '3.5',
    zI: '10',
    zO: '0',
    qQ: '50',
    qD: '100',
    qL: '100',
    qK: '0.05',
    qR: '1000',
    qV: '1',
    qZ: '0',
    pQ: '50',
    pR: '1000',
    pH: '30',
    pE: '70',
    pM: '90',
    hA: '20',
    hB: '70',
    hR: '1000',
    hC: '4.19',
    hQ: '10',
    hV: '1',
    hE: '95',
    hT: '2',
    jU: '24',
    jT: '10.5',
    jI: '250',
    jB: '0',
    jL: '300',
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
      z = get('gZ'),
      k = ((p / ATM) * ((+now.norm + 273.15) / t)) / z,
      ok = p > 0 && t > 0 && z > 0;
    bad('gZ', !(z > 0));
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
  const say = (id, x) => ($(id).textContent = isFinite(x) ? (x ? four(x) : '0') : '—');
  /* Where a rising f gives y */
  function solve(f, y, lo, hi) {
    for (let i = 0; i < 60; i++) f((lo + hi) / 2) < y ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
    return lo;
  }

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
    const h = follow(
      'level',
      {
        lX: [(h) => h, (h) => h],
        lP: [(p) => ((p - zero) * (hi - lo)) / (mbar(hi) - mbar(lo)), mbar],
        lA: [(i) => lo + ((i - 4) / 16) * (hi - lo), mA],
      },
      ok ? lo - 0.0125 * (hi - lo) : 1,
      ok ? hi + 0.03125 * (hi - lo) : 0,
    ); /* 3.8 to 20.5 mA */
    /* The transmitter reads by the density it was set for, whatever stands in the leg */
    const off = h * (get('lNow') / rho - 1);
    bad('lNow', !(get('lNow') > 0));
    const shown = get('lNow') > 0 && !isNaN(h);
    $('lShow').textContent = shown ? fixed(h + off, 2) : '—';
    $('lErr').textContent = shown ? fixed(off, 2) : '—';
    $('lPart').textContent = shown ? fixed((100 * off) / (hi - lo), 1) : '—';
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
      $('sT').value = ok ? local(String(+solve(s.f, x, s.lo, s.hi).toFixed(1))) : '';
    }
    for (const id of ['sT', 'sR']) bad(id, id === by.temp && !ok);
    $('sSay').textContent = coldOk ? `От ${fixed(s.lo, 0)} до ${fixed(s.hi, 0)} °C` : 'Холодный спай: от 0 до 100 °C';
    app.fill($('sRows'), coldOk ? s.at.map((t) => [fixed(t, 0), fixed(s.f(t), s.d)]) : [], 2);
  }

  /* Ω/km at 20 °C, copper, class 5: IEC 60228 */
  const OHM = { 0.5: 39, 0.75: 26, 1: 19.5, 1.5: 13.3, 2.5: 7.98, 4: 4.95, 6: 3.3, 10: 1.91 },
    AREAS = Object.keys(OHM).sort((a, b) => a - b);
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
    const longest = (ohm) => (ok && i > 0 && u > 20.4 ? Math.floor(((u - 20.4) * 500) / (ohm * i)) : 0),
      max = longest(OHM[now.area]);
    app.fill(
      $('cRows'),
      ok
        ? AREAS.map((a) => [
            local(a),
            fixed(Math.max(0, u - (2 * OHM[a] * l * i) / 1000), 1),
            longest(OHM[a]) ? fixed(longest(OHM[a]), 0) : '—',
          ])
        : [],
      -1,
    );
    $('cMax').textContent = max ? `кабель не длиннее ${fixed(max, 0)} м` : '—';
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
    const rated = get('bA'),
      need = sum * (1 + get('bK') / 100);
    bad('bK', !(get('bK') >= 0));
    $('bNeed').textContent = ok && need >= 0 ? `от ${fixed(need, 2)} А с этим запасом` : '—';
    $('bSum').textContent = ok ? fixed(sum, 2) : '';
    $('bPart').textContent = ok ? fixed((100 * sum) / rated, 0) : '';
    $('bRest').textContent = ok ? fixed(rated - sum, 2) : '';
    pill(
      'b',
      !ok
        ? undefined
        : sum > rated
          ? ['bad', 'Перегрузка', 'Нужен блок мощнее.']
          : need > rated
            ? ['warn', 'Мало запаса', 'Нагрузка не больше номинала, но запаса нет.']
            : ['good', 'Хватает', 'Нагрузка не больше номинала.'],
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

  /* "Control Valve Handbook", chapters 5 and 13. A gas: molar mass, ratio of specific heats; the viscosity at 20 °C, mPa·s */
  const GASES = {
    air: [28.97, 1.4, 0.0182],
    ng: [17.38, 1.32, 0.011],
    n2: [28.02, 1.4, 0.0176],
    o2: [32, 1.4, 0.0203],
    co2: [44.01, 1.29, 0.0147],
    h2: [2.016, 1.4, 0.0088],
  };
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
      tell = (id, x) => say(id, ok ? x : NaN);
    tell('vKv', kv);
    tell('vCv', kv / 0.865);
    tell('vKg', kv * mass);
    for (const id of ['vM3', 'vNm3', 'vTh']) tell(id, (kv * mass) / per);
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

  /* A two-wire transmitter gives up to 23 mA when it fails: SITRANS P DS III, technical data. Its terminals must still have the least voltage */
  function loop() {
    const [u, least, input, barrier, l] = ['jU', 'jT', 'jI', 'jB', 'jL'].map(get),
      right = { jU: u > 0, jT: least > 0, jI: input >= 0, jB: barrier >= 0, jL: l >= 0 },
      ok = Object.values(right).every(Boolean),
      sum = input + barrier + (2 * OHM[now.area] * l) / 1000 + (now.hart === 'yes' ? 250 : 0),
      end = u - 0.023 * sum;
    for (const id in right) bad(id, !right[id]);
    $('jSum').textContent = ok ? fixed(sum, 0) : '—';
    $('jEnd').textContent = ok ? fixed(Math.max(0, end), 1) : '—';
    $('jRest').textContent = ok ? fixed((u - least) / 0.023 - sum, 0) : '—';
    pill(
      'j',
      !ok
        ? undefined
        : end < least
          ? ['bad', 'Мало', 'При 23 мА датчику не хватит напряжения.']
          : sum < 230
            ? ['good', 'Хватает', 'Для HART нагрузка мала, нужен резистор.']
            : sum > 1100
              ? ['warn', 'Много для HART', 'Напряжения хватает, но нагрузка больше 1100 Ом.']
              : ['good', 'Хватает', 'Нагрузка годится и для HART.'],
    );
  }

  /* ISO 5167-2: the coefficient of discharge by Reader-Harris/Gallagher and the expansibility of a gas. D and d in mm, pressures in bar */
  function orifice() {
    const [D, d, mu] = ['oD', 'oB', 'oV'].map(get),
      liquid = now.fluid === 'liquid',
      steam = now.fluid === 'steam',
      beta = d / D;
    let ok = positive(['oD', 'oB', 'oV', ...(liquid ? ['oR'] : steam ? [] : ['oG'])]) && beta < 1,
      rho = get('oR'),
      p1 = Infinity,
      wet;
    bad('oB', !(d > 0 && beta < 1));
    if (!liquid) {
      const t = get('oT');
      p1 = get('o1') + ATM;
      let warm = t > -273.15;
      if (steam) {
        const good = p1 > 0.0061 && p1 <= MOST,
          boil = boils(p1);
        warm = !good || (t >= boil && t <= 800);
        if (good && t < boil) wet = cold(boil);
        bad('o1', !good);
        ok &&= good;
        rho = vapour(p1, t);
      } else {
        bad('o1', !(p1 > 0));
        ok &&= p1 > 0;
        rho = get('oG') * (p1 / ATM) * (273.15 / (t + 273.15));
      }
      bad('oT', !warm);
      ok &&= warm;
    }
    const kappa = steam ? 1.33 : GASES[now.kind][1],
      [L1, L2] = { corner: [0, 0], flange: [25.4 / D, 25.4 / D], d: [1, 0.47] }[now.taps],
      M = (2 * L2) / (1 - beta),
      reynolds = (kg) => (4 * kg) / (3600 * Math.PI * (mu / 1000) * (D / 1000)),
      steady =
        0.5961 +
        0.0261 * beta ** 2 -
        0.216 * beta ** 8 -
        0.031 * (M - 0.8 * M ** 1.1) * beta ** 1.3 +
        (D < 71.12 ? 0.011 * (0.75 - beta) * (2.8 - D / 25.4) : 0);
    const discharge = (re) => {
      const A = ((19000 * beta) / re) ** 0.8;
      return (
        steady +
        0.000521 * ((1e6 * beta) / re) ** 0.7 +
        (0.0188 + 0.0063 * A) * beta ** 3.5 * (1e6 / re) ** 0.3 +
        ((0.043 + 0.08 * Math.exp(-10 * L1) - 0.123 * Math.exp(-7 * L1)) * (1 - 0.11 * A) * beta ** 4) / (1 - beta ** 4)
      );
    };
    /* kg/h by mbar; the coefficient depends on the flow itself */
    const mass = (mbar) => {
      if (!mbar) return 0;
      const y = liquid ? 1 : 1 - (0.351 + 0.256 * beta ** 4 + 0.93 * beta ** 8) * (1 - (1 - mbar / 1000 / p1) ** (1 / kappa)),
        ideal = ((3600 * y) / Math.sqrt(1 - beta ** 4)) * (Math.PI / 4) * (d / 1000) ** 2 * Math.sqrt(200 * mbar * rho);
      let kg = 0.6 * ideal;
      for (let i = 0; i < 30; i++) kg = discharge(reynolds(kg)) * ideal;
      return kg;
    };
    const most = liquid ? 1e5 : 250 * p1 /* the pressure after is at least 3/4 of that before */,
      back = (kg) => (kg >= 0 && kg <= mass(most) ? solve(mass, kg, 0, most) : NaN),
      per = steam ? 1000 : get(liquid ? 'oR' : 'oG');
    $('oUnit').textContent = steam ? 'т/ч' : liquid ? 'м³/ч' : 'Нм³/ч';
    const x = follow(
        'orifice',
        { oP: [(p) => p, (p) => p], oM: [back, mass], oQ: [(q) => back(q * per), (p) => mass(p) / per] },
        ok ? 0 : 1,
        ok ? most : 0,
      ),
      re = x > 0 ? reynolds(mass(x)) : NaN,
      least = now.taps === 'flange' ? Math.max(5000, 170 * beta ** 2 * D) : beta <= 0.56 ? 5000 : 16000 * beta ** 2;
    $('oBeta').textContent = ok ? fixed(beta, 3) : '—';
    $('oC').textContent = re ? fixed(discharge(re), 4) : '—';
    $('oRe').textContent = re ? fixed(+re.toPrecision(3), 0) : '—';
    pill(
      'o',
      wet ||
        (!ok
          ? undefined
          : D < 50 || D > 1000
            ? ['warn', 'Вне ISO 5167', 'Труба от 50 до 1000 мм.']
            : d < 12.5
              ? ['warn', 'Вне ISO 5167', 'Отверстие от 12,5 мм.']
              : beta < 0.1 || beta > 0.75
                ? ['warn', 'Вне ISO 5167', 'β от 0,1 до 0,75.']
                : !liquid && isNaN(x)
                  ? ['bad', 'Перепад велик', 'Не больше четверти абсолютного давления.']
                  : re < least
                    ? ['warn', 'Вне ISO 5167', `Мало Re, нужно от ${fixed(least, 0)}.`]
                    : re
                      ? ['good', 'В пределах ISO 5167', '']
                      : undefined),
    );
  }

  /* A cylinder with two heads, each one half of an ellipsoid of the depth a; metres */
  function tank() {
    const [D, L] = ['zD', 'zL'].map(get),
      up = now.lay === 'up',
      R = D / 2,
      a = { plate: 0, oval: D / 4, ball: R }[now.ends],
      ok = D > 0 && L >= 0 && L + a > 0,
      top = up ? L + 2 * a : D,
      full = Math.PI * R * R * (L + (4 / 3) * a);
    bad('zD', !(D > 0));
    bad('zL', !(L >= 0 && L + a > 0));
    const head = (h) => (a ? Math.PI * R * R * (h / a) ** 2 * (a - h / 3) : 0),
      volume = (h) =>
        !up
          ? L * (R * R * Math.acos(Math.max(-1, 1 - h / R)) - (R - h) * Math.sqrt(Math.max(0, h * (D - h)))) +
            Math.PI * a * h * h * (1 - h / (3 * R))
          : h <= a
            ? head(h)
            : h <= a + L
              ? head(a) + Math.PI * R * R * (h - a)
              : full - head(top - h),
      height = (v) => (v >= 0 && v <= full * 1.0001 ? solve(volume, v, 0, top) : NaN);
    follow(
      'tank',
      { zH: [(h) => h, (h) => h], zV: [height, volume], zS: [(s) => height((s / 100) * full), (h) => (100 * volume(h)) / full] },
      ok ? 0 : 1,
      ok ? top * 1.0001 : 0,
    );
    say('zAll', ok ? full : NaN);
    say('zTop', ok ? top : NaN);
    app.fill(
      $('zRows'),
      ok ? [...Array(11).keys()].map((i) => [fixed(10 * i, 0), fixed((top * i) / 10, 2), fixed(volume((top * i) / 10), places(full))]) : [],
      0,
    );

    const [from, to, into, out] = ['zA', 'zB', 'zI', 'zO'].map(get),
      right = { zA: from >= 0 && from <= top, zB: to >= 0 && to <= top, zI: into >= 0, zO: out >= 0 },
      fine = ok && Object.values(right).every(Boolean);
    for (const id in right) bad(id, ok && !right[id]);
    const part = fine ? volume(to) - volume(from) : NaN,
      net = into - out,
      time = part / net,
      min = Math.round(60 * time);
    say('zPart', Math.abs(part));
    $('zNet').textContent = fine ? fixed(net, 1) : '—';
    $('zTime').textContent = time >= 0 && isFinite(time) ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}` : '—';
    pill(
      'z',
      !fine || !part
        ? undefined
        : !net
          ? ['bad', 'Стоит', 'Приток равен оттоку.']
          : time < 0
            ? ['bad', net > 0 ? 'Растёт' : 'Падает', 'До этого уровня не дойдёт.']
            : ['good', net > 0 ? 'Растёт' : 'Падает', ''],
    );
  }

  const DN = [15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
  /* Darcy–Weisbach, the friction by Colebrook–White; between Re 2300 and 4000 nobody knows it */
  function pipe() {
    const speed = (mm) => get('qQ') / 3600 / ((Math.PI / 4) * (mm / 1000) ** 2),
      from = by.pipe,
      typed = positive(['qQ', from]);
    bad(from === 'qD' ? 'qS' : 'qD', false);
    if (from === 'qD') put('qS', typed ? speed(get('qD')) : NaN, 4);
    else put('qD', typed ? 1000 * Math.sqrt(get('qQ') / 3600 / ((Math.PI / 4) * get('qS'))) : NaN, 4);
    const D = from === 'qD' ? get('qD') : 1000 * Math.sqrt(get('qQ') / 3600 / ((Math.PI / 4) * get('qS'))),
      at = Math.max(0, Math.min(DN.length - 5, DN.findIndex((x) => x >= D * 0.999) - 2)),
      five = D > 1000 ? DN.slice(-5) : DN.slice(at, at + 5);
    app.fill($('qRows'), typed ? five.map((x) => [fixed(x, 0), fixed(speed(x), 2)]) : [], -1);

    const [l, k, rho, mu, z] = ['qL', 'qK', 'qR', 'qV', 'qZ'].map(get),
      right = { qL: l >= 0, qK: k >= 0 && k < D / 2, qR: rho > 0, qV: mu > 0, qZ: z >= 0 },
      ok = typed && Object.values(right).every(Boolean),
      v = speed(D),
      re = (rho * v * D) / mu;
    for (const id in right) bad(id, typed && !right[id]);
    let root = 7; /* 1/√λ */
    for (let i = 0; i < 40; i++) root = -2 * Math.log10(k / D / 3.7 + (2.51 * root) / re);
    const f = re < 2300 ? 64 / re : 1 / root ** 2,
      dp = ok ? ((f * l * 1000) / D + z) * ((rho * v * v) / 2) : NaN;
    say('qBar', dp / 1e5);
    say('qM', dp / rho / 9.80665);
    $('qRe').textContent = ok ? fixed(+re.toPrecision(3), 0) : '—';
    $('qF').textContent = ok ? fixed(f, 4) : '—';
    pill(
      'q',
      !ok
        ? undefined
        : re < 2300
          ? ['good', 'Ламинарный', '']
          : re < 4000
            ? ['warn', 'Переходный', 'При Re от 2300 до 4000 расчёт ненадёжен.']
            : ['good', 'Турбулентный', ''],
    );
  }

  /* Rated outputs of motors up to the frame 355, kW: IEC 60072-1 */
  const RATED = [
    0.09, 0.12, 0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200,
    250, 315, 355,
  ];
  function pump() {
    const percent = ['pE', 'pM'].map((id) => (bad(id, !(get(id) > 0 && get(id) <= 100)), get(id) > 0 && get(id) <= 100)).every(Boolean),
      flow = positive(['pQ', 'pR']),
      bar = (get('pR') * 9.80665) / 1e5,
      h = follow('pump', { pH: [(m) => m, (m) => m], pB: [(b) => b / bar, (m) => m * bar] }, 0, flow ? Infinity : -1),
      useful = (get('pQ') * h * bar) / 36,
      shaft = percent ? useful / (get('pE') / 100) : NaN,
      next = RATED.find((x) => x >= shaft);
    say('pHyd', useful);
    say('pShaft', shaft);
    say('pNet', shaft / (get('pM') / 100));
    $('pNext').textContent = next ? `ближайший по ряду ${local(String(next))} кВт, без запаса` : shaft > 355 ? 'больше 355 кВт' : '—';
  }

  /* kW = m³/h · kg/m³ · kJ/(kg·°C) · °C / 3600; 1 Gcal/h is 1163 kW */
  function heat() {
    const [a, b] = ['hA', 'hB'].map(get),
      dense = positive(['hR', 'hC']);
    bad('hA', isNaN(a));
    bad('hB', isNaN(b) || a === b);
    const ok = dense && a !== b && !isNaN(a + b),
      k = (get('hR') * get('hC') * Math.abs(b - a)) / 3600; /* kW·h in one m³ */
    follow(
      'heat',
      { hQ: [(q) => q, (q) => q], hW: [(w) => w / k, (q) => q * k], hG: [(g) => (g * 1163) / k, (q) => (q * k) / 1163] },
      0,
      ok ? Infinity : -1,
    );
    const volume = positive(['hV']),
      eta = get('hE') / 100,
      right = eta > 0 && eta <= 1,
      work = ok && volume && right ? (get('hV') * k) / eta : NaN;
    bad('hE', !right);
    say('hWork', work);
    follow('batch', { hT: [(t) => t, (t) => t], hP: [(w) => work / w, (t) => work / t] }, isNaN(work) ? 1 : 1e-9, isNaN(work) ? 0 : 1e9);
  }

  const CALC = {
    units,
    flow,
    orifice,
    level,
    drum,
    temp,
    error,
    gas,
    steam,
    kv: valve,
    tank,
    pipe,
    pump,
    heat,
    wire,
    psu,
    loop,
    motor,
    ip: subnet,
    crc,
  };
  const partOf = (tool) => document.querySelector(`#tools [data-tool="${tool}"]`).closest('[data-for]').dataset.for.split('=')[1],
    last = {}; /* the calculation that was open in each part */
  function render() {
    now.part = partOf(now.tool);
    last[now.part] = now.tool;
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
      ['pipe', ['qD', 'qS']],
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
    if (k === 'part') now.tool = last[now.part] || document.querySelector(`#tools [data-for="part=${now.part}"] [data-tool]`).dataset.tool;
    const [molar, , thick] = GASES[now.kind];
    if (k === 'kind') for (const id of ['vG', 'oG']) put(id, molar / 22.414, 4);
    if (k === 'kind' || k === 'fluid') put('oV', { liquid: 1, gas: thick, steam: 0.016 }[now.fluid]);
    if (k === 'fluid') {
      by.orifice = 'oP';
      if (now.fluid !== 'liquid') put('oT', now.fluid === 'steam' ? 250 : 20);
    }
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
    ...[
      'uC',
      'uF',
      'gP',
      'gT',
      'lLo',
      'lHi',
      'lX',
      'lP',
      'sT',
      'sR',
      'sCold',
      'v1',
      'v2',
      'vT',
      'wP',
      'dX',
      'dE',
      'eLo',
      'eHi',
      'eT',
      'o1',
      'oT',
      'hA',
      'hB',
    ].map($),
  );
  rows();
  for (const f of Object.values(CALC)) f();
  render();
}
