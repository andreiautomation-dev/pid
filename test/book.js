/* The reference: its tiles, the colours of wires, sensors, the Ex marking and the IP code: node test/book.js index.html axe.min.js
   What is expected comes from IEC 60445, 60757, 60079-0 and 60529 and from the examples of makers, not from the code */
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
/* The marking; the codes that are found; where it may stand; the circuits in brackets; the medium; the surface; what is not known */
const EX = [
  ['Ex db eb IIC T4 Gb', 'Ex db eb IIC T4 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ex db [ia Ga] IIC T4 Gb', 'Ex db [ia] [Ga] IIC T4 Gb', 'зоны 1 и 2', 'зоны 0, 1 и 2', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ex d[ia] IIC T4 Gb', 'Ex d [ia] IIC T4 Gb', 'зоны 1 и 2', 'зоны 0, 1 и 2', 'IIC, IIB и IIA', 'до 135 °C'],
  ['[Ex ia Ga] IIC', '[Ex] [ia] [Ga] IIC', 'вне взрывоопасной зоны', 'зоны 0, 1 и 2', 'IIC, IIB и IIA', ''],
  ['[Ex ia Da] IIIC', '[Ex] [ia] [Da] IIIC', 'вне взрывоопасной зоны', 'зоны 20, 21 и 22', 'IIIC, IIIB и IIIA', ''],
  ['[Ex ib] IIB', '[Ex] [ib] IIB', 'вне взрывоопасной зоны', 'зоны 1 и 2', 'IIB и IIA', ''],
  ['Ex tb IIIC T90°C Db', 'Ex tb IIIC T90 Db', 'зоны 21 и 22', '', 'IIIC, IIIB и IIIA', 'до 90 °C'],
  ['Ex ta IIIC T500 320 °C Da', 'Ex ta IIIC T500 320 Da', 'зоны 20, 21 и 22', '', 'IIIC, IIIB и IIIA', 'до 320 °C'],
  ['Ex ma IIB T5 Gb', 'Ex ma IIB T5 Gb', 'зоны 1 и 2', '', 'IIB и IIA', 'до 100 °C'],
  ['Ex ma I Ma', 'Ex ma I Ma', 'шахты, работает и при появлении газа', '', 'рудничный газ', ''],
  ['Ex db I Mb', 'Ex db I Mb', 'шахты, при появлении газа отключают', '', 'рудничный газ', ''],
  ['Ex ia IIC T6 Ga', 'Ex ia IIC T6 Ga', 'зоны 0, 1 и 2', '', 'IIC, IIB и IIA', 'до 85 °C'],
  ['Ex ec IIC T3 Gc', 'Ex ec IIC T3 Gc', 'зона 2', '', 'IIC, IIB и IIA', 'до 200 °C'],
  ['Ex ia/db IIC T4 Ga/Gb', 'Ex ia db IIC T4 Ga/Gb', 'на границе зон: зоны 0, 1 и 2 и зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ex db IIB+H2 T4 Gb', 'Ex db IIB+H2 T4 Gb', 'зоны 1 и 2', '', 'IIB и IIA и водород', 'до 135 °C'],
  ['Ex h IIC T6 Gb', 'Ex h IIC T6 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 85 °C'],
  ['Ex op is IIC T4 Ga', 'Ex op is IIC T4 Ga', 'зоны 0, 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ex eb IIC Gb U', 'Ex eb IIC Gb U', 'зоны 1 и 2', '', 'IIC, IIB и IIA', ''],
  /* older marks: no EPL, the weakest type decides */
  ['EEx de IIC T4', 'EEx d e IIC T4', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['EEx ia IIC T4', 'EEx ia IIC T4', 'зоны 0, 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['EEx m II T5', 'EEx m II T5', 'зоны 1 и 2', '', 'IIA, IIB и IIC', 'до 100 °C'],
  ['Ex nA II T3 X', 'Ex nA II T3 X', 'зона 2', '', 'IIA, IIB и IIC', 'до 200 °C'],
  ['Ex d ia IIC T6', 'Ex d ia IIC T6', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 85 °C'],
  ['Ex tD A21 IP65 T80°C', 'Ex tD A21 IP65 T80', '', '', '', 'до 80 °C'],
  /* ATEX before it, two markings at once, how it can be typed */
  ['II 2 G Ex db eb IIC T4 Gb', 'II 2 G Ex db eb IIC T4 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['II 2G Ex db IIC T6 Gb', 'II 2 G Ex db IIC T6 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 85 °C'],
  [
    'II (1)2 G Ex db [ia Ga] IIC T4 Gb',
    'II (1)2 G Ex db [ia] [Ga] IIC T4 Gb',
    'зоны 1 и 2',
    'зоны 0, 1 и 2',
    'IIC, IIB и IIA',
    'до 135 °C',
  ],
  [
    'Ex db IIC T6 Gb Ex tb IIIC T85°C Db',
    'Ex db IIC T6 Gb tb IIIC T85 Db',
    'зоны 1 и 2; зоны 21 и 22',
    '',
    'IIC, IIB и IIA; IIIC, IIIB и IIIA',
    'до 85 °C; до 85 °C',
  ],
  ['ex DB EB iic t4 gb', 'Ex db eb IIC T4 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ех db ев IIС Т4 Gb', 'Ex db eb IIC T4 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ex ia IIC T4 Ga -40 °C ≤ Ta ≤ +60 °C', 'Ex ia IIC T4 Ga Ta', 'зоны 0, 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C'],
  ['Ex ia IIC T6...T4 Ga', 'Ex ia IIC T6...T4 Ga', 'зоны 0, 1 и 2', '', 'IIC, IIB и IIA', '85–135 °C, зависит от условий в сертификате'],
  ['Ex zz IIC T4 Gb', 'Ex IIC T4 Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', 'до 135 °C', 'zz'],
  ['Ex db IIC T9 Gb', 'Ex db IIC Gb', 'зоны 1 и 2', '', 'IIC, IIB и IIA', '', 'T9'],
  ['PTB 00 ATEX 2048 X', '', '', '', '', '', 'PTB'],
  ['', '', '', '', '', ''],
];
/* IEC 60529: tables 1, 2 and 3, clause 4.2 */
const IP = [
  ['IP65', '6 5', /Пыль не проникает.*Струи со всех сторон/, ''],
  ['ip 54', '5 4', /работе не мешает.*Брызги/, ''],
  ['IP20', '2 0', /12,5 мм.*Защиты нет/, ''],
  ['IPX7', 'X 7', /Временное погружение/, 'IP66/IP67'],
  ['IP2X', '2 X', /12,5 мм.*Не указана/, ''],
  ['IP67', '6 7', /Временное/, 'IP66/IP67'],
  ['IP65/IP67', '6 5 7', /Струи.*Временное/, ''],
  ['IPX5/IPX7/IPX9', '5 7 9', /Струи.*Временное.*Горячая/, ''],
  ['IP69', '6 9', /Горячая/, 'IP66/IP67'],
  ['IP69K', '', /^$/, 'IP69.'],
  ['IP23CS', '2 3 C S', /инструментом.*неподвижным/, ''],
  ['IP21CM', '2 1 C M', /в движении/, ''],
  ['IP3XD', '3 X D', /проволокой/, ''],
  ['IP75', '', /^$/, 'Такого кода'],
  ['65', '6 5', /Струи/, ''],
];
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  const show = (v) => p.evaluate((v) => window.pidApp.show(v), v);
  await p.goto(page);

  /* ---------- the menu of the reference ---------- */
  await p.tap('.tile[data-tab=book]');
  const tiles = await p.$$eval('#book .tile', (l) => l.map((e) => e.dataset.tab));
  ok('плитки «Справочника»', tiles.join(' ') === 'tools cmd codes kip cores prox ex ip dict', tiles.join(' '));
  const wide = await p.$$eval('#book .tile:not(:last-child)', (l) => [
    ...new Set(l.map((e) => Math.round(e.getBoundingClientRect().width))),
  ]);
  ok('все одной ширины, нечётная последняя на всю строку', wide.length === 1, wide.join());
  const off = await p.$eval('#book .tile:last-child', (e) => {
    const t = e.getBoundingClientRect(),
      side = (list) => [Math.min(...list.map((r) => r.left)), Math.max(...list.map((r) => r.right))],
      box = (n) => {
        const r = document.createRange();
        r.selectNodeContents(n);
        return r.getBoundingClientRect();
      };
    return [side([e.querySelector('svg').getBoundingClientRect(), box(e.querySelector('b'))]), side([box(e.querySelector('span'))])].map(
      ([a, b]) => Math.abs((a + b) / 2 - (t.left + t.right) / 2),
    );
  });
  ok('в широкой плитке значок с названием и подпись по центру', Math.max(...off) < 1.5, off.join());
  for (const v of tiles) {
    await p.tap(`#book [data-tab=${v}]`);
    const there = await p.evaluate(() => document.documentElement.dataset.view);
    await p.goBack();
    await p.waitForTimeout(60);
    ok(
      `${v}: открывается, «Назад» ведёт в «Справочник»`,
      there === v && (await p.evaluate(() => document.documentElement.dataset.view)) === 'book',
      there,
    );
  }
  await p.tap('#book [data-tab=ip]');
  await p.tap('#homeBtn');
  await p.waitForTimeout(100);
  ok(
    'кнопка меню ведёт из него на главный экран',
    (await p.evaluate(() => [document.documentElement.dataset.view, history.state.depth].join())) === 'home,0',
  );

  /* ---------- wires ---------- */
  await show('cores');
  const list = () =>
    p.$$eval('#cores .wires li', (l) => l.filter((e) => e.offsetWidth).map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  const colours = (await list()).join('; ');
  for (const x of [
    'L чёрный, BK',
    'L коричневый, BN',
    'L серый, GY',
    'N синий, BU',
    'L+ красный, RD',
    'L− белый, WH',
    'M синий, BU',
    'PE зелёно-жёлтый, GNYE',
    'FE розовый, PK',
  ])
    ok('IEC 60445: ' + x, colours.includes(x), colours);
  await p.tap('#cores [data-part=code]');
  const codes = (await list()).map((x) => x.split(' ')[0]).join(' ');
  ok('IEC 60757, таблица 1: 14 кодов по порядку', codes === 'BK BN RD OG GN YE BU VT GY WH PK GD TQ SR', codes);
  await p.tap('#cores [data-part=mark]');
  const marks = await p.$$eval('#cores dt', (l) => l.filter((e) => e.offsetWidth).map((e) => e.textContent));
  ok(
    'IEC 60445, 7.3: все обозначения',
    ['L1, L2, L3', 'N', 'L+, L−', 'M', 'PE', 'PEN', 'PEM', 'PEL', 'PB', 'FE', 'FB'].every((x) => marks.includes(x)),
    marks.join(),
  );

  /* ---------- sensors ---------- */
  await show('prox');
  const about = () =>
    p.evaluate(() =>
      document
        .getElementById('pxFacts')
        .innerText.replace(/\u2060/g, '')
        .replace(/\s+/g, ' '),
    );
  const load = () =>
    p.$eval('#pxPlug .rod', (e) => +e.getAttribute('y')); /* the load of the input: with PNP between DI and M, with NPN between L+ and DI */
  ok('PNP: вход P-reading, нагрузка к M', /P-reading, sinking/.test(await about()) && (await load()) > 70, await about());
  await p.tap('#prox [data-kind=npn]');
  ok(
    'NPN: вход M-reading, нагрузка к L+',
    /M-reading, sourcing/.test(await about()) && /1BH50.*6BF61/.test(await about()) && (await load()) < 70,
    await about(),
  );
  await p.tap('#prox [data-kind=nam]');
  ok('NAMUR: 8,2 В через 1 кОм', /8,2 В через 1 кОм/.test(await about()) && /60947-5-6/.test(await about()));
  const rows = await p.$$eval('#prox tbody tr', (l) => l.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  ok(
    'пороги 0,35, 1,2, 2,1 и 7 мА',
    rows.join('; ') === 'до 0,35 мА обрыв; 0,35–1,2 мА сигнал 0; от 2,1 мА сигнал 1; больше 7 мА короткое замыкание',
    rows.join('; '),
  );
  await p.reload();
  await show('prox');
  ok('выбор помнится', (await p.getAttribute('#prox [data-kind=nam]', 'aria-pressed')) === 'true');

  /* ---------- Ex marking ---------- */
  await show('ex');
  for (const [typed, codes, where, inner, medium, heat, none] of EX) {
    await p.fill('#exCode', typed);
    const r = await p.evaluate(() => {
      const f = Object.fromEntries([...document.querySelectorAll('#exFacts dt')].map((e) => [e.textContent, e.nextSibling.textContent]));
      return {
        codes: [...document.querySelectorAll('#exList b')].map((e) => e.textContent).join(' '),
        where: f['Где ставить'] || '',
        inner: f['Цепи в скобках'] || '',
        medium: f['Среда'] || '',
        heat: f['Поверхность'] || '',
        say: document.getElementById('exSay').textContent,
      };
    });
    const good =
      r.codes === codes &&
      r.where === where &&
      r.inner === inner &&
      r.medium === medium &&
      r.heat === heat &&
      (none ? r.say.includes(none) : !r.say);
    if (typed.startsWith('PTB')) ok('номер сертификата не принят за маркировку', !r.where && r.say.includes('PTB'), JSON.stringify(r));
    else ok(typed || 'пустое поле', good, JSON.stringify(r));
  }
  await p.fill('#exCode', '<img src=x onerror=alert(1)> Ex db IIC');
  ok('введённое не становится разметкой', !(await p.$('#ex img')));
  await p.fill('#exCode', 'Ex ia IIB T3 Ga');
  await p.reload();
  await show('ex');
  ok('маркировка помнится', (await p.inputValue('#exCode')) === 'Ex ia IIB T3 Ga' && /зоны 0/.test(await p.textContent('#exFacts')));
  await p.tap('#ex [data-part=zone]');
  const zone = await p.$$eval('#ex tbody tr', (l) => l.map((e) => [...e.cells].map((c) => c.textContent).join(' | ')));
  for (const x of [
    'постоянно или долго | 0, Ga, 1G | 20, Da, 1D',
    'иногда | 1, Gb, 2G | 21, Db, 2D',
    'редко и недолго | 2, Gc, 3G | 22, Dc, 3D',
  ])
    ok(x, zone.includes(x));
  const heat = zone.filter((x) => /^T\d/.test(x)).join('; ');
  ok('IEC 60079-0, температурные классы', heat === 'T1 | 450 °C; T2 | 300 °C; T3 | 200 °C; T4 | 135 °C; T5 | 100 °C; T6 | 85 °C', heat);
  await p.tap('#ex [data-part=type]');
  const types = (await p.$$eval('#exTypes b', (l) => l.map((e) => e.textContent))).join(' ');
  ok(
    'виды защиты, действующие обозначения',
    types === 'da db dc eb ec ia ib ic ma mb mc pxb pyb pzc ob oc q nC nR ta tb tc op is op pr op sh sa sb sc h',
    types,
  );

  /* ---------- instrument tags: the expected meanings are written from the sources ---------- */
  await show('kip');
  const tag = async () =>
    (await p.$$eval('#kpList li', (l) => l.map((e) => `${e.querySelector('b').textContent}=${e.querySelector('p').textContent}`))).join(
      '; ',
    );
  const TAGS = [
    ['iec', 'PIRC-1', 'P=Давление; I=Показание; R=Регистрация; C=Регулирование; 1=Номер'],
    ['iec', 'pirc 304.c', 'P=Давление; I=Показание; R=Регистрация; C=Регулирование; 304.C=Номер'],
    ['iec', '\u0420IR\u0421-1', 'P=Давление; I=Показание; R=Регистрация; C=Регулирование; 1=Номер'],
    ['iec', 'TICA002', 'T=Температура; I=Показание; C=Регулирование; A=Сигнализация; 002=Номер'],
    ['iec', 'FQI-304.C', 'F=Расход; Q=Сумма, интеграл; I=Показание; 304.C=Номер'],
    ['iec', 'PDI23', 'P=Давление; D=Разность; I=Показание; 23=Номер'],
    ['iec', 'LZHH-5', 'L=Уровень; Z=Переключение для безопасности; HH=Верхний предел, вторая ступень; 5=Номер'],
    ['iec', 'PT-101A', 'P=Давление; T=На этом месте её нет в IEC 62424; 101A=Номер'],
    ['isa', 'PIRC-1', 'P=Давление, вакуум; I=Показание; R=Регистрация; C=Регулирование; 1=Номер'],
    ['isa', 'PT-101A', 'P=Давление, вакуум; T=Датчик с передачей сигнала; 101A=Номер'],
    ['isa', '10-PDT-7', '10=Установка или участок; P=Давление, вакуум; D=Разность; T=Датчик с передачей сигнала; 7=Номер'],
    ['isa', 'PSV-1', 'P=Давление, вакуум; S=Предохранительное устройство; V=Клапан, заслонка; 1=Номер'],
    ['isa', 'PSLL-1', 'P=Давление, вакуум; S=Контакт, переключение; LL=Нижний предел, вторая ступень; 1=Номер'],
    ['isa', 'LSL-1', 'L=Уровень; S=Контакт, переключение; L=Нижний предел; 1=Номер'],
    ['isa', 'YL-1', 'Y=Событие, состояние; L=Лампа; 1=Номер'],
    ['isa', 'TZT-2', 'T=Температура; Z=Система безопасности SIS; T=Датчик с передачей сигнала; 2=Номер'],
    ['isa', 'FY', 'F=Расход; Y=Реле, вычисление, преобразование'],
    ['isa', 'HIK-3', 'H=Ручное воздействие; I=Показание; K=Станция управления; 3=Номер'],
    ['isa', '10LAB20CP001', ''],
    ['isa', '<img src=x>', ''],
    ['isa', '', ''],
  ];
  for (const [std, typed, want] of TAGS) {
    await p.tap(`#kip [data-std=${std}]`);
    await p.fill('#kpCode', typed);
    const got = await tag(),
      say = await p.textContent('#kpSay');
    ok(`${std}: ${typed || 'пустое поле'}`, got === want && !!say === (!want && !!typed), `${got} / ${say}`);
  }
  await p.tap('#kip [data-std=iec]');
  await p.fill('#kpCode', 'PT-1');
  ok('буквы другого стандарта подсказаны', (await p.textContent('#kpList')).includes('ISA-5.1: Датчик с передачей сигнала'));
  ok('уточнения только у ISA', !(await p.isVisible('#kpMod')));
  await p.fill('#kpCode', 'TIC-7');
  await p.reload();
  await show('kip');
  ok('позиция помнится', (await p.inputValue('#kpCode')) === 'TIC-7' && (await tag()).startsWith('T=Температура; I='));

  /* ---------- IP code ---------- */
  await show('ip');
  for (const [typed, codes, text, say] of IP) {
    await p.fill('#ipCode', typed);
    const [c, t, s] = await p.evaluate(() => [
      [...document.querySelectorAll('#ipList b')].map((e) => e.textContent).join(' '),
      document.getElementById('ipList').innerText.replace(/\s+/g, ' ').trim(),
      document.getElementById('ipSay').textContent,
    ]);
    ok(typed, c === codes && text.test(t) && (say ? s.includes(say) : !s), [c, t, s].join(' / '));
  }
  ok(
    'таблицы: 7, 10 и 8 строк',
    (await p.evaluate(() => ['ipSolid', 'ipWater', 'ipMore'].map((id) => document.getElementById(id).children.length).join())) === '7,10,8',
  );

  /* ---------- reset and layout ---------- */
  await p.evaluate(() => document.getElementById('menuBtn')?.click());
  const keys = await p.evaluate(() => Object.keys(localStorage).filter((k) => /^pid-(kip|cores|prox|ex|ip)$/.test(k)).length);
  ok('пять страниц хранят своё', keys === 5, keys);
  for (const w of [320, 360, 393, 412, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    const out = [];
    for (const [v, k, parts] of [
      ['cores', 'part', ['colour', 'mark', 'code']],
      ['prox', 'kind', ['pnp', 'npn', 'nam']],
      ['ex', 'part', ['read', 'zone', 'type']],
      ['kip', 'std', ['iec', 'isa']],
      ['ip', '', ['']],
      ['book', '', ['']],
    ])
      for (const x of parts)
        out.push(
          ...(await p.evaluate(
            ([v, k, x]) => {
              window.pidApp.show(v);
              if (x) document.querySelector(`#${v} [data-${k}=${x}]`).click();
              const bad = [];
              if (document.documentElement.scrollWidth > innerWidth) bad.push(`${v} ${x} шире экрана`);
              for (const e of document.querySelectorAll(`#${v} :is(b, span, dt, dd, td, th, p, button, h3)`)) {
                if (!e.offsetWidth) continue;
                const c = e.closest('.card, .tile')?.getBoundingClientRect(),
                  r = e.getBoundingClientRect();
                if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) bad.push(`${v} ${x}: ${e.textContent}`);
                if (c && (r.right > c.right + 0.5 || r.left < c.left - 0.5)) bad.push(`${v} ${x} за карточкой: ${e.textContent}`);
              }
              return bad;
            },
            [v, k, x],
          )),
        );
    ok(`${w} px: всё помещается`, !out.length, out.slice(0, 4).join(' / '));
  }
  await p.setViewportSize({ width: 360, height: 740 });
  if (axe) {
    await p.evaluate(axe);
    for (const v of ['book', 'kip', 'cores', 'prox', 'ex', 'ip'])
      for (const ui of ['dark', 'light']) {
        await show(v);
        const found = await p.evaluate(
          async ([v, ui]) => {
            document.documentElement.setAttribute('data-ui', ui);
            return (await window.axe.run('#' + v)).violations.map((x) => x.id + ': ' + x.nodes[0].target);
          },
          [v, ui],
        );
        ok(`axe: ${v}, ${ui}`, !found.length, found.join(' / '));
      }
  }
  ok('ошибок на странице нет', !errs.length, errs.join(' / '));
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
