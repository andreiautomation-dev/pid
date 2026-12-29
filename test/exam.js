/* Test of the trainer: the choice of questions, no hints, the statistics, memory, layout.
   node test/exam.js index.html axe.min.js */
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
const topics = ['data', 'sig', 'pwr', 'cpu', 'net', 'loop', 'drv', 'red', 'pcs', 'map']
  .map((t) => fs.readFileSync(path.join(__dirname, `../src/train_${t}.js`), 'utf8'))
  .join('\n');
const { QUIZ } = new Function(fs.readFileSync(path.join(__dirname, '../src/quiz_data.js'), 'utf8') + 'return { QUIZ }')();
const { TOPICS, CASES, MAPS } = new Function(topics + 'return { TOPICS, CASES, MAPS }')();

(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    errs = [];
  const open = async (width = 393, height = 851) => {
    const p = await (await b.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: true })).newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(page + '#exam');
    return p;
  };
  const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('pid-exam')));
  const put = async (p, v) => {
    await p.evaluate((v) => localStorage.setItem('pid-exam', v), typeof v === 'string' ? v : JSON.stringify(v));
    await p.reload();
  };
  const outs = async (p) => (await p.$$eval('#exWork .outs output', (l) => l.map((e) => e.textContent))).join();
  const twice = async (p, what) => {
    await p.tap('#exWork ' + what);
    await p.tap('#exWork ' + what);
  };
  const make = async (p, id, k) => {
    await p.tap(`#exWork [data-at="${MAPS[id].findIndex((x) => x[2].split(' ').includes(k))}"]`);
    await p.tap(`#exWork [data-check="${k}"]`);
  };
  const run = (f, more) => ({ f, did: [], wrong: [], log: [], at: 0, over: false, ...more });
  const p = await open();

  /* ---------- the choice ---------- */
  ok('три вкладки', (await p.$$eval('.tabs:not([hidden]) a', (l) => l.map((e) => e.textContent))).join() === 'Тренировка,Тест,Измерения');
  ok('название раздела общее', (await p.textContent('#where')) === 'Тренажёр');
  ok(
    'сначала 10 вопросов, выбора подсказок нет',
    (await p.$$eval('#exSet [aria-pressed=true]', (l) => l.map((e) => e.textContent))).join() === '10' &&
      !/подсказ/i.test(await p.textContent('#exam')),
  );
  for (const n of [5, 10, 25, 50]) {
    const drawn = [];
    for (let i = 0; i < 5; i++) {
      await put(p, {});
      await p.tap(`[data-n="${n}"]`);
      await p.tap('[data-start]');
      const { list } = await stored(p),
        cases = list.filter((q) => q.id),
        asked = list.filter((q) => q.topic),
        even = (per) => Math.max(...per) - Math.min(...per) < 2;
      if (list.length !== n || new Set(list.map((q) => q.id || q.topic + q.k)).size !== n) drawn.push('repeats');
      if (asked.length !== Math.ceil(n / 2)) drawn.push('halves ' + asked.length);
      if (!cases.every((q) => CASES[q.id].faults[q.run.f])) drawn.push('causes');
      if (!even(Object.keys(TOPICS).map((t) => cases.filter((q) => CASES[q.id].topic === t).length))) drawn.push('topics of cases');
      if (!even(Object.keys(QUIZ).map((t) => asked.filter((q) => q.topic === t).length))) drawn.push('topics of questions');
    }
    ok(`${n} вопросов: без повторов, темы поровну`, !drawn.length, drawn.join('; '));
  }

  /* ---------- no hints: one answer leads on, no word about it before the end ---------- */
  const five = ['ma', 'psu', 'osc', 'drev', 'ylink'],
    list = five.map((id) => ({ id, run: run(Object.keys(CASES[id].faults)[0]) }));
  list[0].run.f = 'leak';
  await put(p, { n: 5, list, i: 0 });
  const text = () => p.innerText('#exWork');
  ok('без подсказок нет теории и счёта ошибок', !(await text()).includes('Теория') && (await outs(p)) === '0,0');
  await make(p, 'ma', 'ai');
  ok('об опасном действии не сказано', !(await p.locator('#exWork :is(.risk, .bad)').count()) && (await outs(p)) === '40,1', await outs(p));
  await p.reload();
  await make(p, 'ma', 'cab');
  await twice(p, '[data-fault=leak]');
  ok(
    'после ответа сразу следующий вопрос',
    (await text()).includes('2/5') && !/Верно|Угадано/.test(await text()) && (await p.evaluate(() => scrollY)) === 0,
  );
  const [, wrong] = Object.keys(CASES.psu.faults);
  await twice(p, `[data-fault=${wrong}]`);
  ok('после неверного тоже', (await text()).includes('3/5') && !/Неверно|Нет, причина/.test(await text()));
  await twice(p, `[data-fault=${list[2].run.f}]`);
  const { path: way } = CASES.drev.faults[list[3].run.f];
  for (const k of way) await make(p, 'drev', k);
  await twice(p, `[data-fault=${list[3].run.f}]`);
  await twice(p, '[data-stop]');
  /* ma: the replaced module costs 10 or nothing, psu wrong, osc a guess, drev found, ylink not answered */
  const heads = await p.$$eval('#exWork .acc .pill', (l) => l.map((e) => e.textContent));
  ok('разбор каждого вопроса', heads.join() === 'Верно,Неверно,Угадано,Верно,Нет ответа', heads.join());
  const small = await p.$$eval('#exWork .acc small', (l) => l.map((e) => +e.textContent)),
    all = [...(await p.$$eval('#exWork .outs output', (l) => l.map((e) => e.textContent)))],
    min = ['ai', 'cab'].reduce((n, k) => n + CASES.ma.checks[k].min, 0) + way.reduce((n, k) => n + CASES.drev.checks[k].min, 0),
    risky = way.filter((k) => CASES.drev.checks[k].risk).length;
  ok('очки: неверный, угаданный и без ответа дают 0', small[0] > 0 && !small[1] && !small[2] && small[3] > 0 && !small[4], small.join());
  ok(
    'статистика: найдено, средний счёт, время, проверки, ошибки',
    all.join() === ['2/5', Math.round((small[0] + small[3]) / 5), min, 2 + way.length, 2 + risky].join(),
    all.join(),
  );
  const grade = () => p.$eval('.grade', (e) => e.className + ' ' + e.innerText.replace(/\s+/g, ' '));
  ok('не сдан: выделено', (await grade()) === 'grade bad Тест не сдан Нужно 80 %, верно 40 %', await grade());
  const rows = await p.$$eval('.stat tbody tr', (l) => l.map((r) => [...r.children].map((c) => c.textContent)));
  ok(
    'по темам: сумма сходится',
    rows.length === new Set(five.map((id) => CASES[id].topic)).size &&
      rows.reduce((n, r) => n + +r[1].split('/')[0], 0) === 2 &&
      rows.reduce((n, r) => n + +r[1].split('/')[1], 0) === 5,
    JSON.stringify(rows),
  );
  ok(
    'в разборе есть ответ и причина',
    (await p.textContent('#exWork .acc:nth-of-type(2)')).includes(CASES.psu.faults[wrong].name.slice(0, 5)),
  );
  await p.reload();
  ok('результат остаётся после перезапуска', (await outs(p)) === all.join());
  ok('счёт тренировки не меняется', !(await p.evaluate(() => (localStorage.getItem('pid-train') || '').includes('leak'))));
  await p.tap('[data-new]');
  ok(
    'новый тест: выбор на месте',
    (await p.isVisible('#exSet')) && !(await text()) && (await p.getAttribute('[data-n="5"]', 'aria-pressed')) === 'true',
  );

  /* ---------- passed from 80 % on; a guess is not found ---------- */
  for (const [n, of, word] of [
    [4, 5, 'сдан'],
    [3, 5, 'не сдан'],
    [8, 10, 'сдан'],
    [7, 10, 'не сдан'],
    [20, 25, 'сдан'],
    [19, 25, 'не сдан'],
    [40, 50, 'сдан'],
    [39, 50, 'не сдан'],
  ]) {
    const done = (i) => run('leak', { over: true, ...(i < n && { did: ['cab'], log: ['cab'] }) });
    await put(p, { n: 5, list: Array.from({ length: of }, (_, i) => ({ id: 'ma', run: done(i) })), i: of });
    ok(`${n} из ${of}: ${word}`, (await grade()).includes('Тест ' + word), await grade());
  }

  /* ---------- the general questions: the numbers are worked out here once more ---------- */
  const questions = Object.values(QUIZ).flat(),
    asked = questions.map((q) => q[0]);
  ok('вопросов не меньше 100, без повторов', questions.length >= 100 && new Set(asked).size === asked.length, questions.length);
  ok(
    'у каждого четыре разных ответа и объяснение',
    questions.every(([, l, why]) => l.length === 4 && new Set(l).size === 4 && why),
  );
  const near = [];
  for (const [part, x] of [
    ['Сигнал 12 мА', ((12 - 4) / 16) * 100],
    ['столб воды', Math.round(1e5 / 9810)],
    ['погрешность 0,5 %', (10 * 0.5) / 100],
    ['Манометр показывает 3 бар', Math.round(3 + 1.01325)],
    ['Нагрузка 120 Вт', 120 / 24],
    ['480 Ом', (24 / 480) * 1000],
    ['по 500 Ом', 1 / (1 / 500 + 1 / 500)],
    ['2,3 кВт', 2300 / 230],
    ['Между фазами 400', Math.round(400 / 3 ** 0.5 / 10) * 10],
    ['датчику нужно 10,5', Math.floor(13.5 / 0.022 / 10) * 10],
    ['16#FF', 0xff],
    ['7 / 2', Math.trunc(7 / 2)],
    ['17 MOD 5', 17 % 5],
    ['255.255.255.0?', 2 ** 8 - 2],
    ['Proportional Band', 100 / 50],
    ['Объект первого порядка', Math.round((1 - Math.exp(-1)) * 100)],
    ['Kv клапана 10', 10 * 4 ** 0.5],
    ['4 полюсами', (60 * 50) / 2],
    ['центробежного насоса', 2 ** 3],
    ['cos φ = 0,8', 10 / 0.8],
    ['1,5 кВт', Math.round(((1500 / ((2 * Math.PI * 1500) / 60)) * 10) / 5) / 2],
  ]) {
    const found = questions.filter(([q]) => q.includes(part)),
      got = +/\d+(?:,\d+)?/.exec(found[0]?.[1][0])?.[0].replace(',', '.');
    if (found.length !== 1 || got !== x) near.push(`${part}: ${got}, ${x}`);
  }
  ok('числовые ответы пересчитаны', !near.length, near.join('; '));
  const ask = (topic, k, more) => ({ topic, k, order: [2, 0, 3, 1], ...more });
  await put(p, { n: 5, list: [ask('cpu', 0), ask('net', 0), ask('sig', 0, { pick: 0, over: true }), ask('safe', 0)], i: 0 });
  ok(
    'четыре ответа в своём порядке, без выбора ответить нельзя',
    (await p.$$eval('#exWork [data-pick]', (l) => l.map((e) => e.textContent))).join() === '32,16,64,8' &&
      (await p.isDisabled('[data-answer]')),
  );
  await p.tap('[data-pick="2"]');
  await p.tap('[data-pick="0"]');
  ok(
    'выбор можно поменять',
    (await p.$$eval('#exWork [data-pick][aria-pressed=true]', (l) => l.map((e) => e.textContent))).join() === '16',
  );
  await p.reload();
  await p.tap('[data-answer]');
  ok('после ответа следующий вопрос, верно ли, не сказано', (await text()).includes('2/4') && !/Верно|Неверно/.test(await text()));
  await p.tap('[data-pick="3"]');
  await p.tap('[data-answer]');
  await twice(p, '[data-stop]');
  const words = await p.$$eval('#exWork .acc .pill', (l) => l.map((e) => e.textContent));
  ok('разбор вопросов', words.join() === 'Верно,Неверно,Верно,Нет ответа', words.join());
  ok('статистика вопросов', (await outs(p)) === '2/4,50,0,0,1', await outs(p));
  const wrongOne = await p.textContent('#exWork .acc:nth-of-type(2)');
  ok('виден свой ответ и правильный', wrongOne.includes('128') && wrongOne.includes('Правильный ответ254'), wrongOne);

  /* ---------- a test begun in 1.55 with hints goes on without them ---------- */
  await put(p, { n: 5, hints: true, list: list.slice(0, 2), i: 0 });
  ok('начатый с подсказками тест идёт без них', !(await text()).includes('Теория') && (await text()).includes('1/2'));
  await twice(p, '[data-fault=scale]');
  ok('неверный ответ ведёт дальше', (await text()).includes('2/2') && !(await text()).includes('Нет, причина'));

  await put(p, { n: 5, hints: true, list: list.map((q, i) => ({ id: q.id, run: run(q.run.f, { over: !i }) })), i: 0 });
  ok('разбор, на котором остановилась 1.55, пропущен', (await text()).includes('2/5'));

  /* ---------- memory ---------- */
  for (const v of [
    '{',
    '{"n":7,"list":[{"id":"no","run":{"f":"x"}}],"i":0}',
    '{"list":[{"id":"ma","run":null}],"i":4}',
    '{"list":3}',
    '{"list":[{"topic":"cpu","k":999,"order":[0,1,2,3]}],"i":0}',
    '{"list":[{"topic":"cpu","k":0,"order":[0,1,1,3]}],"i":0}',
  ]) {
    await put(p, v);
    ok('испорченная запись не мешает', (await p.isVisible('#exSet')) && !(await text()));
  }
  await put(p, { n: 5, list, i: 0 });
  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  ok('сброс', !(await stored(p)).list.length && (await stored(p)).n === 10);

  /* ---------- layout and accessibility: the longest names stand in the statistics too ---------- */
  const every = Object.entries(QUIZ)
    .flatMap(([topic, l]) => l.map((_, k) => ask(topic, k, { pick: k % 4, over: true })))
    .concat(
      Object.keys(CASES).map((id) => {
        const [f, other] = Object.keys(CASES[id].faults);
        return { id, run: run(f, { over: true, missed: other }) };
      }),
    );
  for (const width of [320, 360, 393, 412, 1280]) {
    const w = await open(width),
      out = [];
    for (const [name, v] of [
      ['выбор', {}],
      ['вопрос', { list, i: 1 }],
      ['общий вопрос', { list: [ask('sig', 5, { pick: 0 })], i: 0 }],
      ['статистика', { list: every, i: every.length }],
    ]) {
      await put(w, v);
      if (name === 'статистика') await w.$$eval('#exWork .acc', (l) => l.slice(0, 3).forEach((e) => (e.open = true)));
      out.push(
        ...(await w.evaluate((name) => {
          const out = [],
            wide = (e) => Math.round(e.getBoundingClientRect().width);
          if (document.documentElement.scrollWidth > innerWidth) out.push(name + ' wide');
          for (const g of document.querySelectorAll('#exam .seg'))
            if (new Set([...g.children].map(wide)).size > 2 || new Set([...g.children].map((e) => e.offsetHeight)).size > 1)
              out.push(name + ' uneven');
          for (const e of document.querySelectorAll('#exam :is(b, p, span, li, th, td, button, output)'))
            if (e.offsetWidth && !e.matches('.place') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
              out.push(`${name} cut ${e.textContent.slice(0, 30)}`);
          return out;
        }, name)),
      );
      if (axe && width === 360) {
        await w.evaluate(axe);
        for (const ui of ['dark', 'light']) {
          await w.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
          const r = await w.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
          ok(`axe, ${name}, ${ui}`, !r.violations.length, r.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
        }
      }
    }
    ok(`ничего не выходит за край, ${width} px`, !out.length, [...new Set(out)].slice(0, 8).join('; '));
    await w.context().close();
  }
  ok('ошибок на странице нет', !errs.length, errs.slice(0, 3).join('; '));
  await b.close();
  console.log(bad ? `НЕ ПРОШЛО: ${bad}` : 'ВСЕ ПРОВЕРКИ ПРОШЛИ');
  process.exit(bad ? 1 : 0);
})();
