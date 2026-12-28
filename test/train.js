/* Trainer: the data of every situation, the way to every cause, the score, the choice of a cause, memory, layout.
   node test/train.js index.html axe.min.js */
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
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const topics = ['data', 'sig', 'pwr', 'cpu', 'net', 'loop', 'drv', 'red', 'pcs', 'map'].map((t) => src(`train_${t}.js`)).join('\n');
const { TOPICS, CASES, MAPS } = new Function(topics + 'return { TOPICS, CASES, MAPS }')(),
  { SCN } = new Function(src('diag_data.js') + src('diag_routes.js') + 'return { SCN }')();
const total = (c, ids) => ids.reduce((n, k) => n + c.checks[k].min, 0);

/* ---------- the data ---------- */
{
  const errs = [];
  for (const [id, c] of Object.entries(CASES)) {
    const E = (m) => errs.push(`${id}: ${m}`),
      said = (f, k) => c.faults[f].find[k] ?? c.checks[k].ok,
      all = Object.keys(c.faults);
    if (!TOPICS[c.topic] || !c.sees.length || !c.noise.length || !c.name) E('situation');
    if (c.route !== null && !SCN[c.route]) E('route ' + c.route);
    if (all.length < 3) E('causes');
    if (!Object.values(c.checks).some((x) => x.risk)) E('no dangerous action');
    for (const [k, x] of Object.entries(c.checks)) {
      if (!['look', 'meas', 'act'].includes(x.grp) || !(x.min > 0) || !x.name) E('check ' + k);
      for (const f of all) if (!said(f, k)) E(`${k} says nothing with ${f}`);
    }
    for (const [f, x] of Object.entries(c.faults)) {
      if (!x.name || !x.why || !x.fix) E('texts of ' + f);
      for (const k of [...Object.keys(x.find), ...x.path, ...x.proof]) if (!c.checks[k]) E(`${f}: ${k}`);
      if (new Set(x.path).size < x.path.length || x.path.some((k) => c.checks[k].risk)) E('path of ' + f);
      if (!x.path.some((k) => x.proof.includes(k))) E('the path does not prove ' + f);
      /* What proves a cause is not seen with any other one */
      for (const k of x.proof) for (const g of all) if (g !== f && said(g, k) === said(f, k)) E(`${k} does not tell ${f} from ${g}`);
    }
    if (new Set(all.map((f) => c.faults[f].name)).size < all.length) E('names');
    const placed = (MAPS[id] || []).flatMap((x) => x[2].split(' '));
    if (String([...placed].sort()) !== String(Object.keys(c.checks).sort()) || MAPS[id].length > 6) E('scheme');
  }
  for (const [id, t] of Object.entries(TOPICS))
    if (!t.name || t.know.length < 3 || !Object.values(CASES).some((c) => c.topic === id)) errs.push('topic ' + id);
  ok(`данные: ${Object.keys(CASES).length} ситуаций, у каждой причины есть доказательство`, !errs.length, errs.join('; '));
}
/* 4–20 mA: the raw value, the current and the reading in the texts agree with each other */
{
  const c = CASES.ma,
    num = (s) => +s.match(/\d+(,\d+)?/)[0].replace(',', '.'),
    errs = [];
  for (const [f, x] of Object.entries(c.faults)) {
    const raw = x.find.raw ?? c.checks.raw.ok,
      mA = +raw.match(/([\d,]+) мА/)[1].replace(',', '.'),
      cab = num(x.find.cab ?? c.checks.cab.ok),
      span = f === 'scale' ? 16 : 10,
      shown = num(x.sees[0]);
    if (Math.abs(num(raw) - ((mA - 4) / 16) * 27648) > 0.5) errs.push(`${f}: ${raw}`);
    if (cab !== mA) errs.push(`${f}: ${cab} at the module, ${mA} read`);
    if (Math.abs((num(raw) / 27648) * span - shown) > 0.051) errs.push(`${f}: ${shown}`);
  }
  ok('4–20 мА: ток, сырое значение и показание сходятся', !errs.length, errs.join('; '));
}
/* Modbus words, the speed of the G120 and the current of the positioner, calculated here on their own */
{
  const errs = [],
    num = (s) => +s.match(/\d+(,\d+)?/)[0].replace(',', '.'),
    said = (id, f, k) => CASES[id].faults[f].find[k] ?? CASES[id].checks[k].ok,
    is = (name, got, want) => got === want || errs.push(`${name}: ${got}, must be ${want}`),
    words = (real) => {
      const b = Buffer.alloc(4);
      b.writeFloatBE(real);
      return [b.readUInt16BE(0), b.readUInt16BE(2)];
    },
    hex = (s) => s.match(/16#[0-9A-F]{4}/g).map((x) => parseInt(x.slice(3), 16)),
    raw = (f) => hex(said('mbv', f, 'raw')).join(),
    dint = (t) => words(t)[0] * 65536 + words(t)[1],
    seen = (id, f) => num(CASES[id].faults[f].sees[0]);
  is('REAL, low word first', raw('ord'), words(72.5).reverse().join());
  is('REAL read as DINT', raw('int'), words(72.5).join());
  is('DINT at 72.5', seen('mbv', 'int'), dint(72.5));
  is('DINT at 75.0', num(said('mbv', 'int', 'hour')), dint(75));
  is('the mains frequency', raw('off'), words(seen('mbv', 'off')).join());
  is('tenths', raw('mul'), '725');
  const drv = CASES.dspd.faults;
  for (const f of Object.keys(drv)) {
    const [min, max] = said('dspd', f, 'lim').match(/\d+/g).map(Number),
      word = num(said('dspd', f, 'prog')),
      free = (word / 16384) * num(said('dspd', f, 'ref'));
    is(f + ' PZD', hex(said('dspd', f, 'pzd'))[0], word);
    if (f === 'load') is(f, seen('dspd', f) < free, true);
    else is(f + ' rpm', seen('dspd', f), Math.round(Math.min(max, Math.max(min, free))));
  }
  for (const f of Object.keys(CASES.pos.faults)) {
    const sp = said('pos', f, 'disp').match(/задание (\d+) %/);
    if (sp) is(f + ' mA', num(said('pos', f, 'cur')), Math.round((4 + 0.16 * sp[1]) * 10) / 10);
  }
  ok('Modbus, скорость G120 и ток позиционера: числа сходятся', !errs.length, errs.join('; '));
}
/* The analog output, pulses, totalizer, cable, boiler balance and PID_Compact: the numbers in the texts against own calculations */
{
  const errs = [],
    nums = (s) => (s.match(/\d+(,\d+)?/g) || []).map((x) => +x.replace(',', '.')),
    said = (id, f, k) => nums(CASES[id].faults[f].find[k] ?? CASES[id].checks[k].ok),
    seen = (id, f) => nums(CASES[id].faults[f].sees[0])[0],
    near = (name, got, want, tol) => Math.abs(got - want) <= tol || errs.push(`${name}: ${got}, must be ${want.toFixed(3)}`);
  for (const f of ['load', 'rng', 'scale', 'pos']) {
    const share = said('ao', f, 'raw')[0] / 27648,
      set = f === 'rng' ? 20 * share : 4 + 16 * share,
      mA = said('ao', f, 'cur')[0];
    if (f === 'load') near('ao load', mA * said('ao', f, 'ohm')[0] <= 22000 && mA < set, true, 0);
    else near('ao mA ' + f, mA, set, 0.051);
    near('ao travel ' + f, seen('ao', f), f === 'pos' ? mA * 5 : ((mA - 4) / 16) * 100, 0.51);
  }
  /* 72 m³/h, 10 l a pulse: 2 pulses a second */
  near('pulses a second', nums(CASES.cnt.checks.osc.ok)[0], 72000 / 3600 / 10, 0);
  near('cnt cyc', seen('cnt', 'cyc'), (72 * said('cnt', 'cyc', 'wid')[0]) / 25, 0.5);
  near('cnt wgt', seen('cnt', 'wgt'), 7.2, 0);
  near('cnt filt', said('cnt', 'filt', 'wid')[0] < said('cnt', 'filt', 'wid')[1], true, 0);
  const total = seen('sum', 'real'),
    step = said('sum', 'real', 'type')[0];
  near('sum step', step, 90 / 3600, 0);
  near('sum stands', Math.fround(total + Math.fround(step)), total, 0);
  near('sum counter', seen('sum', 'ctu'), 2 ** 15 - 1, 0);
  /* 100 m there and back, class 5 copper of IEC 60228 */
  const ohm = { 0.5: 39, 1.5: 13.3 };
  for (const f of ['thin', 'box', 'pow', 'low']) {
    const [area] = said('coil', f, 'sec'),
      [u, w] = said('coil', f, 'plt'),
      r = u ** 2 / w,
      extra = f === 'box' ? 6 : 0,
      i = said('coil', f, 'cab')[0] / (r + 0.2 * ohm[area] + extra);
    near('coil ' + f, said('coil', f, 'end')[0], i * r, 0.051);
    if (extra) near('coil terminal', said('coil', f, 'box')[0], i * extra, 0.051);
    if (i * r >= 21.6) errs.push(f + ' is enough for the coil');
  }
  const out = said('pidc', 'per', 'out');
  near('Output_PER', out[1], (out[0] / 100) * 27648, 0.5);
  const [steam, water] = said('drum', 'blow', 'bal');
  near('blowdown', water - steam, nums(CASES.drum.faults.blow.why)[0], 0);
  ok('выход, импульсы, сумматор, кабель, котёл и PID_Compact: числа сходятся', !errs.length, errs.join('; '));
}
/* The numbers of the other signal situations against the physics, calculated here on their own */
{
  const errs = [],
    nums = (s) => (s.match(/\d+(,\d+)?/g) || []).map((x) => +x.replace(',', '.')),
    said = (id, f, k) => CASES[id].faults[f].find[k] ?? CASES[id].checks[k].ok,
    seen = (id, f) => nums(CASES[id].faults[f].sees[0])[0],
    near = (name, got, want, tol) => Math.abs(got - want) <= tol || errs.push(`${name}: ${got}, must be ${want.toFixed(3)}`);
  /* every raw value of 4–20 mA next to its current */
  for (const [id, c] of Object.entries(CASES))
    for (const x of [...Object.values(c.checks).map((x) => x.ok), ...Object.values(c.faults).flatMap((f) => Object.values(f.find))]) {
      const m = (x || '').match(/^(\d+), это ([\d,]+) мА/);
      if (m) near(id + ' raw', +m[1], ((nums(m[2])[0] - 4) / 16) * 27648, 0.5);
    }
  /* Pt100 at 200 °C by IEC 60751, 100 m of 1.5 mm² copper */
  const R = (t, a = 3.9083e-3, b = -5.775e-7) => 100 * (1 + a * t + b * t * t),
    inv = (f, y, lo, hi) => {
      for (let i = 0; i < 60; i++) f((lo + hi) / 2) < y ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
      return lo;
    },
    T = (r) => inv(R, r, 0, 400),
    core = (0.0175 * 100) / 1.5;
  near('core', nums(said('rtd', 'two', 'core'))[0], core, 0.05);
  near('head', nums(said('rtd', 'two', 'head'))[0], R(200), 0.05);
  near('two', seen('rtd', 'two'), T(R(200) + 2 * core), 0.5);
  near('term', seen('rtd', 'term'), T(R(200) + nums(said('rtd', 'term', 'core'))[1] - nums(said('rtd', 'term', 'core'))[0]), 0.5);
  near('coef', nums(said('rtd', 'coef', 'head'))[0], R(200, 3.9739e-3, -5.87e-7), 0.05);
  near('coef', seen('rtd', 'coef'), T(R(200, 3.9739e-3, -5.87e-7)), 0.5);
  near('loc', T(nums(said('rtd', 'loc', 'head'))[0]), seen('rtd', 'loc'), 0.3);
  /* Type K and J: polynomials of the app, which test/tools.js compares with the tables */
  const { TC } = new Function(src('sensors.js') + 'return { TC }')(),
    E = (k, t) => {
      const [, , ...c] = TC[k].parts.find(([a, b]) => t >= a && t <= b),
        [a, b, d] = TC[k].exp || [0, 0, 0];
      return c.reduce((n, x, i) => n + x * t ** i, 0) + a * Math.exp(b * (t - d) ** 2);
    },
    Tc = (k, mV) => inv((t) => E(k, t), mV, 0, 750);
  for (const [box, cab, get] of [
    [60, 30, (f) => seen('tc', f)],
    [45, 15, (f) => nums(said('tc', f, 'arch'))[0]],
  ]) {
    const own = E('K', 600) - E('K', cab),
      head = E('K', 600) - E('K', box),
      drop = E('K', box) - E('K', cab);
    near('tc ref', get('ref'), Tc('K', own), 0.5);
    near('tc copper', get('copper'), Tc('K', head + E('K', cab)), 0.5);
    near('tc pol', get('pol'), Tc('K', head - drop + E('K', cab)), 0.5);
    near('tc type', get('type'), Tc('J', own + E('J', cab)), 2);
    if (box === 60) {
      near('mV head', nums(said('tc', 'ref', 'head'))[0], head, 0.005);
      near('mV module', nums(said('tc', 'ref', 'mod'))[0], own, 0.005);
      near('mV copper', nums(said('tc', 'copper', 'mod'))[0], head, 0.005);
      near('mV swapped', nums(said('tc', 'pol', 'mod'))[0], head - drop, 0.005);
    }
  }
  /* Flow: 25 kPa at 100 t/h; the shown value at 60 and at 30 t/h and the current at 60 t/h */
  const dp = {
    dbl: [(x) => Math.sqrt(x), (y) => Math.sqrt(y)],
    none: [(x) => x, (y) => y],
    rng: [(x) => (x * 25) / 16, (y) => Math.sqrt(y)],
    leak: [(x) => (x * nums(said('dp', 'leak', 'disp'))[0]) / 9, (y) => Math.sqrt(y)],
  };
  for (const [f, [sensor, prog]] of Object.entries(dp)) {
    near('dp ' + f, seen('dp', f), 100 * prog(sensor(0.36)), 0.51);
    near('dp arch ' + f, nums(said('dp', f, 'arch'))[0], 100 * prog(sensor(0.09)), 0.51);
    near('dp mA ' + f, nums(said('dp', f, 'raw'))[1], 4 + 16 * sensor(0.36), 0.005);
  }
  /* Level: 1 m of water is 9.81 kPa, the glass shows 2 m and 1 m */
  const lvl = { den: (h) => 0.85 * h, wet: (h) => h - 0.8, high: (h) => h + 0.5, cock: (h) => h + (h > 1 ? 0.5 : 0) };
  for (const [f, shown] of Object.entries(lvl)) {
    near('lvl ' + f, seen('lvl', f), shown(2), 0.001);
    near('lvl arch ' + f, nums(said('lvl', f, 'arch'))[0], shown(1), 0.001);
    near('lvl kPa ' + f, nums(said('lvl', f, 'disp'))[0], shown(2) * 9.81, 0.05);
  }
  ok('Pt100, термопара, перепад и уровень: числа сходятся с формулами', !errs.length, errs.join('; '));
}

(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    errs = [];
  const open = async (width = 393, height = 851) => {
    const p = await (await b.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: true })).newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(page + '#train');
    return p;
  };
  const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('pid-train')));
  const put = async (p, v) => {
    await p.evaluate((v) => localStorage.setItem('pid-train', v), typeof v === 'string' ? v : JSON.stringify(v));
    await p.reload();
  };
  const outs = (p) => p.$$eval('#trWork .outs output', (l) => l.map((e) => +e.textContent));
  const twice = async (p, f) => {
    await p.tap(`#trWork [data-fault="${f}"]`);
    await p.tap(`#trWork [data-fault="${f}"]`);
  };
  /* A check is found at its place of the scheme */
  const make = async (p, id, k) => {
    await p.tap(`#trWork [data-at="${MAPS[id].findIndex((x) => x[2].split(' ').includes(k))}"]`);
    await p.tap(`#trWork [data-check="${k}"]`);
  };
  const p = await open();

  /* ---------- every cause by its recommended path ---------- */
  /* The folded topics, then every situation of a topic */
  const folded = (p) => p.locator('#trItems details:not([open])').count(),
    unfold = (p, id) => p.evaluate((id) => (document.querySelector(`#trItems [data-id=${id}]`).closest('details').open = true), id);
  ok(
    'список: темы свёрнуты и стоят на одном экране',
    (await folded(p)) === Object.keys(TOPICS).length &&
      (await p.evaluate(() => document.querySelector('#trItems').getBoundingClientRect().bottom <= innerHeight)),
  );
  ok('список: все ситуации', (await p.locator('#trItems [data-id]').count()) === Object.keys(CASES).length);
  await p.tap('#trItems [data-topic=sig] summary');
  await p.tap('#trItems [data-topic=cpu] summary');
  ok(
    'открыта одна тема',
    (await folded(p)) === Object.keys(TOPICS).length - 1 &&
      (await p.locator('#trItems [data-id]:visible').count()) === Object.values(CASES).filter((c) => c.topic === 'cpu').length,
  );
  {
    const wrong = [],
      all = Object.entries(CASES).flatMap(([id, c]) => Object.entries(c.faults).map(([f, x]) => [id, c, f, x]));
    const walk = async (part) => {
      const p = await open();
      for (const [id, c, f, x] of all.filter((_, i) => i % 4 === part)) {
        await put(p, { level: 'easy', id, run: { f, did: [], wrong: [] } });
        for (const k of x.path) await make(p, id, k);
        const seen = await p.$$eval('#trWork .did', (l) =>
          l.map((e) => {
            const p = e.querySelector('p:not(.risk)');
            return (p ? p.textContent : e.querySelector('.lcd').textContent + '.').replace(/\u2060/g, '').replace(/\u00a0/g, ' ');
          }),
        );
        if (!x.path.every((k) => seen.includes(x.find[k] ?? c.checks[k].ok))) wrong.push(`${id} ${f}: ${seen}`);
        await twice(p, f);
        const end = await p.innerText('#trWork [data-end]'),
          s = await stored(p),
          [pts, time, slips] = await outs(p);
        if (!end.includes('Верно') || s.best[id][f] !== total(c, x.path) || time !== total(c, x.path) || slips)
          wrong.push(`${id} ${f}: ${await outs(p)}`);
        if (s.pts[id][f] !== pts || pts < 100 - 10 * (x.path.length - 1)) wrong.push(`${id} ${f}: ${pts} points`);
        /* The short way of the review: no more steps than the recommended one, and it brings all the points */
        const short = (
          await p.$$eval('#trWork [data-end] .ways > :last-child li', (l) =>
            l.map((e) => e.textContent.replace(/[\u2060]/g, '').replace(/\u00a0/g, ' ')),
          )
        ).map((name) => Object.keys(c.checks).find((k) => c.checks[k].name === name));
        if (!short.length || short.length > x.path.length || !x.proof.includes(short.at(-1))) wrong.push(`${id} ${f}: short ${short}`);
        else if (short.length < x.path.length) {
          await put(p, { id, run: { f, did: [], wrong: [] } });
          for (const k of short) await make(p, id, k);
          await twice(p, f);
          if ((await outs(p))[0] !== 100) wrong.push(`${id} ${f}: ${await outs(p)} by the short way ${short}`);
        } else if (pts !== 100) wrong.push(`${id} ${f}: ${pts} by the short way`);
      }
      await p.context().close();
    };
    await Promise.all([0, 1, 2, 3].map(walk));
    ok('каждая причина находится по рекомендуемому пути, короткий путь даёт 100 очков', !wrong.length, wrong.slice(0, 4).join('; '));
  }

  /* ---------- the score ---------- */
  const leak = { id: 'ma', run: { f: 'leak', did: [], wrong: [] } };
  await p.evaluate(() => localStorage.clear());
  await put(p, leak);
  await make(p, 'ma', 'disp');
  await make(p, 'ma', 'ai');
  ok('опасное действие: время и ошибка', String(await outs(p)) === '45,2,1', await outs(p));
  await p.tap('#trWork [data-fault=scale]');
  ok('одно касание причину не выбирает', String(await outs(p)) === '45,2,1');
  await p.tap('#trWork [data-fault=scale]');
  ok('неверный ответ: плюс 30 мин и ошибка', String(await outs(p)) === '75,2,2', await outs(p));
  ok('неверная причина больше не предлагается', !(await p.locator('[data-fault=scale]').count()));
  await p.reload();
  ok('после перезапуска всё на месте', String(await outs(p)) === '75,2,2', await outs(p));
  await twice(p, 'leak');
  ok(
    'догадка не засчитана',
    (await p.innerText('#trWork [data-end]')).includes('Угадано') && !(await stored(p)).best.ma,
    JSON.stringify((await stored(p)).best),
  );
  await put(p, { ...leak, best: { easy: { ma: { leak: 20 } }, hard: { ma: { leak: 25 } } } });
  await make(p, 'ma', 'cab');
  ok(
    'показание мультиметра стоит на схеме и в результате',
    (await p.innerText('#trWork [data-at="2"] .lcd')).replace(/\s/g, ' ') === '17,60 мА' && (await p.locator('.did .lcd').count()) === 1,
  );
  for (const k of ['loop', 'volt']) await make(p, 'ma', k);
  await twice(p, 'leak');
  /* cab proves the leak, loop and volt after it are not needed */
  ok('очки: две лишние проверки', String(await outs(p)) === '80,25,0' && (await stored(p)).pts.ma.leak === 80, await outs(p));
  ok('свои шаги рядом с коротким путём', (await p.$$eval('.ways ol', (l) => l.map((e) => e.children.length))).join() === '3,1');
  ok('счёт прежней версии переносится, лучшее время не ухудшается', (await stored(p)).best.ma.leak === 20);
  await p.tap('[data-list]');
  ok('к списку, открыта тема ситуации', (await p.isVisible('#trItems [data-id=ma]')) && !(await p.innerText('#trWork')));
  ok(
    'счёт в списке',
    (await p.innerText('#trItems [data-id=ma]')).includes('Найдено 1 из 4, лучший счёт 80') &&
      (await p.innerText('#trItems [data-topic=sig] small')).startsWith('1 из '),
  );

  await p.tap('[data-clear]');
  ok('одно касание статистику не сбрасывает', (await stored(p)).best.ma.leak === 20);
  await p.tap('[data-clear]');
  ok(
    'сброс статистики',
    !Object.keys((await stored(p)).best).length &&
      !Object.keys((await stored(p)).pts).length &&
      (await p.$$eval('#trItems summary small', (l) => l.every((e) => e.textContent.startsWith('0 из ')))) &&
      !(await p.locator('[data-clear]').count()),
  );

  /* ---------- the choice of a cause: first those not found, never the same twice ---------- */
  {
    const order = [];
    await put(p, {});
    await unfold(p, 'osc');
    await p.tap('#trItems [data-id=osc]');
    for (let i = 0; i < 12; i++) {
      const { f } = (await stored(p)).run;
      order.push(f);
      for (const k of CASES.osc.faults[f].path) await make(p, 'osc', k);
      await twice(p, f);
      await p.tap('[data-again]');
    }
    ok('первые четыре раза причины разные', new Set(order.slice(0, 4)).size === 4, order.join());
    ok(
      'подряд одна причина не повторяется',
      order.every((f, i) => f !== order[i - 1]),
      order.join(),
    );
  }
  ok(
    'подсказок и уровней нет, лишние признаки показаны',
    (await p.innerText('#trWork')).includes(CASES.osc.noise[0]) && !/подсказ/i.test(await p.textContent('#train')),
  );
  await put(p, { ...leak, run: { f: 'leak', did: ['disp'], wrong: [], over: true } });
  await p.tap('[data-route]');
  ok('маршрут в «Диагностике»', (await p.innerText('#dgPick')) === SCN['ai-420'].name && (await p.isVisible('#dgFlow')));
  await p.goBack();
  ok('«Назад» возвращает в тренажёр', await p.isVisible('#trWork [data-end]'));

  /* ---------- memory ---------- */
  for (const v of [
    '{',
    '{"id":"no","run":{"f":"x","did":["y"],"wrong":3},"best":{"ma":{"no":5,"leak":"z"},"easy":{"ma":{"no":5}}}}',
    '{"id":"ma","run":{"f":"leak","did":["no"],"wrong":[]}}',
  ]) {
    await put(p, v);
    ok(
      'испорченная запись не мешает',
      (await folded(p)) === Object.keys(TOPICS).length && !(await p.textContent('#trItems')).includes('лучший'),
    );
  }
  /* A wrong answer costs 30, a check that shows the same for every cause that is left costs 10 */
  await put(p, { id: 'ma', run: { f: 'off', did: [], wrong: [], log: [], at: 9 } });
  await twice(p, 'res');
  await make(p, 'ma', 'scale');
  await make(p, 'ma', 'box');
  await make(p, 'ma', 'zero');
  await twice(p, 'off');
  ok(
    'очки: неверный диагноз и ход поиска',
    (await outs(p))[0] === 70 && (await p.innerText('.ways > :first-child')).includes('−30'),
    (await outs(p)) + (await p.innerText('.ways')),
  );
  await put(p, leak);
  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  ok('сброс', !(await p.evaluate(() => JSON.parse(localStorage.getItem('pid-train')).id)));

  /* ---------- layout and accessibility ---------- */
  for (const width of [320, 360, 393, 412, 1280]) {
    const w = await open(width),
      out = [];
    for (const [id, c] of Object.entries(CASES))
      for (const all of [false, true]) {
        const [f, other] = Object.keys(c.faults);
        await put(w, { id, run: { f, did: all ? Object.keys(c.checks) : [], wrong: all ? [other] : [], at: all ? 1 : 0 } });
        out.push(
          ...(await w.evaluate((id) => {
            const out = [],
              near = (a, b) => Math.abs(a - b) < 1.5;
            document.querySelector('#trWork details').open = true;
            document.getElementById('train').classList.add('picking');
            for (const e of document.querySelectorAll('#trItems details')) ((e.name = ''), (e.open = true));
            if (document.documentElement.scrollWidth > innerWidth) out.push(id + ' wide');
            for (const g of ['#trItems .choice', '.checks .choice', '.checks [data-fault]', '.place']) {
              const r = [...document.querySelectorAll('#train ' + g)].map((e) => e.getBoundingClientRect());
              if (!r.every((x) => near(x.width, r[0].width) && near(x.height, r[0].height)))
                out.push(`${id} uneven ${g} ${[...new Set(r.map((x) => Math.round(x.height)))]}`);
            }
            for (const e of document.querySelectorAll('#train :is(b, p, span, li)'))
              if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
                out.push(`${id} cut ${e.textContent.slice(0, 30)}`);
            return out;
          }, id)),
        );
      }
    ok(`ничего не выходит за край, кнопки ровные, ${width} px`, !out.length, [...new Set(out)].slice(0, 8).join('; '));
    if (axe && width === 360) {
      for (const [name, v] of [
        ['список', {}],
        ['ситуация', { id: 'osc', run: { f: 'stick', did: ['zoom', 'd'], wrong: ['gain'] } }],
        ['разбор', { id: 'ma', run: { f: 'leak', did: ['disp'], wrong: ['scale'], over: true } }],
      ]) {
        await put(w, v);
        await w.evaluate(axe);
        for (const ui of ['dark', 'light']) {
          await w.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
          const r = await w.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
          ok(`axe, ${name}, ${ui}`, !r.violations.length, r.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
        }
      }
    }
    await w.context().close();
  }
  ok('ошибок на странице нет', !errs.length, errs.slice(0, 3).join('; '));
  await b.close();
  console.log(bad ? `НЕ ПРОШЛО: ${bad}` : 'ВСЕ ПРОВЕРКИ ПРОШЛИ');
  process.exit(bad ? 1 : 0);
})();
