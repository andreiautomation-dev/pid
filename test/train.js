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
const { TOPICS, CASES } = new Function(src('train_data.js') + 'return { TOPICS, CASES }')(),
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
  const p = await open();

  /* ---------- every cause by its recommended path ---------- */
  ok('список: все ситуации', (await p.locator('#trItems [data-id]:visible').count()) === Object.keys(CASES).length);
  {
    const wrong = [];
    for (const [id, c] of Object.entries(CASES))
      for (const [f, x] of Object.entries(c.faults)) {
        await put(p, { level: 'easy', id, run: { f, did: [], wrong: [] } });
        for (const k of x.path) await p.tap(`#trWork [data-check="${k}"]`);
        const seen = await p.$$eval('#trWork .did', (l) =>
          l.map((e) =>
            e
              .querySelector('p')
              .textContent.replace(/[\u2060]/g, '')
              .replace(/\u00a0/g, ' '),
          ),
        );
        if (!x.path.every((k) => seen.includes(x.find[k] ?? c.checks[k].ok))) wrong.push(`${id} ${f}: ${seen}`);
        await twice(p, f);
        const end = await p.innerText('#trEnd'),
          s = await stored(p);
        if (
          !end.includes('Верно') ||
          s.best.easy[id][f] !== total(c, x.path) ||
          String(await outs(p)) !== `${total(c, x.path)},${x.path.length},0`
        )
          wrong.push(`${id} ${f}: ${await outs(p)}`);
      }
    ok('каждая причина находится по рекомендуемому пути', !wrong.length, wrong.slice(0, 4).join('; '));
  }

  /* ---------- the score ---------- */
  const leak = { id: 'ma', run: { f: 'leak', did: [], wrong: [] } };
  await p.evaluate(() => localStorage.clear());
  await put(p, leak);
  await p.tap('#trWork [data-hint]');
  ok('подсказка называет первую проверку пути', (await p.innerText('#trHint')).includes(CASES.ma.checks.disp.name));
  await p.tap('[data-check=disp]');
  ok('после проверки подсказка закрыта', !(await p.locator('#trHint').count()));
  await p.tap('[data-check=ai]');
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
    (await p.innerText('#trEnd')).includes('Угадано') && !(await stored(p)).best.easy.ma,
    JSON.stringify((await stored(p)).best),
  );
  await put(p, { ...leak, best: { easy: { ma: { leak: 20 } } } });
  for (const k of ['cab', 'loop', 'volt']) await p.tap(`[data-check=${k}]`);
  await twice(p, 'leak');
  ok('лучшее время не ухудшается', (await stored(p)).best.easy.ma.leak === 20);
  await p.tap('[data-list]');
  ok('к списку', (await p.locator('#trItems [data-id]:visible').count()) === Object.keys(CASES).length && !(await p.innerText('#trWork')));
  ok('счёт в списке', (await p.innerText('#trItems [data-id=ma]')).includes('Найдено 1 из 4, лучшее 20 мин'));

  /* ---------- the choice of a cause: first those not found, never the same twice ---------- */
  {
    const order = [];
    await put(p, {});
    await p.tap('#trItems [data-id=osc]');
    for (let i = 0; i < 12; i++) {
      const { f } = (await stored(p)).run;
      order.push(f);
      for (const k of CASES.osc.faults[f].path) await p.tap(`[data-check="${k}"]`);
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
  await p.tap('#train [data-lvl=hard]');
  ok(
    'без подсказок: лишние признаки, кнопки подсказки нет, счёт свой',
    (await p.innerText('#trWork')).includes(CASES.osc.noise[0]) &&
      !(await p.locator('[data-hint]').count()) &&
      (await p.textContent('#trItems [data-id=osc]')).includes('Найдено 0 из 4'),
  );
  await put(p, { ...leak, run: { f: 'leak', did: ['disp'], wrong: [], over: true } });
  await p.tap('[data-route]');
  ok('маршрут в «Диагностике»', (await p.innerText('#dgPick')) === SCN['ai-420'].name && (await p.isVisible('#dgFlow')));
  await p.goBack();
  ok('«Назад» возвращает в тренажёр', await p.isVisible('#trEnd'));

  /* ---------- memory ---------- */
  for (const v of [
    '{',
    '{"level":1,"id":"no","run":{"f":"x","did":["y"],"wrong":3},"best":{"easy":{"ma":{"no":5,"leak":"z"}}}}',
    '{"id":"ma","run":{"f":"leak","did":["no"],"wrong":[]}}',
  ]) {
    await put(p, v);
    ok(
      'испорченная запись не мешает',
      (await p.locator('#trItems [data-id]:visible').count()) === 6 && !(await p.innerText('#trItems')).includes('лучшее'),
    );
  }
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
        await put(w, { level: 'hard', id, run: { f, did: all ? Object.keys(c.checks) : [], wrong: all ? [other] : [] } });
        out.push(
          ...(await w.evaluate((id) => {
            const out = [],
              near = (a, b) => Math.abs(a - b) < 1.5;
            document.querySelector('#trWork details').open = true;
            document.getElementById('train').classList.add('picking');
            if (document.documentElement.scrollWidth > innerWidth) out.push(id + ' wide');
            for (const g of ['#trItems .choice', '.checks .choice', '.checks [data-fault]']) {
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
        ['ситуация', { level: 'easy', id: 'osc', run: { f: 'stick', did: ['zoom', 'd'], wrong: ['gain'] } }],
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
