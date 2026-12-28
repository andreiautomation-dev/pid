/* Instructions and organization blocks: the data against the help, groups, search, memory, layout: node test/cmd.js index.html axe.min.js */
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
/* Topics of the TIA Portal help V21.1: instructions of a language, SCL has 148 of them and 14 kinds of operators */
const HELP = { L: 199, F: 199, S: 162, A: 269, ext: 227 };
/* Titles of the help: what is typed, the CPUs */
const CPUS = [
  ['TON', '300/400, 1200, 1500'],
  ['TONR', '1200, 1500'],
  ['S_ODT', '300/400, 1500'],
  ['PID_Compact', '1200, 1500'],
  ['CONT_C', '300/400, 1500'],
  ['T_COMP', '300/400, 1200 G2, 1500'],
  ['PUT', '300/400, 1200, 1500'],
  ['OPC_UA_Connect', '1200 G2, 1500'],
  ['CTRL_PWM', '1200, кроме G2'],
  ['ALARM_8P', '400'],
  ['MC_Power_PTO', '1200 G2'],
  ['CompType', '1500'],
  ['GET_S', '300'],
];
/* What the CPU does without the OB. "Organization blocks" and "Events and OBs" of the help, the S7-400H manual */
const STOP = 'Без OB: STOP',
  RUN = 'Без OB: RUN';
const OBS = {
  's7-300/400': {
    80: STOP,
    81: RUN,
    82: STOP,
    83: STOP,
    84: RUN,
    85: STOP,
    86: STOP,
    87: 'Без OB: S7-300 STOP, S7-400 RUN',
    88: STOP,
    121: STOP,
    122: STOP,
    100: '',
  },
  's7-1200': { 80: 'Без OB: STOP с версии V4.0', 82: RUN, 83: RUN, 86: RUN },
  's7-1500': { 55: RUN, 70: RUN, 72: RUN, 80: STOP, 82: RUN, 83: RUN, 86: RUN, 121: STOP, 122: RUN },
};
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));

  /* ---------- data ---------- */
  const rows = fs
    .readFileSync(path.join(__dirname, '../src/cmd.txt'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => l.split('\t'));
  let part = '';
  const wrong = [];
  for (const r of rows) {
    if (r[0][0] === '@') part = r[0];
    else if (r[0][0] === '#') r.length === 3 || wrong.push(r);
    else if (part === '@ob') [4, 6].includes(r.length) || wrong.push(r);
    else (r.length === 5 && /^3?4?2?g?5?$/.test(r[2]) && r[2] && (part === '@lang') === /^[LFSA]+$/.test(r[1])) || wrong.push(r);
    if (/[А-Яа-я]/.test(r.at(-1)) || r.some((x, i) => !x && !(part === '@ob' && i === 1) && !(part !== '@lang' && i === 1))) wrong.push(r);
  }
  ok('строки данных полные', !wrong.length, wrong.join(' / '));

  await p.goto(page);
  await p.tap('.tile[data-tab=book]');
  await p.tap('.tile[data-tab=cmd]');
  const lang = (x) => p.tap(`#cmd [data-lang=${x}]`),
    blk = (x) => p.tap(`#cmd [data-blk=${x}]`),
    type = (t) => p.fill('#cmFind', t),
    list = () => p.$$eval('#cmList li', (l) => l.map((e) => [...e.children].map((c) => c.textContent))),
    groups = () => p.$$eval('#cmGroups button', (l) => l.map((e) => e.textContent)),
    count = async () => {
      let n = 0;
      for (let i = 1; i <= (await groups()).length; i++) {
        await p.tap(`#cmGroups button:nth-child(${i})`);
        n += (await list()).length;
      }
      return n;
    };
  for (const x of 'LFSA') {
    await lang(x);
    const n = await count();
    ok(`${x}: столько команд, сколько в справке`, n === HELP[x], n);
  }
  await lang('B');
  await blk('ext');
  const n = await count();
  ok('Extended instructions: столько, сколько в справке', n === HELP.ext, n);
  await lang('A');
  ok('STL: сказано, что S7-1200 его не поддерживает', await p.isVisible('#cmStl'));
  ok('STL: S7-1200 не назван', !(await list()).some((r) => r[1].includes('1200')));
  await lang('L');
  ok('LAD: строки о STL нет', !(await p.isVisible('#cmStl')));

  /* ---------- search ---------- */
  for (const [name, cpus] of CPUS) {
    await type(name);
    const r = await list();
    ok(`${name}: ${cpus}`, r[0]?.[0] === name && r[0][1] === cpus, r[0]);
  }
  ok('кнопки языков при поиске скрыты', !(await p.isVisible('#cmPick')));
  await type('move');
  ok('MOVE первым, рядом языки', (await list())[0].join() === 'MOVE,300/400, 1200, 1500,Скопировать значение,LAD, FBD', (await list())[0]);
  await type('счётчик моточасов');
  ok(
    'поиск по описанию',
    (await list()).some((r) => r[0] === 'RTM'),
  );
  await type('счетчик МОТОЧАСОВ');
  ok(
    'ё и е, большие буквы',
    (await list()).some((r) => r[0] === 'RTM'),
  );
  await type('qqq');
  ok('ничего не найдено', (await p.textContent('#cmSay')) === 'Ничего не найдено.' && !(await p.isVisible('#cmCard')));
  await type('ob 82');
  ok('OB 82: три семейства', (await list()).filter((r) => r[0] === 'OB 82').length === 3);
  await type('');
  ok('пустой поиск возвращает кнопки', await p.isVisible('#cmPick'));

  /* ---------- organization blocks ---------- */
  await lang('O');
  for (const [i, cpu] of Object.keys(OBS).entries()) {
    await p.tap(`#cmGroups button:nth-child(${i + 1})`);
    const r = await list();
    for (const [ob, say] of Object.entries(OBS[cpu])) {
      const row = r.find((x) => x[0] === 'OB ' + ob),
        got = row && (row[1].startsWith('Без') ? row[1] : '');
      ok(`${cpu}, OB ${ob}: ${say || 'без отметки'}`, got === say, row);
    }
    if (!i)
      ok('прерывания без OB вызывают OB 85', r.filter((x) => x[1] === 'Без OB: OB 85').length === 10 && (await p.isVisible('#cmOb85')));
    if (i === 1) ok('S7-1200: OB 121 и 122 нет, сказано почему', !r.some((x) => /12[12]/.test(x[0])) && (await p.isVisible('#cmOb12')));
  }

  /* ---------- memory, reset, English ---------- */
  await lang('B');
  await blk('tech');
  await p.tap('#cmGroups button:nth-child(3)');
  await p.reload();
  await p.evaluate(() => window.pidApp.show('cmd'));
  ok('выбор запоминается', (await list())[0][0] === 'MC_Power', (await list())[0]);
  await p.click('#menuBtn');
  await p.click('#reset');
  await Promise.all([p.waitForNavigation(), p.click('#reset')]);
  await p.evaluate(() => window.pidApp.show('cmd'));
  ok(
    'сброс возвращает исходное',
    (await p.getAttribute('#cmd [data-lang=L]', 'aria-pressed')) === 'true' && (await list())[0][0] === '-| |-',
  );
  await p.goto(page.replace('index.html', 'en.html'));
  await p.evaluate(() => window.pidApp.show('cmd'));
  await type('TON');
  ok(
    'английская страница',
    (await list())[0][2] === 'Generate on-delay' && !/[А-Яа-я]/.test(await p.textContent('#cmd')),
    (await list())[0],
  );
  await type('');
  await p.goto(page);
  await p.evaluate(() => window.pidApp.show('cmd'));

  /* ---------- layout ---------- */
  for (const width of [320, 360, 393, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const x of 'LFSABO')
      for (const y of x === 'B' ? ['ext', 'tech', 'com'] : ['']) {
        await lang(x);
        if (y) await blk(y);
        out.push(
          ...(await p.evaluate(() => {
            const r = [],
              shown = [...document.querySelectorAll('#cmPick button')].filter((e) => e.offsetParent);
            if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
            for (const e of shown) if (e.scrollWidth > e.clientWidth) r.push(e.textContent + ' не помещается');
            const h = new Set([...document.querySelectorAll('#cmGroups button')].map((e) => Math.round(e.getBoundingClientRect().height)));
            if (h.size > 1) r.push('высота кнопок ' + [...h]);
            return r;
          })),
        );
      }
    ok(`вид ${width} px`, !out.length, out.join());
  }
  await p.setViewportSize({ width: 360, height: 740 });
  await type('ob');
  await p.evaluate(() => scrollTo({ top: 3000, behavior: 'instant' }));
  const top = await p.evaluate(() => document.getElementById('cmBar').getBoundingClientRect().top);
  ok('поиск остаётся на виду под шапкой', Math.abs(top - 49) < 2, top);
  await p.evaluate(axe);
  for (const light of [false, true]) {
    await p.evaluate((l) => (document.documentElement.dataset.ui = l ? 'light' : 'dark'), light);
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
    ok(
      'axe ' + (light ? 'светлая' : 'тёмная'),
      !r.violations.length,
      r.violations.map((x) => x.id + ' ' + x.nodes[0].html.slice(0, 120)).join(' | '),
    );
  }
  ok('нет ошибок страницы', !errs.length, errs.join());
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
