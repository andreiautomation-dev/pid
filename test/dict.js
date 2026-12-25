/* Dictionary: the data, the search in three languages, the mnemonics of STL: node test/dict.js index.html axe.min.js */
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
const [TERMS, CMDS] = fs
  .readFileSync(path.join(__dirname, '../src/dict.txt'), 'utf8')
  .trim()
  .split('\n\n')
  .map((part) => part.split('\n').map((l) => l.split('|')));
/* "STL Mnemonic (S7-300, S7-400)" and "AWL Mnemonik (S7-300, S7-400)" of the TIA Portal help V21.1, the titles that differ */
const HELP =
  `U A, UN AN, U( A(, UN( AN(, SI SP, SV SE, SE SD, SA SF, ZV CU, ZR CD, TAR CAR, TAW CAW, TAD CAD, SPA JU, SPB JC, SPBN JCN, SPBB JCB,
  SPBNB JNB, SPBI JBI, SPBIN JNBI, SPO JO, SPS JOS, SPZ JZ, SPN JN, SPP JP, SPM JM, SPPZ JPZ, SPMZ JMZ, SPU JUO, SPL JL, AUF OPN, AUFDI OPNDI,
  TDB CDB, BEB BEC, BEA BEU, UW AW, UD AD`
    .split(',')
    .map((s) => s.trim());
/* What is typed, the term that stands first */
const CASES = [
  ['обрыв', 'обрыв провода'],
  ['ОБРЫВ ПРОВОДА', 'обрыв провода'],
  ['wire break', 'обрыв провода'],
  ['Drahtbruch', 'обрыв провода'],
  ['pump', 'насос'],
  ['Messumformer', 'измерительный преобразователь'],
  ['Störung', 'неисправность'],
  ['storung', 'неисправность'],
  ['stoerung', 'неисправность'],
  ['Prüfsumme', 'контрольная сумма'],
  ['pruefsumme', 'контрольная сумма'],
  ['schliesser', 'замыкающий контакт'],
  ['Öffner', 'размыкающий контакт'],
  ['счетчик', 'счётчик'],
  ['трёхпозиционный', 'трёхпозиционный регулятор'],
  ['трехпозиционный', 'трёхпозиционный регулятор'],
  ['высокий счетчик', null],
  ['клапан соленоид', 'электромагнитный клапан'],
  ['цифровой вход', 'дискретный вход'],
  ['DI', 'дискретный вход'],
  ['частотник', 'преобразователь частоты'],
  ['КЗ', 'защита от короткого замыкания'],
  ['SPS', 'ПЛК'],
  ['on delay', 'задержка включения'],
  ['on-delay', 'задержка включения'],
  ['  насос ', 'насос'],
  ['interrupt', 'прерывание'],
  ['alarm', 'аварийное сообщение (WinCC)'],
  ['(', null],
];
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));

  /* ---------- data ---------- */
  ok('в каждой строке термин на трёх языках', !TERMS.some((t) => t.length < 3 || t.length > 4 || t.some((x) => !x || x !== x.trim())));
  const twice = (l) => l.filter((x, i) => l.indexOf(x) !== i);
  ok('термины не повторяются', !twice(TERMS.map((t) => t[0])).length, twice(TERMS.map((t) => t[0])).join());
  ok('пары не повторяются', !twice(TERMS.map((t) => t[1] + '|' + t[2])).length, twice(TERMS.map((t) => t[1] + '|' + t[2])).join());
  const mixed = TERMS.filter((t) => /[А-Яа-яЁё]/.test(t[1] + t[2]) || /[äöüß]/.test(t[1]) || !/[А-Яа-яЁё]/.test(t[0]));
  ok('языки не перепутаны', !mixed.length, mixed.join(' / '));
  const pairs = CMDS.map((c) => c[0] + ' ' + c[1]);
  ok('команды AWL и STL как в справке', !HELP.filter((h) => !pairs.includes(h)).length, HELP.filter((h) => !pairs.includes(h)).join());
  ok(
    'в командах нет латиницы вместо кириллицы',
    CMDS.every((c) => c.length === 4 && /^[A-Z(]+$/.test(c[0] + c[1]) && /[а-яё]|^И/.test(c[2]) && !/[А-Яа-я]/.test(c[3])),
  );

  /* ---------- search ---------- */
  await p.goto(page);
  await p.tap('.tile[data-tab=dict]');
  const part = (x) => p.tap(`#dict [data-part=${x}]`);
  const names = () => p.$$eval('#dcTerms dt', (l) => l.map((e) => e.textContent));
  const cmds = () => p.$$eval('#dcStl tbody tr', (l) => l.map((e) => [...e.children].map((c) => c.textContent.replace(/\u00a0/g, ' '))));
  const type = (t) => p.fill('#dcFind', t);
  const all = await names();
  ok(
    'сначала все термины по алфавиту',
    all.length === TERMS.length && all.join() === [...all].sort((a, b) => a.localeCompare(b, 'ru')).join(),
  );
  ok(
    'под термином английский и немецкий',
    (await p.$eval('#dcTerms dl', (e) =>
      [...e.children].find((r) => r.firstChild.textContent === 'насос').innerText.replace(/\s+/g, ' '),
    )) === 'насос EN pump DE Pumpe',
  );
  for (const [typed, first] of CASES) {
    await type(typed);
    const got = await names();
    ok(
      `«${typed}»: ${first ?? 'нет'}`,
      first ? (await p.isVisible('#dcTerms')) && got[0] === first : !(await p.isVisible('#dcTerms')) || typed === '(',
      got.slice(0, 4).join(),
    );
  }
  await type('qqq');
  ok(
    'ничего не найдено',
    (await p.textContent('#dcSay')) === 'Ничего не найдено.' && !(await p.isVisible('#dcTerms')) && !(await p.isVisible('#dcStl')),
  );
  await type('');
  ok('пустой поиск возвращает всё', (await names()).length === TERMS.length && !(await p.textContent('#dcSay')));

  await part('stl');
  ok('все команды', (await cmds()).length === CMDS.length && !(await p.isVisible('#dcTerms')));
  await type('SE');
  ok(
    'SE: немецкая и английская рядом',
    (await cmds()).slice(0, 2).join() === 'SE,SD,таймер, задержка включения,SV,SE,таймер, продлённый импульс',
    (await cmds()).slice(0, 3).join(' / '),
  );
  await type('spb');
  ok('spb: сначала SPB', (await cmds())[0][1] === 'JC' && (await cmds()).length === 6, (await cmds()).join(' / '));
  await type('насос');
  ok('слово из терминов переключает вкладку', (await p.isVisible('#dcTerms')) && (await names())[0] === 'насос');
  await type('SPBNB');
  ok(
    'команда переключает вкладку',
    (await p.isVisible('#dcStl')) && (await cmds())[0].join() === 'SPBNB,JNB,переход при RLO = 0, RLO сохраняется в BR',
  );
  await part('terms');
  ok('касание вкладки её и оставляет', (await p.getAttribute('#dict [data-part=terms]', 'aria-pressed')) === 'true');

  /* ---------- a long list ---------- */
  await type('');
  await p.evaluate(() => scrollTo({ top: 9000, behavior: 'instant' }));
  const top = await p.evaluate(() => document.getElementById('dcBar').getBoundingClientRect().top);
  ok('поиск остаётся на виду', Math.abs(top) < 2, top);
  await type('мотор');
  await type('двигатель');
  ok('новый поиск показан с начала', (await p.evaluate(() => scrollY)) === 0 && (await names())[0] === 'двигатель');

  /* ---------- memory, reset, English ---------- */
  await part('stl');
  await type('SPB');
  await p.reload();
  await p.evaluate(() => window.pidApp.show('dict'));
  ok('вкладка и поиск запоминаются', (await p.isVisible('#dcStl')) && (await p.inputValue('#dcFind')) === 'SPB');
  await p.click('#menuBtn');
  await p.click('#reset');
  await Promise.all([p.waitForNavigation(), p.click('#reset')]);
  await p.evaluate(() => window.pidApp.show('dict'));
  ok('сброс возвращает исходное', (await p.isVisible('#dcTerms')) && (await p.inputValue('#dcFind')) === '');
  await p.goto(page.replace('index.html', 'en.html'));
  await p.evaluate(() => window.pidApp.show('dict'));
  await type('насос');
  ok(
    'английская страница: сначала английский',
    (await p.$eval('#dcTerms dl', (e) => e.firstChild.innerText.replace(/\s+/g, ' '))) === 'pump DE Pumpe RU насос',
  );
  await type('');
  const eng = await names();
  ok(
    'английские термины по алфавиту',
    eng.join() === [...eng].sort((a, b) => a.localeCompare(b, 'en')).join() && eng.length === TERMS.length,
  );
  await type('SPBN');
  ok('команды по-английски', (await cmds())[0].join() === 'SPBN,JCN,jump if RLO = 0', (await cmds())[0].join());
  await p.goto(page);
  await p.evaluate(() => window.pidApp.show('dict'));

  /* ---------- layout ---------- */
  await type('');
  for (const width of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const x of ['terms', 'stl']) {
      await part(x);
      const e = await p.evaluate(() => {
        const r = [];
        if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
        for (const e of document.querySelectorAll('#dict :is(button, dt, dd, th, td)'))
          if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) r.push('обрезано ' + e.textContent);
        const w = [...document.querySelectorAll('#dict .seg button')].map((b) => b.getBoundingClientRect().width.toFixed(1));
        if (new Set(w).size > 1) r.push('кнопки разные ' + w);
        return r;
      });
      out.push(...e.map((t) => x + ': ' + t));
    }
    ok(`${width} px: ровно, ничего не обрезано`, !out.length, out.slice(0, 5).join('; '));
  }
  if (axe) {
    await p.setViewportSize({ width: 360, height: 740 });
    await p.evaluate(axe);
    for (const ui of ['dark', 'light'])
      for (const x of ['terms', 'stl']) {
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        await part(x);
        const v = await p.evaluate(async () =>
          (await axe.run('#dict')).violations.map((v) => v.id + ': ' + v.nodes[0].target + ' ' + (v.nodes[0].any[0]?.message || '')),
        );
        ok(`axe, ${ui}, ${x}`, !v.length, v.join('; '));
      }
  }
  ok('без ошибок на странице', !errs.length, errs.join());
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
