/* Networks: the telegrams of the ET 200M manual, names, watchdog: node test/nets.js index.html axe.min.js */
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
/* bytes, verdict, "code text" of the lines that must be there (parts of them), codes that must not */
const DP = [
  /* ET 200M, table 8-1: the example of a complete frame with a hardware interrupt */
  [
    '00 0C 00 05 80 1E 43 00 00 07 82 00 00 00 00 00 08 02 02 20 00 67 01 0D',
    'Ошибок нет',
    [
      '1.2 StatusFromSlave',
      '1.3 WatchdogOn',
      '3 Адрес мастера: 5',
      '4–5 Тип slave: 801E, IM 153-2',
      '6–8 По модулям ошибок нет',
      '9–15 Состояние модулей: все исправны',
      '16–23 Hardware interrupt, слот 2',
    ],
  ],
  /* 2.1.8, SM 321: byte 7 bit 3 is slot 4, the channel block says 3 = slot 4, error 1 */
  [
    '080C0002801E430800078200004000008340 21',
    'Есть ошибка',
    ['0.3 ExtDiagMessage', '6–8 Ошибка в слотах: 4', '9–15 Слот 4: неисправен', '16–18 Слот 4, канал 0, вход: короткое замыкание'],
  ],
  /* 2.1.8, SM 322: slot 5, channel 0 */
  ['08 0C 00 02 80 1E 43 10 00 84 80 21', 'Есть ошибка', ['6–8 Ошибка в слотах: 5', '9–11 Слот 5, канал 0, выход: короткое замыкание']],
  /* Module status, figure 9-5: byte 13 slot 4, byte 14 slots 5 to 8, byte 15 slots 9 to 11 */
  [
    '08 0C 00 02 80 1E 07 82 00 00 C0 81 24',
    'Есть ошибка',
    ['6–12 Слот 4: модуля нет. Слот 5: неисправен. Слот 8: не тот модуль. Слот 10: неисправен. Слот 11: не тот модуль'],
  ],
  ['08 0C 00 02 80 1E 43 FA 07', 'Есть ошибка', ['6–8 Ошибка в слотах: 2, 4, 5, 6, 7, 8, 9, 10, 11']],
  [
    '08 0C 00 02 80 1E 85 47 A6 85 C1 E7',
    'Есть ошибка',
    ['6–8 Слот 6, канал 7, вход: обрыв провода', '9–11 Слот 6, канал 1, вход и выход: значение выше диапазона'],
  ],
  /* Diagnostic interrupt, figures 9-8 and 9-9 */
  [
    '08 0C 00 02 80 1E 14 01 04 01 0D 15 00 00 71 08 08 01 10 00 00 00 00 00 00 00',
    'Есть ошибка',
    ['6–25 Diagnostic interrupt, слот 4 Причина: модуль неисправен, внешняя ошибка, ошибка канала'],
  ],
  ['00 0C 00 02 80 1E 08 01 07 02 00 05 00 00', 'Ошибок нет', ['6–13 Diagnostic interrupt, слот 7: ошибка ушла']],
  [
    '00 0C 00 02 80 1E 08 01 07 09 91 05 01 20',
    'Есть ошибка',
    [
      'слот 7 Причина: модуль неисправен, нет внешнего питания, неверные параметры, нет или не тот модуль диапазона, модуль памяти, перегорел предохранитель',
    ],
  ],
  ['00 0C 00 02 80 1E 05 03 06 00 11', 'Ошибок нет', ['6–10 Модуль вынут, слот 6']],
  /* H status, figure 9-7 */
  [
    '00 0C 00 02 80 1E 08 9F 00 00 00 2A 29 01',
    'Ошибок нет',
    [
      '6–13 IM 153-2 (левый): включён, в обмене данными, скорость шины найдена Второй IM 153-2: отключён, в обмене данными, скорость шины найдена',
    ],
  ],
  ['00 0C 00 02 80 1E 08 9E 00 00 00 2A 05 02', 'Есть ошибка', ['6–13 IM 153-2 (правый)', 'Второй IM 153-2: отключён, неисправен']],
  /* Station status, tables 9-4 to 9-6 */
  ['01 00 00 FF 00 00', 'Есть ошибка', ['0.0 StationNonExistent', '3 Ни один мастер']],
  ['42 05 00 FF 80 1D', 'Есть ошибка', ['0.1 StationNotReady', '0.6 ParameterFault', '1.0 ParameterRequest', '801D, IM 153']],
  ['06 0D 80 03 12 34', 'Есть ошибка', ['0.2 SlaveConfigCheckFault', '2.7 ExtDataOverflow', '3 Адрес мастера: 3', '4–5 Тип slave: 1234']],
  ['00 3C 00 02 80 1E', 'Ошибок нет', ['1.4 FreezeMode', '1.5 SyncMode']],
  [
    'B0 86 00 02 80 71',
    'Есть ошибка',
    ['0.4 ServiceNotSupported', '0.5 InvalidSlaveResponse', '0.7 MasterLock', '1.1 StaticDiag', '1.7 SlaveDeactivated', 'IM 153-2 FO'],
  ],
  ['08 0C 00 02 12 34 05 50 11 22 33', 'Есть ошибка', ['6–10 Данные изготовителя: 50 11 22 33']],
  ['08 0C 00 02 80 1E 43 08', 'Есть ошибка', ['6–7 Блок не полный']],
  ['00 0C 00 02 80 1E 00 00', 'Есть ошибка', ['6–7 Блок не полный']],
];
const NAMES = {
  'device-1.machine-1.plant-1.vendor': '',
  'et200m-ds8': '',
  a: '',
  'plc_1.profinet-interface_2': 'подчёркивание',
  PLC1: 'заглавные буквы',
  привод1: 'русские буквы',
  'im 153': 'пробел',
  'im/153': 'другие символы',
  '1im': 'начинается с цифры',
  'im-': 'дефис с краю',
  '-im': 'дефис с краю',
  'dev.-a': 'дефис с краю',
  'dev-.a': 'дефис с краю',
  'dev-1.a-b': '',
  'a..b': 'пусто между точками',
  '192.168.0.1': 'начинается с цифры, похоже на IP-адрес',
  'port-001': 'начало port-',
  'port-001-00002': 'начало port-',
  'port-1': '',
  ['a'.repeat(63) + '.b']: '',
  ['a'.repeat(64)]: 'часть длиннее 63',
  [('a'.repeat(59) + '.').repeat(4).slice(0, -1)]: '',
  [('a'.repeat(60) + '.').repeat(4).slice(0, -1)]: 'длина 243',
};
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=nets]');
  const part = (x) => p.tap(`#nets [data-part=${x}]`);
  const lines = (id) =>
    p.$$eval(`#${id} li`, (l) =>
      l.map((e) => e.querySelector('b').textContent + ' ' + e.querySelector('div').innerText.replace(/\s+/g, ' ').trim()),
    );
  const pill = async (id) => ((await p.isVisible(`#${id}Pill`)) ? p.textContent(`#${id}Pill`) : '');
  const say = (id) => p.textContent(`#${id}Say`);

  ok('без байтов: все биты состояния', (await lines('ntDpList')).length === 16 && !(await pill('ntDp')), (await lines('ntDpList')).length);
  for (const [bytes, verdict, want] of DP) {
    await p.fill('#ntDp', bytes);
    const got = await lines('ntDpList'),
      none = want.filter((w) => !got.some((g) => (/^[\d.–]+ /.test(w) ? g.startsWith(w) : g.includes(w))));
    ok(bytes, !none.length && (await pill('ntDp')) === verdict, (await pill('ntDp')) + ' ' + none.join(' / ') + ' <- ' + got.join(' | '));
  }
  const same = async (t) => (await p.fill('#ntDp', t), (await lines('ntDpList')).join('|'));
  const plain = await same('08 0C 00 02 80 1E');
  for (const t of [
    '080c0002801e',
    'B#16#08 B#16#0C B#16#00 B#16#02 B#16#80 B#16#1E',
    'W#16#080C W#16#0002 W#16#801E',
    '0x08,0x0C,0x00,0x02,0x80,0x1E',
    '0000: 08 0C 00 02\n0004: 80 1E',
    '8 C 0 2 80 1E',
  ])
    ok(`запись «${t.replace('\n', ' ')}»`, (await same(t)) === plain, await same(t));
  await p.fill('#ntDp', '08 0C 00');
  ok(
    'три байта: мало',
    (await pill('ntDp')) === 'Мало байтов' && /Введено 3/.test(await say('ntDp')) && (await lines('ntDpList')).length === 3,
  );
  await p.fill('#ntDp', '08 0C 0G');
  ok('не HEX', (await pill('ntDp')) === 'Не HEX' && (await p.getAttribute('#ntDp', 'aria-invalid')) === 'true');

  await part('pn');
  ok('пустое имя: приговора нет', !(await pill('ntName')));
  for (const [n, want] of Object.entries(NAMES)) {
    await p.fill('#ntName', n);
    const v = await pill('ntName');
    ok(
      `имя ${n.length > 40 ? n.slice(0, 9) + '… ' + n.length : n}`,
      want ? v === 'Не подходит' && (await say('ntName')) === want : v === 'Подходит',
      v + ' ' + (await say('ntName')),
    );
  }
  for (const [upd, miss, wd, need, v] of [
    ['2', '3', '6', '101', 'Для MRP мало'],
    ['2', '100', '200', '101', 'Для MRP мало'],
    ['2', '101', '202', '101', 'Для MRP хватает'],
    ['0,25', '3', '0,75', '—', 'Для MRP мало'],
    ['1', '200', '200', '201', 'Для MRP мало'],
    ['16', '13', '208', '13', 'Для MRP хватает'],
    ['128', '15', '1920', '2', 'Для MRP хватает'],
    ['128', '16', '2048', '2', 'Много'],
    ['512', '3', '1536', '1', 'Для MRP хватает'],
    ['0', '3', '—', '—', ''],
    ['2', '2,5', '—', '101', ''],
  ]) {
    await p.fill('#ntUpd', upd);
    await p.fill('#ntMiss', miss);
    const got = [await p.textContent('#ntWd'), await p.textContent('#ntMrp'), await pill('ntWd')];
    ok(`watchdog ${upd} × ${miss}`, got.join() === [wd, need, v].join(), got.join());
  }
  /* Modbus: numbers and modes by the MB_CLIENT table, functions and exceptions by the Modbus specification V1.1b3 */
  await part('mb');
  const val = (id) => p.inputValue('#' + id),
    invalid = (id) => p.getAttribute('#' + id, 'aria-invalid');
  ok('Modbus: исходное', (await val('mbNum')) === '40001' && (await val('mbAddr')) === '0');
  for (const [area, num, addr] of [
    ['0', '1', '0'],
    ['0', '9999', '9998'],
    ['1', '10001', '0'],
    ['1', '19999', '9998'],
    ['3', '30001', '0'],
    ['3', '39999', '9998'],
    ['4', '40001', '0'],
    ['4', '49999', '9998'],
    ['4', '400001', '0'],
    ['4', '465535', '65534'],
    ['4', '40108', '107'],
  ]) {
    await p.tap(`#nets [data-area="${area === '4' ? '3' : '4'}"]`);
    await p.fill('#mbNum', num);
    const there = await p.getAttribute(`#nets [data-area="${area}"]`, 'aria-pressed');
    ok(`номер ${num} это адрес ${addr}`, there === 'true' && (await val('mbAddr')) === addr, there + ' ' + (await val('mbAddr')));
  }
  for (const n of ['0', '10000', '20000', '29999', '30000', '40000', '50000', '400000', '465536', '1,5', 'x', '-1']) {
    await p.fill('#mbNum', n);
    ok(`номера ${n} нет`, (await invalid('mbNum')) === 'true' && (await val('mbAddr')) === '', await val('mbAddr'));
  }
  for (const [area, addr, num] of [
    ['4', '0', '40001'],
    ['4', '9998', '49999'],
    ['4', '9999', '410000'],
    ['4', '65534', '465535'],
    ['3', '9998', '39999'],
    ['1', '0', '10001'],
    ['0', '0', '1'],
  ]) {
    await p.tap(`#nets [data-area="${area}"]`);
    await p.fill('#mbAddr', addr);
    ok(`адрес ${addr} в ${area}x это номер ${num}`, (await val('mbNum')).replace(/^0+(?=\d)/, '') === num, await val('mbNum'));
  }
  for (const [area, addr] of [
    ['4', '65536'],
    ['3', '-1'],
    ['4', '1,5'],
  ]) {
    await p.tap(`#nets [data-area="${area}"]`);
    await p.fill('#mbAddr', addr);
    ok(`адреса ${addr} в ${area}x нет`, (await invalid('mbAddr')) === 'true' && (await val('mbNum')) === '');
  }
  /* An address without a number of its own is still a valid address of a request */
  for (const [area, addr] of [
    ['4', '65535'],
    ['3', '9999'],
  ]) {
    await p.tap(`#nets [data-area="${area}"]`);
    await p.fill('#mbAddr', addr);
    const facts = await p.innerText('#mbFacts');
    ok(
      `адрес ${addr} в ${area}x без номера`,
      !(await invalid('mbAddr')) &&
        (await val('mbNum')) === '' &&
        facts.includes(`MB_MODE 10${{ 4: 3, 3: 4 }[area]} чтение`) &&
        !facts.includes('MB_MODE 0 '),
      facts,
    );
  }
  const mbReal = async (a, b) => {
    await p.fill('#mbR1', a);
    await p.fill('#mbR2', b);
    return lines('mbReal');
  };
  /* The four orders of 25.0 = 16#41C8_0000 and of 123.456 = 16#42F6_E979 */
  for (const [a, b, at, want] of [
    ['16#41C8', '0', 0, '25'],
    ['0', '16#41C8', 1, '25'],
    ['C841', '0', 2, '25'],
    ['0', '0xC841', 3, '25'],
    ['16#42F6', '16#E979', 0, '123,456'],
    ['16#E979', '16#42F6', 1, '123,456'],
    ['16#F642', '16#79E9', 2, '123,456'],
    ['16#79E9', '16#F642', 3, '123,456'],
    ['16840', '0', 0, '25'],
  ]) {
    const got = await mbReal(a, b);
    ok(`REAL ${a} и ${b}`, got.length === 4 && got[at].split(' ').includes(want), got.join(' | '));
  }
  await p.fill('#mbR1', '16#1FFFF');
  ok('регистр больше слова: ошибка', (await invalid('mbR1')) === 'true');
  const fn = await lines('mbFunc'),
    exc = await lines('mbExc');
  ok('функции 01–06, 15, 16, 23', fn.map((x) => x.slice(0, 2)).join() === '01,02,03,04,05,06,15,16,23', fn.join(' | '));
  for (const [i, max] of [
    [0, 2000],
    [1, 2000],
    [2, 125],
    [3, 125],
    [6, 1968],
    [7, 123],
    [8, 121],
  ])
    ok(`предел ${max}`, fn[i].replace(/\s/g, '').includes(max), fn[i]);
  ok('ответы с ошибкой', exc.map((x) => x.split(' ')[0]).join() === '01,02,03,04,05,06,08,0A,0B', exc.join(' | '));
  await part('ports');
  const ports = await lines('ntPorts');
  ok(
    'порты',
    ports.length === 15 &&
      ports.some((x) => x.startsWith('34964 UDP PROFINET')) &&
      ports.some((x) => /^4840 TCP OPC UA/.test(x)) &&
      ports.some((x) => /^502 TCP Modbus/.test(x)),
    ports.length,
  );
  ok('видна только эта часть', (await p.isHidden('#ntDp')) && (await p.isHidden('#ntName')) && (await p.isHidden('#ntWdPill')));

  await part('pn');
  await p.fill('#ntName', 'im-7');
  await p.reload();
  ok('после перезагрузки то же', (await p.inputValue('#ntName')) === 'im-7' && (await p.isVisible('#ntName')));
  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  await p.evaluate(() => window.pidApp.show('nets'));
  ok(
    'сброс',
    (await p.isVisible('#ntDp')) &&
      (await p.inputValue('#ntDp')) === '' &&
      (await p.inputValue('#ntName')) === '' &&
      (await p.inputValue('#ntUpd')) === '2',
  );
  for (const s of ['{"part":"zz","v":{"ntDp":5}}', 'null', '{"part":"pn"}', '{']) {
    await p.evaluate((s) => localStorage.setItem('pid-nets', s), s);
    await p.reload();
    ok(`испорченная запись ${s}`, (await p.isVisible('#nets .choices')) && !errs.length, errs.join());
  }

  await part('dp');
  await p.fill(
    '#ntDp',
    '08 0C 00 02 80 1E 43 FA 07 07 82 00 00 C0 81 24 14 01 04 01 0D 15 00 00 71 08 08 01 10 00 00 00 00 00 00 00 85 47 A6',
  );
  await part('pn');
  await p.fill('#ntName', 'PLC_1.' + 'x'.repeat(70));
  for (const width of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const x of ['dp', 'pn', 'mb', 'ports']) {
      await part(x);
      const e = await p.evaluate(() => {
        const r = [];
        if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
        for (const e of document.querySelectorAll('#nets :is(button, b, small, p, li, dt, dd, output, textarea)'))
          if (
            e.getClientRects().length &&
            (e.scrollWidth > e.clientWidth + 1 || (e.tagName === 'TEXTAREA' && e.scrollHeight > e.clientHeight + 1)) &&
            getComputedStyle(e).display !== 'inline'
          )
            r.push('обрезано ' + (e.id || e.textContent));
        const size = (e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height].map((x) => x.toFixed(1)).join('×');
        for (const g of document.querySelectorAll('#nets :is(.seg, .choices, .duo, .outs)'))
          if (g.getClientRects().length && new Set([...g.querySelectorAll('button, input, output')].map(size)).size > 1)
            r.push('разный размер ' + g.textContent.trim());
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
      for (const x of ['dp', 'pn', 'mb', 'ports']) {
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        await part(x);
        const v = await p.evaluate(async () =>
          (await axe.run('#nets')).violations.map((v) => v.id + ': ' + v.nodes[0].target + ' ' + (v.nodes[0].any[0]?.message || '')),
        );
        ok(`axe, ${ui}, ${x}`, !v.length, v.join('; '));
      }
  }
  ok('без ошибок на странице', !errs.length, errs.join());
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
