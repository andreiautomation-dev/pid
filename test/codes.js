/* Error codes: every code of the documents has its row, all the ways to write a code: node test/codes.js index.html axe.min.js */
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
/* The codes as they stand in the tables of the TIA Portal help V21.1 and of the S7-300/400 manual, 2.1 */
const CODES = {
  s7: '0 1 2 4 8 10 11 12 20 25 27 80C3',
  ouc: `0000 0001 0003 7000 7001 7002 7003 7004 7005 7006 8085 8086 8087 8088 8089 8090 8091 809A 809B 809C 80A0 80A1 80A2 80A3 80A4 80A5 80A7
    80AA 80B1 80B2 80B3 80B4 80B5 80B6 80B7 80B8 80C3 80C4 80C5 80C6 80C7 80C8 80C9 80CE 80D0 80D1 80D2 80D3 80E0 80E1 80E2 80E3 80E4 80E5
    80E6 80E7 80E9 80EA 80EB 80EC 80ED 80EE 8722 873A 877F 8822 8824 8832 883A 887F 8922 8924 8932 893A 897F 8A3A`,
  rtu: `0000 80C8 80C9 80D1 80D2 80E0 80E1 80E2 80E3 80E4 8180 8181 8182 8183 8184 8185 8186 8187 8188 8189 818A 818B 818C 818D 8200 8280 8281
    8282 8380 8381 8382 8383 8384 8385 8386 8387 8388 8389 8428 8452 8453 8454 8455 8456 8828 8852 8853 8855 8856 8FFF`,
  tcp: `0000 0001 0003 7000 7001 7002 7003 7004 7005 7006 80A1 80B6 80BB 80C4 80C5 80C8 8187 8188 8189 818A 818B 818C 818D 8200 8380 8381 8382
    8383 8384 8385 8386 8387 8388 8389`,
  rec: `0000 7000 7001 7002 8081 8090 8091 8092 8093 8095 8096 80A0 80A1 80A2 80A3 80A4 80A7 80A8 80A9 80AA 80AF 80B0 80B1 80B2 80B3 80B4 80B5
    80B6 80B7 80B8 80B9 80BA 80BB 80BF 80C0 80C1 80C2 80C3 80C4 80C5 80C6 80C7 80C8 80CF 80D0 80EF 8100 8801 8823 8824 8832 883A 8901 8A00 8F00`,
  ret: `0000 8085 8090 8092 8093 80A0 80A1 80B0 80B1 80B2 80B3 80C0 80C1 80C2 80F1 8512 8712 8101 8222 8323 8424 8525 8626 8827 8128 8129 8230 8231
    8332 8334 8335 843A 843C 843E 8142 8143 8144 8145 817F`,
};
/* What is typed, the group, the codes that are left, words of the answer */
const CASES = [
  ['80C8', 'rtu', '80C8 80C8', /скорость, чётность/],
  ['16#80c8', 'rtu', '80C8 80C8', /скорость, чётность/],
  ['W#16#80C8', 'rtu', '80C8 80C8', /скорость, чётность/],
  [' 80 c8 ', 'rtu', '80C8 80C8', /скорость, чётность/],
  ['-32568', 'rtu', '80C8 80C8', /скорость, чётность/, '16#80C8'],
  ['−32568', 'rtu', '80C8 80C8', /скорость, чётность/, '16#80C8'],
  ['32968', 'rtu', '80C8 80C8', /скорость, чётность/, '16#80C8'],
  ['8182', 'rtu', '8182', /0 нет, 1 odd, 2 even/],
  ['8381', 'tcp', '8381', /исключение 01/],
  ['80A3', 'ouc', '80A3 80A3 80A3', /T_DIAG/],
  ['80E', 'tcp', '', /./],
  ['4', 's7', '416#0004', /указател/],
  ['16#0014', 's7', '2016#0014', /Слишком много/],
  ['14', 's7', '2016#0014', /Слишком много/],
  ['19', 's7', '2516#0019', /Связь началась/],
  ['20', 's7', '2016#0014', /Слишком много/],
  ['B', 's7', '1116#000B', /прежнее ещё выполняется/],
  ['80C3', 's7', '80C3', /Слишком много/],
  ['DE80B000', 'rec', '80B0', /INDEX/],
  ['DW#16#DF80_B600', 'rec', '80B6', /отказало/],
  ['C080A301', 'rec', '80A3', /недоступно/],
  ['-561991936', 'rec', '80AA–80AF', /изготовителя/, '16#80AF'],
  ['80AC', 'rec', '80AA–80AF', /изготовителя/],
  ['80E5', 'rec', '80Dx, 80Ex', /изготовителя/],
  ['8722', 'ret', '808x, 80Fx, 85xy, 87xy|8x22', /Номер параметра: 7/],
  ['80С8', 'rtu', '80C8 80C8', /скорость, чётность/] /* the Russian С */,
  ['80ВА', 'rec', '80BA 80BA', /primary AR.*изготовителя/],
  ['80B7', 'ouc', '80B7 80B7', /T selector.*block_length/],
  ['8823', 'rec', '8xyy|8x23', /TINFO.*Номер параметра: 8.*область приёма/],
  ['8A3A', 'ret', '8x3A', /не загружен.*Номер параметра: 10/],
  ['8C24', 'ret', '8x24', /Номер параметра: 12/],
];
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=codes]');
  const pick = (set) => p.tap(`#codes .choices:not(#ecElse) [data-set=${set}]`);
  const rows = () => p.$$eval('#ecList li', (l) => l.map((e) => [e.querySelector('b').textContent, e.querySelector('div').innerText]));
  const say = () => p.textContent('#ecSay');
  const others = () => p.$$eval('#ecElse:not([hidden]) button', (l) => l.map((e) => e.dataset.set).join());

  ok('сначала вся таблица PUT и GET', (await rows()).length === 12 && !(await say()) && !(await others()));
  for (const set in CODES) {
    await pick(set);
    const list = CODES[set].split(/\s+/),
      none = [];
    for (const c of list) {
      await p.fill('#ecCode', c);
      if (!(await rows()).length) none.push(c);
    }
    ok(`${set}: у каждого кода из документов есть строка (${list.length})`, !none.length, none.join());
    await p.fill('#ecCode', '');
    const all = await rows();
    ok(
      `${set}: в таблице нет пустых и одинаковых строк (${all.length})`,
      new Set(all.map(String)).size === all.length && all.every(([, t]) => t.length > 9),
    );
  }
  for (const [typed, set, codes, words, hint = ''] of CASES) {
    await pick(set);
    await p.fill('#ecCode', typed);
    const r = await rows(),
      left = r.map(([c]) => c),
      want = codes.includes('|') ? codes.split('|') : /[–,]/.test(codes) ? [codes] : codes.split(' ').filter(Boolean);
    ok(
      `${typed.trim()} в группе ${set}`,
      left.join('|') === want.join('|') &&
        (!want.length || (words.test(r.map(([, t]) => t.replace(/\s+/g, ' ')).join(' ')) && (await say()) === hint)),
      left.join('|') + ' ' + (await say()),
    );
  }
  await pick('rtu');
  await p.fill('#ecCode', '80');
  ok(
    'начало кода: все, что так начинаются',
    (await rows()).every(([c]) => c.startsWith('80')) && (await rows()).length === 10,
    (await rows()).length,
  );
  await pick('ret');
  ok(
    '80 не попадает на общие коды: параметра 0 нет',
    (await rows()).every(([c]) => c[1] === '0'),
  );
  await p.fill('#ecCode', '-3');
  ok('число со знаком ещё не дописано: вся таблица', (await rows()).length === 34, (await rows()).length);

  await pick('s7');
  await p.fill('#ecCode', '80A1');
  ok(
    'кода нет в группе: показано, где он есть',
    /Он есть здесь/.test(await say()) && (await others()) === 'ouc,tcp,rec,ret',
    await others(),
  );
  await p.tap('#ecElse [data-set=tcp]');
  ok(
    'переход в другую группу с тем же кодом',
    (await p.getAttribute('#codes [data-set=tcp]', 'aria-pressed')) === 'true' && (await rows())[0][0] === '80A1' && !(await others()),
  );
  await p.fill('#ecCode', '20');
  ok('20 не из Modbus TCP: это PUT и GET', (await others()) === 's7', await others());
  for (const t of ['9999', 'кот', '<b>', '80C8F', '123456789012']) {
    await p.fill('#ecCode', t);
    const r = await rows();
    ok(`«${t}»: нет такого кода`, !r.length && /нет/.test(await say()) && (await p.isHidden('#ecCard')), r.length + (await say()));
  }

  await pick('rec');
  await p.fill('#ecCode', '80B0');
  await p.reload();
  ok('после перезагрузки те же группа и код', (await rows()).length === 1 && (await p.inputValue('#ecCode')) === '80B0');
  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  await p.evaluate(() => window.pidApp.show('codes'));
  ok('сброс возвращает исходное', (await rows()).length === 12 && (await p.inputValue('#ecCode')) === '');
  for (const s of ['{"set":"zz","code":7}', 'null', '5', '{']) {
    await p.evaluate((s) => localStorage.setItem('pid-codes', s), s);
    await p.reload();
    ok(`испорченная запись ${s}`, (await p.isVisible('#ecCode')) && !errs.length, errs.join());
  }
  await p.fill('#ecCode', '');

  for (const width of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const [set, code] of [...Object.keys(CODES).map((s) => [s, '']), ['s7', '80A1'], ['ret', '8722']]) {
      await pick(set);
      await p.fill('#ecCode', code);
      const e = await p.evaluate(() => {
        const r = [];
        if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
        for (const e of document.querySelectorAll('#codes :is(button, b, small, input, p, li)'))
          if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
            r.push('обрезано ' + e.textContent);
        for (const e of document.querySelectorAll('#codes button b')) {
          const q = e.getBoundingClientRect(),
            w = e.parentNode.getBoundingClientRect();
          if (q.width && (q.left < w.left || q.right > w.right)) r.push('не помещается ' + e.textContent);
        }
        const size = (e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height].map((x) => x.toFixed(1)).join('×');
        for (const g of document.querySelectorAll('#codes .choices:not([hidden])'))
          if (new Set([...g.children].map(size)).size > 1) r.push('разные кнопки ' + [...g.children].map(size));
        const left = [...document.querySelectorAll('#ecList li div')].map((e) => e.getBoundingClientRect().left.toFixed(1));
        if (new Set(left).size > 1) r.push('столбец не ровный');
        return r;
      });
      out.push(...e.map((x) => set + ': ' + x));
    }
    ok(`${width} px: ровно, ничего не обрезано`, !out.length, out.slice(0, 5).join('; '));
  }
  if (axe) {
    await p.setViewportSize({ width: 360, height: 740 });
    await p.evaluate(axe);
    for (const ui of ['dark', 'light'])
      for (const [set, code] of [
        ['ouc', ''],
        ['s7', '80A1'],
      ]) {
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        await pick(set);
        await p.fill('#ecCode', code);
        const v = await p.evaluate(async () =>
          (await axe.run('#codes')).violations.map((v) => v.id + ': ' + v.nodes[0].target + ' ' + (v.nodes[0].any[0]?.message || '')),
        );
        ok(`axe, ${ui}, ${set} ${code}`, !v.length, v.join('; '));
      }
  }
  ok('без ошибок на странице', !errs.length, errs.join());
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
