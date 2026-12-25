/* The calculations against tables of the standards and against formulas written anew: node test/tools.js index.html axe.min.js */
const { chromium } = require('playwright'),
  path = require('path'),
  fs = require('fs');
const page = 'file://' + path.resolve(process.argv[2]),
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
let bad = 0;
const ok = (name, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + name, good ? '' : ` [${got}]`);
};
/* IEC 60751:2008, Pt100, and the NIST ITS-90 tables (IEC 60584-1), cold junction at 0 °C */
const TABLE = {
  Pt100: '-200 18.52, -100 60.26, -40 84.27, 0 100, 10 103.90, 50 119.40, 100 138.51, 200 175.86, 400 247.09, 600 313.71, 850 390.48',
  K: '-200 -5.891, -100 -3.554, 0 0, 100 4.096, 500 20.644, 1000 41.276, 1372 54.886',
  J: '-210 -8.095, -100 -4.633, 100 5.269, 760 42.919, 1000 57.953, 1200 69.553',
  N: '-200 -3.990, 100 2.774, 600 20.613, 1000 36.256, 1300 47.513',
  T: '-200 -5.603, -100 -3.379, 100 4.279, 400 20.872',
  E: '-200 -8.825, 100 6.319, 500 37.005, 1000 76.373',
  S: '-50 -0.236, 100 0.646, 1000 9.587, 1700 17.947',
  R: '-50 -0.226, 100 0.647, 1000 10.506, 1700 20.222',
  B: '100 0.033, 600 1.792, 1000 4.834, 1800 13.591',
};
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=tools]');
  const pick = (s) => p.tap(`#tools [data-${s}]:visible`);
  const type = (id, x) => p.fill('#' + id, String(x).replace('.', ','));
  const num = async (id) => +(await p.inputValue('#' + id)).replace(',', '.');
  const text = async (id) => (await p.textContent('#' + id)).replace(',', '.').replace('−', '-');
  const near = (a, b, e = 2e-5) => Math.abs(a - b) <= e * Math.max(1e-9, Math.abs(b));
  const invalid = (id) => p.getAttribute('#' + id, 'aria-invalid');

  /* Units: factors by definition, 1 atm = 101325 Pa = 760 mmHg, lb = 0.45359237 kg, inch = 0.0254 m, g = 9.80665 */
  const PA = {
    uBar: 1e5,
    uKpa: 1e3,
    uMpa: 1e6,
    uAt: 9.80665 / 1e-4,
    uWat: 9.80665,
    uHg: 101325 / 760,
    uPsi: (0.45359237 * 9.80665) / 0.0254 ** 2,
  };
  for (const [from, x] of [
    ['uBar', 1],
    ['uPsi', 150],
    ['uHg', 760],
    ['uWat', -250],
    ['uAt', 6.3],
    ['uKpa', 0.4],
    ['uMpa', 25],
  ]) {
    await type(from, x);
    const wrong = [];
    for (const id in PA) if (!near(await num(id), (x * PA[from]) / PA[id])) wrong.push(id + ' ' + (await num(id)));
    ok(`давление от ${from} = ${x}`, !wrong.length, wrong.join());
  }
  await pick('q=t');
  for (const [id, x, c] of [
    ['uC', 100, 100],
    ['uF', 212, 100],
    ['uK', 0, -273.15],
    ['uF', -40, -40],
    ['uC', 36.6, 36.6],
  ]) {
    await type(id, x);
    ok(
      `температура ${id} = ${x}`,
      near(await num('uC'), c) && near(await num('uK'), c + 273.15, 1e-4) && near(await num('uF'), 32 + 1.8 * c, 1e-4),
      [await num('uC'), await num('uK'), await num('uF')],
    );
  }
  await type('uC', -274);
  ok('ниже абсолютного нуля: ошибка', (await invalid('uC')) === 'true' && (await p.inputValue('#uK')) === '');
  await pick('q=f');
  await type('uM3h', 36);
  await type('uRho', 850);
  const flow = async () => [await num('uM3h'), await num('uLm'), await num('uLs'), await num('uTh'), await num('uKgh')];
  ok('расход: объём и масса', String(await flow()) === '36,600,10,30.6,30600', await flow());
  await type('uTh', 17);
  await type('uRho', 1000);
  ok('плотность меняет объём, если введена масса', String(await flow()) === '17,283.333,4.72222,17,17000', await flow());
  await type('uRho', 0);
  ok('плотность 0: ошибка', (await invalid('uRho')) === 'true' && (await p.inputValue('#uM3h')) === '');
  await type('uRho', 1000);

  /* Gas: p·V/T is constant */
  await pick('tool=gas');
  for (const [g, n, P, t, q] of [
    [1, 0, 5, 20, 100],
    [0, 0, 1.01325, 0, 42],
    [1, 20, 0, 20, 7],
    [0, 20, 8, 150, 1200],
    [1, 0, -0.2, -10, 50],
  ]) {
    await pick(`gauge="${g}"`);
    await pick(`norm="${n}"`);
    await type('gP', P);
    await type('gT', t);
    await type('gQ', q);
    const want = (((P * 1e5 + g * 101325) * q) / (t + 273.15)) * ((n + 273.15) / 101325);
    const got = await num('gN');
    await type('gN', got * 2);
    ok(`газ ${P} бар, ${t} °C, при ${n} °C`, near(got, want) && near(await num('gQ'), 2 * q), [got, want, await num('gQ')]);
  }

  await pick('tool=temp');
  for (const [name, points] of Object.entries(TABLE)) {
    if (name === 'Pt100') await pick('sensor=pt100');
    else {
      await pick('sensor=tc');
      await pick(`tc=${name}`);
    }
    const wrong = [];
    for (const [t, v] of points.split(', ').map((x) => x.split(' ').map(Number))) {
      await type('sT', t);
      const got = await num('sR');
      if (Math.abs(got - v) > 1e-9) wrong.push(`${t}: ${got}, в таблице ${v}`);
      await type('sR', v);
      if (Math.abs((await num('sT')) - t) > (name === 'B' && t < 500 ? 1 : t < -150 ? 0.2 : 0.11))
        wrong.push(`обратно ${v}: ${await num('sT')}`);
    }
    ok(name + ': по таблице и обратно', !wrong.length, wrong.join('; '));
  }
  await pick('sensor=pt1000');
  await type('sT', 100);
  ok('Pt1000', (await num('sR')) === 1385.06 || (await num('sR')) === 1385.05, await num('sR'));
  await pick('sensor=tc');
  await pick('tc=K');
  await type('sCold', 25);
  await type('sT', 500);
  ok('холодный спай 25 °C вычитается', (await num('sR')) === 19.644, await num('sR')); /* 20.644 − 1.000 */
  const points = await p.evaluate(() =>
    [...document.querySelectorAll('#sRows tr')].map((r) => r.innerText.replace(/\s+/g, ' ').replace(',', '.')),
  );
  ok('и в таблице точек', points.includes('100 3.096') && points.length === 8, points.join('; '));
  await type('sT', 1373);
  ok('вне таблицы: ошибка', (await invalid('sT')) === 'true' && (await p.inputValue('#sR')) === '');
  await type('sCold', 0);
  await type('sT', 100);

  /* Voltage: class 5 copper, IEC 60228, Ω/km */
  await pick('tool=dc');
  const OHM = { 0.5: 39.0, 0.75: 26.0, 1: 19.5, 1.5: 13.3, 2.5: 7.98, 4: 4.95, 6: 3.3, 10: 1.91 };
  const wrong = [];
  for (const a in OHM) {
    await pick(`area="${a}"`);
    await type('cU', 24);
    await type('cI', 1.6);
    await type('cL', 40);
    const drop = 1.6 * OHM[a] * 0.04 * 2;
    if ((await text('cDrop')) !== drop.toFixed(1) || (await text('cEnd')) !== (24 - drop).toFixed(1))
      wrong.push(a + ': ' + (await text('cDrop')));
    if (!(await text('cMax')).includes(` ${Math.floor(3.6 / 1.6 / 2 / (OHM[a] / 1000))} `)) wrong.push(a + ': ' + (await text('cMax')));
  }
  ok('кабель: падение и длина по всем сечениям', !wrong.length, wrong.join('; '));
  await pick('area="1.5"');
  for (const [l, word] of [
    [50, 'Хватает'],
    [84, 'На пределе'],
    [200, 'Мало'],
  ]) {
    await type('cI', 2);
    await type('cL', l);
    ok(`кабель ${l} м: ${word}`, (await text('cPill')) === word, (await text('cPill')) + ' ' + (await text('cEnd')));
  }

  await pick('dc=psu');
  const cell = (r, c, x) => p.fill(`#bRows [data-r="${r}"][data-c="${c}"]`, String(x));
  await cell(0, 0, 'ET 200SP');
  await cell(0, 1, 2);
  await cell(0, 2, 750);
  await cell(1, 1, 24);
  await cell(1, 2, 25);
  await type('bA', 2.5);
  ok(
    'блок: сумма, загрузка, запас',
    [await text('bSum'), await text('bPart'), await text('bRest'), await text('bPill')].join() === '2.10,84,0.40,Хватает',
    [await text('bSum'), await text('bPart'), await text('bRest')],
  );
  await p.tap('#bAdd');
  await cell(3, 1, 1);
  await cell(3, 2, '1000');
  ok('перегрузка', (await text('bPill')) === 'Перегрузка' && (await text('bRest')) === '-0.60', await text('bRest'));

  /* Flow by differential pressure: Q² : Qmax² = Δp : Δpmax. The root is in the sensor or in the PLC */
  const table = (id) =>
    p.$$eval(`#${id} tr`, (l) => l.map((r) => [...r.cells].map((c) => c.textContent.replace(',', '.').replace('−', '-')).join(' ')));
  await pick('tool=flow');
  for (const [root, dp, q] of [
    ['plc', 250, 63],
    ['sensor', 250, 63],
    ['sensor', 40, 1200],
  ]) {
    await pick(`root=${root}`);
    await type('fP', dp);
    await type('fQ', q);
    const amps = (x) => 4 + 16 * (root === 'plc' ? x ** 2 : x);
    const out = [];
    for (const x of [0, 0.1, 0.5, 0.8, 1])
      for (const [id, v] of [
        ['fX', x * x * dp],
        ['fY', x * q],
        ['fA', amps(x)],
      ]) {
        await type(id, v);
        const got = [await num('fX'), await num('fY'), await num('fA')];
        if (!near(got[0], x * x * dp, 1e-3) || !near(got[1], x * q, 1e-3) || !near(got[2], amps(x), 1e-4))
          out.push(id + ' ' + x + ': ' + got);
      }
    ok(`расход: корень ${root}, ${dp}, ${q}`, !out.length, out.join('; '));
  }
  await pick('root=plc');
  await type('fP', 100);
  await type('fQ', 50);
  ok(
    'расход: точки',
    (await table('fRows')).join() === '0.00 0.00 4.00,6.25 12.50 5.00,25.00 25.00 8.00,56.25 37.50 13.00,100.00 50.00 20.00',
    await table('fRows'),
  );
  await type('fA', 3);
  ok('расход: 3 мА ошибка', (await invalid('fA')) === 'true' && (await p.inputValue('#fY')) === '');
  await type('fY', 25);

  /* Level, SITRANS P 4.4.3: Δp = g · (h · ρ − hV · ρ') in Pa, 100 Pa in a mbar */
  await pick('tool=level');
  for (const [leg, lo, hi, rho, rho2, hv] of [
    ['dry', 0, 5, 1000],
    ['dry', 0.8, 4.3, 870],
    ['wet', 0.5, 3.5, 760, 995, 4],
    ['wet', -1, 6, 1000, 1000, 6],
  ]) {
    await pick(`leg=${leg}`);
    for (const [id, x] of Object.entries({ lLo: lo, lHi: hi, lRho: rho, ...(leg === 'wet' && { lRho2: rho2, lH: hv }) })) await type(id, x);
    const mbar = (h) => (9.80665 * (h * rho - (leg === 'wet' ? hv * rho2 : 0))) / 100;
    const out = [];
    for (const x of [0, 0.3, 1]) {
      const h = lo + x * (hi - lo),
        want = [h, mbar(h), 4 + 16 * x];
      for (const [i, id] of ['lX', 'lP', 'lA'].entries()) {
        await type(id, want[i]);
        const got = [await num('lX'), await num('lP'), await num('lA')];
        if (got.some((g, k) => Math.abs(g - want[k]) > 1e-4 * Math.max(1, Math.abs(want[k])))) out.push(id + ' ' + got + ' | ' + want);
      }
    }
    const rows = (await table('lRows')).map((t) => t.split(' ').map(Number));
    ok(
      `уровень: ${leg}, ${lo}–${hi} м`,
      !out.length &&
        rows.length === 5 &&
        rows.every(
          ([h, m, i], k) =>
            Math.abs(m - mbar(lo + (k / 4) * (hi - lo))) < 0.06 && i === 4 + 4 * k && Math.abs(h - lo - (k / 4) * (hi - lo)) < 0.006,
        ),
      out.concat(rows).join('; '),
    );
  }
  await type('lHi', -2);
  ok('уровень: верхний ниже нижнего', (await invalid('lHi')) === 'true' && !(await table('lRows')).length);
  await type('lHi', 6);

  /* Motors 1LE1004 of catalogue D 81.1 2018, pages 2/8: kW, rpm, Nm, efficiency, cos φ, A at 400 V */
  await pick('tool=motor');
  await type('mU', 400);
  await type('mF', 50);
  const motors = [];
  for (const [kw, n, nm, eta, cos, amps, poles] of [
    [2.2, 1465, 14, 89.5, 0.79, 4.5, 4],
    [5.5, 1470, 36, 91.9, 0.83, 10.4, 4],
    [7.5, 1470, 49, 92.6, 0.81, 14.4, 4],
    [15, 1480, 97, 93.9, 0.8, 29, 4],
    [30, 1475, 194, 94.9, 0.81, 56, 4],
    [5.5, 2960, 18, 90.9, 0.84, 10.4, 2],
    [18.5, 2955, 60, 93.7, 0.91, 31.5, 2],
    [37, 2955, 120, 94.8, 0.88, 64, 2],
  ]) {
    for (const [id, x] of Object.entries({ mP: kw, mN: n, mEta: eta, mCos: cos })) await type(id, x);
    const sync = 6000 / poles,
      got = [await text('mI'), await text('mM'), await text('mS')].map(Number);
    if (!near(got[0], amps, 0.015) || Math.abs(got[1] - nm) > 0.6 || Math.abs(got[2] - (100 * (sync - n)) / sync) > 0.051)
      motors.push(kw + ': ' + got);
    if (!(await text('mPoles')).startsWith(poles + '. синхронная ' + sync)) motors.push(kw + ': ' + (await text('mPoles')));
  }
  ok('двигатели из каталога: ток, момент, скольжение, полюсы', !motors.length, motors.join('; '));
  for (const [f, n, poles] of [
    [50, 960, 6],
    [50, 720, 8],
    [60, 1750, 4],
    [87, 2570, 4],
    [50, 1500, 4],
  ]) {
    await type('mF', f);
    await type('mN', n);
    const slip = f - (n * poles) / 120,
      out = [];
    for (const [id, hz] of [
      ['rF', f],
      ['rF', f / 2],
      ['rS', f / 2],
      ['rN', f / 2],
    ]) {
      const want = [hz, (120 * hz) / poles, (120 * (hz - slip)) / poles];
      await type(id, want[['rF', 'rS', 'rN'].indexOf(id)]);
      const got = [await num('rF'), await num('rS'), await num('rN')];
      if (got.some((g, i) => !near(g, want[i], 1e-3))) out.push(id + ' ' + got + ' | ' + want);
    }
    const last = (await table('mRows')).at(-1);
    ok(
      `скорость: ${f} Гц, ${n} об/мин`,
      !out.length && last.split(' ').map(Number).join() === [f, (120 * f) / poles, n].join(),
      out.join('; ') + last,
    );
  }
  await type('rF', 60);
  ok('частота выше номинальной: ответа нет', (await invalid('rF')) === 'true' && (await p.inputValue('#rN')) === '');
  await type('mN', 3100);
  ok('скорость выше синхронной: ошибка', (await invalid('mN')) === 'true' && (await text('mS')) === '' && (await text('mPoles')) === '—');
  await type('mN', 1470);
  await type('mCos', 1.2);
  ok('cos φ больше 1: ошибка', (await invalid('mCos')) === 'true' && (await text('mI')) === '' && (await text('mM')) !== '');
  await type('mCos', 0.83);
  await type('rF', 25);

  /* CRC: 123456789 gives 4B37 for this polynomial; the example of the specification sends 1241 as 41 12 */
  const crc = (bytes) => {
    let c = 0xffff;
    for (const b of bytes) for (let i = 0; i < 8; i++) c = ((c ^ (b >> i)) & 1 ? 0xa001 : 0) ^ (c >> 1);
    return c;
  };
  const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');
  /* Kv: the worked examples of the "Control Valve Handbook" 5.10–5.12, in bar, °C and Nm³ */
  await pick('tool=kv');
  const put = async (v) => {
      for (const id in v) await type(id, v[id]);
    },
    kv = () => shown('vKv'),
    PSI = 0.0689476,
    shown = async (id) => +(await text(id)).replace(/\s/g, ''),
    is = (a, b, by = 0.005) => Math.abs(a - b) <= by * Math.abs(b);
  await put({ vQ: 10, vD: 1, vR: 1000 });
  ok('10 м³/ч воды при 1 бар: Kv 10', is(await kv(), 10) && is(await shown('vCv'), 11.56), [await kv(), await shown('vCv')]);
  await put({ vQ: 800 * 0.2271247, vD: 25 * PSI, vR: 500 });
  ok('пропан: Fp · Cv = 113,1', is(await shown('vCv'), 0.9 * 125.7), await shown('vCv'));
  await pick('medium=gas');
  await put({ vN: 160747, v1: 214.7 * PSI - 1.01325, v2: 64.7 * PSI - 1.01325, vT: 15.74, vG: 17.38 / 22.414 });
  for (const [x, cv] of [
    [0.14, 1504],
    [0.219, 1203],
    [0.372, 923],
  ]) {
    await pick('kind=ng');
    await put({ vG: 17.38 / 22.414, vX: x });
    ok(`газ, xT ${x}: Cv ${cv}`, is(await shown('vCv'), cv, 0.01) && (await text('vPill')) === 'Критический', await shown('vCv'));
  }
  const wrongKv = [];
  for (const kind of ['air', 'n2', 'o2', 'co2', 'h2', 'ng'])
    for (const v2 of [0, 2, 3.9]) {
      await pick('kind=' + kind);
      await pick('find=kv');
      await put({ vN: 1000, v1: 4, v2, vT: 20, vX: 0.7 });
      const k = await kv(),
        rho = await num('vG'),
        g = { air: 1.4, n2: 1.4, o2: 1.4, co2: 1.29, h2: 1.4, ng: 1.32 }[kind],
        m = { air: 28.97, n2: 28.02, o2: 32, co2: 44.01, h2: 2.016, ng: 17.38 }[kind],
        /* the same by equation with N9 = 2120, which has a rounded constant */
        most = (g / 1.4) * 0.7,
        p1 = 5.01325,
        x = Math.min((4 - v2) / p1, most),
        cv = (1000 / (2120 * p1 * (1 - x / (3 * most)))) * Math.sqrt((m * 293.15) / x),
        limit = (4 - v2) / p1 >= most;
      if (!is(k / 0.865, cv, 0.01) || !is(rho, m / 22.414, 0.002)) wrongKv.push([kind, v2, k / 0.865, cv, rho]);
      if (((await text('vPill')) === 'Критический') !== limit) wrongKv.push([kind, v2, await text('vPill')]);
      await pick('find=flow');
      await type('vK', k);
      if (!is(await shown('vNm3'), 1000) || !is(await shown('vKg'), 1000 * rho))
        wrongKv.push([kind, v2, await shown('vNm3'), await shown('vKg')]);
    }
  ok('газы туда и обратно', !wrongKv.length, wrongKv.slice(0, 4).join(' | '));
  await put({ v2: 5 });
  ok(
    'после клапана больше, чем до: ошибка',
    (await invalid('v2')) === 'true' && (await text('vNm3')) === '—' && !(await p.isVisible('#vPill')),
  );
  await put({ v2: -1.02 });
  ok('ниже вакуума: ошибка', (await invalid('v2')) === 'true');
  await put({ v2: 2, vT: -274 });
  ok('ниже абсолютного нуля: ошибка', (await invalid('vT')) === 'true' && (await text('vNm3')) === '—');
  await put({ vT: 20 });
  /* Steam: "Control Valve Handbook" 5.9.5, 125000 lb/h from 500 to 250 psig at 260 °C, xT 0.754: Cv 169 with the reducers (Fp 0.945, xTP 0.67 gives 173) */
  await pick('medium=steam');
  await pick('find=kv');
  await pick('steam=hot');
  await put({ vF: 125000 * 0.45359237e-3, v1: 500 * PSI, v2: 250 * PSI, vS: 260, vX: 0.67 });
  ok('пар: Fp · Cv = 163,5', is(await shown('vCv'), 0.945 * 173, 0.006) && (await text('vPill')) === 'Докритический', await shown('vCv'));
  const steamKv = await kv();
  await pick('find=flow');
  await type('vK', steamKv);
  ok('пар: обратно в расход', is(await shown('vTh'), 56.7) && is(await shown('vKg'), 56700), await shown('vTh'));
  await put({ v2: 0 });
  ok('пар: критический', (await text('vPill')) === 'Критический');
  await put({ vS: 240 });
  ok('пар холоднее насыщения: вода', (await text('vPill')) === 'Вода' && (await invalid('vS')) === 'true' && (await text('vTh')) === '—');
  await pick('steam=sat');
  ok(
    'насыщенный: температура не нужна',
    (await text('vPill')) === 'Критический' && !(await p.isVisible('#vS')) && /^243/.test(await text('vBoil')),
  );
  await pick('medium=gas');
  await pick('find=kv');
  await put({ v1: 4, v2: 2 });
  await pick('find=flow');
  await pick('medium=liquid');
  await put({ vK: 10, vD: 4, vR: 1000 });
  ok('Kv 10 при 4 бар: 20 м³/ч воды', is(await shown('vM3'), 20) && is(await shown('vKg'), 20000), [
    await shown('vM3'),
    await shown('vKg'),
  ]);
  await put({ vD: 0 });
  ok('перепад 0: ошибка', (await invalid('vD')) === 'true' && (await text('vM3')) === '—');
  await put({ vD: 1 });

  /* Steam and water: check values of IAPWS-IF97 (tables 5, 15, 35, 36), and saturation at 1, 10 and 100 bar from the tables of Wagner and Kretzschmar */
  const off = await p.evaluate(() => {
    const s = window.pidSteam,
      K = 273.15,
      near = (a, b, e) => Math.abs(a / b - 1) < e;
    return [
      ...[
        [30, 300, 0.100215168e-2],
        [800, 300, 0.971180894e-3],
        [30, 500, 0.1202418e-2],
      ].map(([p, t, v]) => near(1 / s.water(p, t - K), v, 1e-8)),
      ...[
        [0.035, 300, 39.4913866],
        [0.035, 700, 92.3015898],
        [300, 700, 0.542946619e-2],
      ].map(([p, t, v]) => near(1 / s.steam(p, t - K), v, 1e-8)),
      ...[
        [300, 0.0353658941],
        [500, 26.3889776],
        [600, 123.443146],
      ].map(([t, p]) => near(s.pressure(t - K), p, 1e-8)),
      ...[
        [1, 372.755919],
        [10, 453.035632],
        [100, 584.149488],
      ].map(([p, t]) => near(s.boils(p) + K, t, 1e-8)),
    ].flatMap((good, i) => (good ? [] : [i]));
  });
  ok('пар и вода: 12 проверочных значений IAPWS-IF97', !off.length, off);
  await pick('tool=steam');
  await pick('gauge="0"');
  const wrongSteam = [];
  for (const [bar, t, w, v] of [
    [1, 99.61, 958.6, 0.5903],
    [10, 179.89, 887.1, 5.145],
    [100, 311.0, 688.4, 55.46],
  ]) {
    await type('wP', bar);
    const got = [await num('wT'), +(await text('wW')), +(await text('wS'))];
    if (![t, w, v].every((x, i) => near(got[i], x, 3e-4))) wrongSteam.push(bar + ': ' + got);
    await type('wT', got[0]);
    if (!near(await num('wP'), bar, 3e-4)) wrongSteam.push('обратно ' + (await num('wP')));
  }
  ok('насыщенный пар при 1, 10 и 100 бар, туда и обратно', !wrongSteam.length, wrongSteam.join(' | '));
  await pick('gauge="1"');
  await type('wP', 0);
  ok('0 бар избыточного: кипит при 99,97 °C', near(await num('wT'), 99.974, 1e-4), await num('wT'));
  await pick('steam=hot');
  await type('wP', 34.474);
  await type('wX', 260);
  /* "Control Valve Handbook" 5.9.5: 500 psig, 260 °C, 1.042 lb/ft³ */
  ok(
    'перегретый пар из руководства',
    near(+(await text('wS')), 1.042 * 16.01846, 3e-3) && near(await num('wT'), 243.1, 2e-3),
    await text('wS'),
  );
  await type('wX', 200);
  ok('холоднее насыщения: вода', (await invalid('wX')) === 'true' && (await text('wPill')) === 'Вода' && (await text('wS')) === '—');
  await type('wX', 801);
  ok('выше 800 °C: ошибка', (await invalid('wX')) === 'true' && !(await p.isVisible('#wPill')));
  await type('wP', 164);
  ok('выше 165 бар: ошибка', (await invalid('wP')) === 'true' && (await num('wT')) === 0);
  await type('wP', 4);

  /* Drum: the worked example of US 6932028 (Rosemount), 1700 psia, base 20 in, Δp 10 in of water: 14.635 in with a line of 1000 kg/m³ */
  await pick('tool=drum');
  for (const [id, x] of [
    ['dBase', 508],
    ['dZ', 0],
    ['dT', 32],
    ['dW', 116.197],
    ['dP', 116.197],
    ['dM', 24.884],
  ])
    await type(id, x);
  ok('барабан: пример с 1700 psia', near(await num('dX'), 14.635 * 25.4, 5e-3), await num('dX'));
  ok('рабочее давление: без ошибки', (await text('dPill')) === 'Совпадает' && near(await num('dE'), await num('dX'), 1e-3));
  /* The same formula written anew, densities by the module checked above */
  const drum = (H, zero, leg, work, bar, x) =>
    p.evaluate(
      ([H, zero, leg, work, bar, x]) => {
        const s = window.pidSteam,
          at = (g) => ((g += 1.01325), { l: s.water(g, leg), w: s.water(g, s.boils(g)), v: s.steam(g, s.boils(g)) }),
          [a, b] = [at(bar), at(work)],
          pa = (9.80665 * (H * a.l - (x + zero) * a.w - (H - x - zero) * a.v)) / 1000;
        return [pa / 100, (H * (b.l - b.v) - (pa * 1000) / 9.80665) / (b.w - b.v) - zero];
      },
      [H, zero, leg, work, bar, x],
    );
  const wrongDrum = [];
  for (const [H, zero, leg, work, bar, x] of [
    [600, 300, 50, 40, 0, 0],
    [600, 300, 50, 40, 0, -200],
    [800, 400, 20, 100, 5, 150],
    [500, 200, 80, 10, 10, -200],
  ]) {
    for (const [id, y] of Object.entries({ dBase: H, dZ: zero, dT: leg, dW: work, dP: bar, dX: x })) await type(id, y);
    const [mbar, shows] = await drum(H, zero, leg, work, bar, x);
    if (Math.abs((await num('dM')) - mbar) > 0.02 || Math.abs((await num('dE')) - shows) > 0.11)
      wrongDrum.push([x, mbar, shows, await num('dM'), await num('dE')]);
    const rows = await p.$$eval('#dRows tr', (r) =>
      r.map((e) => [...e.cells].map((c) => +c.textContent.replace(',', '.').replace('−', '-'))),
    );
    for (const [at, y, e] of rows) {
      const want = (await drum(H, zero, leg, work, at, x))[1];
      if (Math.abs(y - want) > 0.8 || Math.abs(e - want + x) > 0.8) wrongDrum.push(['таблица', at, y, e, want]);
    }
    for (const id of ['dM', 'dE']) {
      await type(id, String(await num(id)));
      if (Math.abs((await num('dX')) - x) > 0.2) wrongDrum.push(['обратно', id, x, await num('dX')]);
      await type('dX', x);
    }
  }
  ok('барабан: показания, таблица, туда и обратно', !wrongDrum.length, wrongDrum.slice(0, 4).join(' | '));
  await type('dX', 301);
  ok('уровень выше базы: ошибка', (await invalid('dX')) === 'true' && (await p.locator('#dRows tr').count()) === 0);
  await type('dX', 0);
  for (const [id, x, back] of [
    ['dT', 100, 50],
    ['dZ', 501, 200],
    ['dP', 164, 0],
    ['dP', -1, 0],
  ]) {
    await type(id, x);
    const e = await invalid(id);
    await type(id, back);
    if (e !== 'true' || (await invalid(id)) || (await p.locator('#dRows tr').count()) !== 5) ok(`${id} = ${x}: ошибка`, false, e);
  }

  /* Error of a loop. Siemens gives % of the end of the range: 0.3 % of 20 mA is 0.06 mA of 16. IEC 60751: class A 0.35 °C, B 0.8 °C at 100 °C */
  await pick('tool=error');
  const parts = () => p.$$eval('#eRows tr', (r) => r.map((e) => [...e.cells].slice(1).map((c) => +c.textContent.replace(',', '.'))));
  const same = (got, want) =>
    got.length === 5 && got.every(([a, b], i) => Math.abs(a - want[i][0]) < 6e-4 && Math.abs(b - want[i][1]) < 6e-3);
  await pick('loop=ma');
  for (const [id, x] of [
    ['eLo', 0],
    ['eHi', 250],
    ['eS', 0.2],
    ['eM', 0.3],
    ['eR', 1],
  ])
    await type(id, x);
  const sq = (...x) => Math.sqrt(x.reduce((a, b) => a + b * b, 0)),
    loop = [0.2, 0.15, 0.375, 0.725, sq(0.2, 0.15, 0.375)];
  ok(
    'погрешность 4–20 мА',
    same(
      await parts(),
      loop.map((x) => [x, 2.5 * x]),
    ),
    (await parts()).join(' | '),
  );
  await pick('loop=pt');
  for (const [id, x] of [
    ['eHi', 200],
    ['eT', 100],
    ['eK', 0.5],
    ['eL', 20],
  ])
    await type(id, x);
  await pick('area="1.5"');
  const wrongPt = [];
  for (const [k, sensor] of [
    ['a', 0.35],
    ['b', 0.8],
  ])
    for (const wires of ['2', '3', '4']) {
      await pick('class=' + k);
      await pick(`wires="${wires}"`);
      /* 40 m of 13.3 Ω/km over 0.3793 Ω/°C, the slope at 100 °C by the table of IEC 60751: 138.88 − 138.51 … 138.13 */
      const cable = wires === '2' ? 0.532 / 0.3793 : 0,
        want = [sensor, cable, 0.5, sensor + cable + 0.5, sq(sensor, cable, 0.5)].map((x) => [x / 2, x]),
        got = await parts();
      if (!(got.length === 5 && got.every(([a, b], i) => Math.abs(a - want[i][0]) < 2e-3 && Math.abs(b - want[i][1]) < 6e-3)))
        wrongPt.push([k, wires, ...got]);
    }
  ok('погрешность Pt100: классы и провода', !wrongPt.length, wrongPt.join(' | '));
  await type('eT', 600);
  ok('600 °C: класс B до 600', !(await invalid('eT')));
  await pick('class=a');
  ok('600 °C: класс A до 450', (await invalid('eT')) === 'true' && (await parts()).length === 0);
  await type('eT', 100);

  await pick('tool=crc');
  ok('CRC: пусто', (await text('xWord')) === '' && !(await p.isVisible('#xPill')));
  const missed = [];
  for (const [frame, word] of [
    ['31 32 33 34 35 36 37 38 39', '4B37'],
    ['0207', '1241'],
    ['01 03 00 00 00 0A'],
    ['11 03 00 6B 00 03'],
    ['01 10 00 01 00 02 04 00 0A 01 02'],
    ['00'],
    ['FF '.repeat(254)],
  ]) {
    const bytes = frame.match(/[0-9A-F]{2}/g).map((x) => parseInt(x, 16)),
      c = crc(bytes);
    if (word && word !== hex(c, 4)) missed.push('проверка теста ' + word);
    await pick('crc=make');
    await p.fill('#xB', frame);
    const sent = hex(c & 255) + ' ' + hex(c >> 8);
    if ((await text('xWord')) !== '16#' + hex(c, 4) || (await text('xSent')) !== sent) missed.push(frame + ' ' + (await text('xWord')));
    await pick('crc=check');
    await p.fill('#xB', frame + ' ' + sent);
    if ((await text('xPill')) !== 'CRC верна') missed.push(frame + ' не верна');
    await p.fill('#xB', frame + ' ' + hex(c >> 8) + ' ' + hex((c & 255) ^ 1));
    if ((await text('xPill')) !== 'CRC не та' || (await text('xSent')) !== sent) missed.push(frame + ' не замечена');
  }
  ok('CRC: посчитать и проверить', !missed.length, missed.join('; '));
  for (const [frame, word] of [
    ['C5 CD', 'Мало байтов'],
    ['FF '.repeat(257), 'Много байтов'],
    ['01 0G', 'Не HEX'],
  ]) {
    await p.fill('#xB', frame);
    ok(
      `CRC: ${word}`,
      (await text('xPill')) === word && (await invalid('xB')) === 'true' && (await text('xWord')) === '',
      await text('xPill'),
    );
  }
  await p.fill('#xB', '01 03 00 00 00 0A C5 CD');

  /* Subnets by strings of bits */
  await pick('tool=ip');
  const bits = (ip) =>
    ip
      .split('.')
      .map((x) => (+x).toString(2).padStart(8, '0'))
      .join('');
  const back = (s) =>
    s
      .match(/.{8}/g)
      .map((x) => parseInt(x, 2))
      .join('.');
  const facts = () => p.evaluate(() => [...document.querySelectorAll('#iFacts dd')].map((e) => e.textContent));
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const fails = [];
  for (let i = 0; i < 40; i++) {
    const a = [1 + rnd(223), rnd(256), rnd(256), rnd(256)].join('.'),
      n = i < 33 ? i : 8 + rnd(23);
    await p.fill('#iA', a);
    await p.fill('#iP', String(n));
    const head = bits(a).slice(0, n),
      net = back(head.padEnd(32, '0')),
      end = back(head.padEnd(32, '1')),
      want =
        n > 30
          ? [`${net}/${n}`, net, end, '—', String(2 ** (32 - n))]
          : [
              `${net}/${n}`,
              back((head.padEnd(31, '0') + '1').slice(-32)),
              back(head.padEnd(31, '1') + '0'),
              end,
              String(2 ** (32 - n) - 2),
            ];
    const got = await facts();
    if (got.join() !== want.join() || (await p.inputValue('#iM')) !== back('1'.repeat(n).padEnd(32, '0')))
      fails.push(a + '/' + n + ' ' + got + ' | ' + want);
  }
  ok('подсети от /0 до /32', !fails.length, fails.slice(0, 3).join('; '));
  await p.fill('#iA', '10,0,5,17/22');
  ok('адрес с запятыми и с /22', (await facts())[0] === '10.0.4.0/22' && (await p.inputValue('#iM')) === '255.255.252.0', await facts());
  for (const [a, second, word] of [
    ['127.0.0.1', '', 'Служебный'],
    ['0.0.0.5', '', 'Служебный'],
    ['224.0.0.1', '', 'Служебный'],
    ['10.0.5.17', '239.1.2.3', 'Служебный'],
    ['223.255.4.1', '', ''],
    ['10.0.5.17', '10.0.7.254', 'Одна подсеть'],
    ['10.0.5.17', '10.0.8.1', 'Разные подсети'],
    ['10.0.5.17', '10.0.5.17', 'Совпадают'],
    ['10.0.5.17', '10.0.7.255', 'Занят'],
    ['10.0.4.0', '', 'Занят'],
  ]) {
    await p.fill('#iA', a);
    await p.fill('#iB', second);
    ok(`${a} и ${second || 'ничего'}: ${word}`, (await text('iPill')) === word, await text('iPill'));
  }
  await p.fill('#iM', '255.0.255.0');
  ok('дырявая маска: ошибка', (await invalid('iM')) === 'true' && !(await facts()).length);
  await p.fill('#iM', '255.255.255.0');

  await p.reload();
  ok(
    'введённое запоминается',
    (await p.isVisible('#iA')) &&
      (await p.inputValue('#iA')) === '10.0.4.0' &&
      (await p.inputValue('#bRows [data-r="0"][data-c="0"]')) === 'ET 200SP',
  );
  await p.evaluate(() => localStorage.setItem('pid-tools', '{"tool":"x","by":{"p":"nope"},"v":{"uBar":5},"loads":[[1]]}'));
  await p.reload();
  ok('испорченная запись не мешает', (await p.isVisible('#uBar')) && (await p.inputValue('#uKpa')) === '500', await p.inputValue('#uKpa'));
  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  ok('сброс возвращает исходное', (await p.inputValue('#uBar')) === '1', await p.inputValue('#uBar'));
  await p.evaluate(() => window.pidApp.show('tools'));

  for (const width of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const s of [
      'tool=units',
      'q=p',
      'q=t',
      'q=f',
      'tool=gas',
      'tool=temp',
      'sensor=pt100',
      'sensor=tc',
      'tool=flow',
      'tool=level',
      'leg=wet',
      'tool=dc',
      'dc=wire',
      'dc=psu',
      'tool=motor',
      'tool=ip',
      'tool=crc',
      'tool=kv',
      'find=kv',
      'medium=gas',
      'find=flow',
      'medium=steam',
      'steam=hot',
      'tool=steam',
      'tool=drum',
      'tool=error',
      'loop=ma',
      'loop=pt',
      'wires="2"',
    ]) {
      await pick(s);
      const e = await p.evaluate(() => {
        const r = [];
        if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
        for (const e of document.querySelectorAll('#tools :is(button, label b, .outs b, .loads b, output)'))
          if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) r.push('обрезано ' + e.textContent);
        for (const g of document.querySelectorAll('#tools :is(.duo, .sig3, .outs, .loads, .choices)')) {
          const at = {};
          for (const e of g.querySelectorAll('input, output, button')) {
            const q = e.getBoundingClientRect();
            if (q.width) (at[Math.round(q.y)] ||= []).push(q);
          }
          const rows = Object.values(at),
            tall = rows.flat().map((q) => q.height);
          if (tall.length && Math.max(...tall) - Math.min(...tall) > 1) r.push('разная высота ' + g.className);
          if (!g.querySelector('.two') && rows.some((x) => Math.max(...x.map((q) => q.width)) - Math.min(...x.map((q) => q.width)) > 1))
            r.push('разная ширина ' + g.className);
        }
        return r.join();
      });
      if (e) out.push(s + ': ' + e);
    }
    ok(`${width} px: ровно`, !out.length, out.join(' | '));
  }
  if (axe) {
    await p.evaluate(axe);
    for (const ui of ['dark', 'light'])
      for (const k of [
        'tool=units',
        'tool=flow',
        'tool=level',
        'tool=temp',
        'tool=dc',
        'dc=wire',
        'dc=psu',
        'tool=motor',
        'tool=ip',
        'tool=crc',
        'tool=kv',
        'medium=gas',
        'medium=liquid',
        'medium=steam',
        'tool=steam',
        'tool=drum',
        'tool=error',
      ]) {
        await pick(k);
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        const v = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
        ok(`axe, ${ui}, ${k}`, !v.violations.length, v.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
      }
  }
  const twice = await p.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id).filter((x, i, all) => all.indexOf(x) !== i));
  ok('каждый id один раз', !twice.length, twice);
  ok('нет ошибок скриптов', !errs.length, errs.join('; '));
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
