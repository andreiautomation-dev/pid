/* Scaling: node test/signal.js index.html axe.min.js
   The expected values are written out from the Siemens manuals, not computed by the page */
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const page = 'file://' + path.resolve(process.argv[2] || 'index.html'),
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
let bad = 0;
const ok = (n, c, x = '') => {
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (x === '' ? '' : '  [' + x + ']'));
};
/* signal: [mA or V, code] of the tables "Representation of analog values" */
const TABLE = {
  ma4: [
    [4, 0],
    [16, 20736],
    [20, 27648],
    [22.81, 32504],
    [1.186, -4863],
    [23, 32767],
    [1.1, -32768],
    [0, -32768],
  ],
  ma0: [
    [0, 0],
    [15, 20736],
    [20, 27648],
    [23.6, 32767],
    [-3.6, -32768],
  ],
  v10: [
    [0, 0],
    [7.5, 20736],
    [10, 27648],
    [11.8, 32767],
  ],
  v1: [
    [1, 0],
    [4, 20736],
    [5, 27648],
    [5.8, 32767],
    [0.2, -32768],
  ],
  pm10: [
    [-10, -27648],
    [-7.5, -20736],
    [0, 0],
    [7.5, 20736],
    [10, 27648],
    [11.8, 32767],
    [-11.8, -32768],
  ],
};
const LIMIT = {
  ma4: ['1,185', '22,81'],
  ma0: ['-3,519', '23,518'],
  v10: ['', '11,759'],
  v1: ['0,296', '5,704'],
  pm10: ['-11,759', '11,759'],
};
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }),
    p = await ctx.newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page + '#signal');
  const v = (id) => p.inputValue('#' + id),
    pill = () => p.textContent('#sgPill'),
    say = () => p.textContent('#sgSay'),
    code = () => p.textContent('#sgCode'),
    sig = (s) => p.tap(`[data-sig=${s}]`),
    unit = async (u) => {
      await p.tap('#sgUnit');
      await p.tap(`[data-unit=${u}]`);
    };
  const all = async () =>
    [await v('sgX'), await v('sgN'), await v('sgLo'), await v('sgHi'), await v('sgY'), await p.textContent('#sgYn')].join();
  ok('открывается с 12 мА и шкалой 0–100 %', (await all()) === '12,13824,0,100,50,%', await all());
  /* The five buttons: the signal, the code and the % of each point, also for the other signals */
  const FIVE = { ma4: '4 8 12 16 20', ma0: '0 5 10 15 20', v10: '0 2,5 5 7,5 10', v1: '1 2 3 4 5', pm10: '−10 −5 0 5 10' };
  const five = async (where) => {
    for (const s of [...Object.keys(FIVE).reverse(), 'ma4']) {
      await sig(s);
      const got = [];
      for (let i = 0; i < 5; i++) {
        const b = p.locator('#sgFive button').nth(i);
        await b.tap();
        const code = s === 'pm10' ? 13824 * (i - 2) : 6912 * i,
          on = await p.locator('#sgFive [aria-pressed=true]').count();
        got.push(
          (await v('sgX')) === (await b.textContent()).replace('−', '-') &&
            +(await v('sgN')) === code &&
            +(await v('sgY')) === 25 * i &&
            on === 1,
        );
      }
      const names = (await p.locator('#sgFive button').allTextContents()).join(' ');
      ok(`${where} ${s}: кнопки ${FIVE[s]}`, names === FIVE[s] && got.every(Boolean), names + ' ' + got);
    }
    ok(
      where + ': кнопки в одну строку, одной ширины',
      await p.evaluate(() => {
        const r = [...document.querySelectorAll('#sgFive button')].map((e) => e.getBoundingClientRect());
        return r.every((x) => x.top === r[0].top && Math.abs(x.width - r[0].width) < 0.5);
      }),
    );
  };
  await five('вход');
  /* The example of 0–10 bar of the former versions gives way once, any other scale stays */
  const was = (sgHi, unit, more) => ({ sig: 'ma4', by: 'sgY', v: { sgLo: '0', sgHi, unit, own: '', sgY: '5' }, ...more });
  for (const [name, d, want] of [
    ['1.10', { in: was('10', 'bar'), out: was('100', 'pct'), dir: 'in' }, '12,13824,0,100,50,%'],
    ['1.9', was('10', 'bar'), '12,13824,0,100,50,%'],
    ['1.8', { sig: 'ma4', by: 'sgX', v: { sgLo: '0', sgHi: '10', sgX: '7', sgUnit: 'бар' } }, '12,13824,0,100,50,%'],
    ['1.10, своя шкала', { in: was('16', 'bar'), dir: 'in' }, '9,8640,0,16,5,бар'],
    ['1.9, свои единицы', was('10', 'm'), '12,13824,0,10,5,м'],
    ['1.11, выход в барах', { out: was('16', 'bar'), dir: 'out', percent: true }, '12,13824,0,100,50,%'],
    ['1.11, выбрано 0–10 бар', { in: was('10', 'bar'), dir: 'in', percent: true }, '12,13824,0,10,5,бар'],
  ]) {
    await p.evaluate((d) => localStorage.setItem('pid-signals', JSON.stringify(d)), d);
    await p.reload();
    await p.reload(); /* the second start reads what the first one has saved */
    ok(`шкала после обновления: ${name}`, (await all()) === want, await all());
  }
  ok(
    'первый экран: ответ виден без прокрутки',
    await p.evaluate(() => document.querySelector('#sgPill').getBoundingClientRect().bottom < innerHeight),
  );

  for (const s in TABLE) {
    await sig(s);
    const wrong = [];
    for (const [x, n] of TABLE[s]) {
      await p.fill('#sgX', String(x).replace('.', ','));
      if ((await v('sgN')) !== String(n)) wrong.push(`${x} → ${await v('sgN')}, надо ${n}`);
    }
    for (const [x, n] of TABLE[s].filter(([, n]) => Math.abs(n) < 32504)) {
      await p.fill('#sgN', String(n));
      const got = +(await v('sgX')).replace(',', '.');
      if (Math.abs(got - x) > 6e-4) wrong.push(`код ${n} → ${got}, надо ${x}`);
    }
    await p.fill('#sgN', '32511');
    if ((await v('sgX')).slice(0, 5) !== LIMIT[s][1].slice(0, 5)) wrong.push(`32511 → ${await v('sgX')}`);
    if (LIMIT[s][0]) {
      await p.fill('#sgN', s === 'pm10' ? '-32512' : '-4864');
      if ((await v('sgX')) !== LIMIT[s][0]) wrong.push(`нижняя граница → ${await v('sgX')}`);
    }
    ok(`${s}: мА или В и код по таблицам Siemens`, !wrong.length, wrong.join('; '));
  }

  await sig('ma4');
  await p.fill('#sgLo', '-50');
  await p.fill('#sgHi', '150');
  await unit('C');
  await p.fill('#sgY', '50');
  ok('свои единицы в ток и код', (await v('sgX')) === '12' && (await v('sgN')) === '13824');
  await sig('v10');
  ok('другой сигнал: значение остаётся', (await v('sgY')) === '50' && (await v('sgX')) === '5');
  await p.fill('#sgX', '2,5');
  await sig('ma4');
  ok('то же, если вводили вольты', (await v('sgY')) === '0' && (await v('sgX')) === '8', `${await v('sgY')} ${await v('sgX')}`);

  const state = async (id, x) => {
    await p.fill(id, x);
    return `${await pill()}: ${await say()}`;
  };
  ok('в диапазоне', /^В диапазоне: 50 % шкалы/.test(await state('#sgX', '12')));
  ok('выше диапазона', /^Выше диапазона: Overrange/.test(await state('#sgX', '21')));
  ok(
    'overflow и что покажет программа',
    /^Overflow: Больше 22,81 мА.*Wire break.*187,03 °C/.test(await state('#sgN', '32767')),
    await say(),
  );
  ok('3,6 мА: порог обрыва', /3,6 мА уже сообщает Wire break/.test(await state('#sgX', '3,6')));
  ok('3,8 мА: ещё измеряет', /^Ниже диапазона: Underrange/.test(await state('#sgX', '3,8')));
  ok('обрыв', /^Похоже на обрыв: Меньше 1,185 мА.*−287,04 °C/.test(await state('#sgX', '0')), await say());
  await p.fill('#sgN', '-32768');
  ok('код обрыва: ток неизвестен', (await v('sgX')) === '' && (await p.getAttribute('#sgX', 'placeholder')) === '< 1,185');
  await sig('ma0');
  ok('0–20 мА: сказано, что обрыв не виден', await p.isVisible('#sgDead'));
  await sig('ma4');
  ok('4–20 мА: этой строки нет', !(await p.isVisible('#sgDead')));

  await p.fill('#sgX', '12');
  ok(
    'SCL: числа из полей',
    (await code()).includes('NORM_X(MIN := 0, VALUE := #raw, MAX := 27648)') &&
      (await code()).includes('SCALE_X(MIN := -50.0, VALUE := #norm, MAX := 150.0)'),
  );
  ok('SCL: проверка кода', (await code()).includes('#raw > 32511 OR #raw < -4864'));
  await p.fill('#sgLo', '100');
  await p.fill('#sgHi', '0');
  ok(
    'обратная шкала: MIN меньше MAX',
    (await v('sgY')) === '50' && (await code()).includes('SCALE_X(MIN := 0.0, VALUE := 1.0 - #norm, MAX := 100.0)'),
  );
  ok('обратная шкала: формула', (await p.textContent('#sgForm')) === '100 − 100 · код / 27648', await p.textContent('#sgForm'));
  await p.fill('#sgX', '8');
  ok('обратная шкала: 8 мА = 75', (await v('sgY')) === '75');
  await sig('pm10');
  ok('±10 В в SCL', (await code()).includes('NORM_X(MIN := -27648') && (await code()).includes('#raw < -32512'));
  await p.fill('#sgLo', '0');
  await p.fill('#sgHi', '10');
  ok('±10 В: формула', (await p.textContent('#sgForm')) === '5 + 5 · код / 27648', await p.textContent('#sgForm'));
  ok(
    'точки калибратора сразу под ответом, код SCL внизу и свёрнут',
    await p.evaluate(() => {
      const y = (s) => document.querySelector(s).getBoundingClientRect().top;
      return y('#signal .sig3') < y('#sgTabBox') && y('#sgTabBox') < y('#sgCodeBox') && !document.querySelector('#sgCodeBox').open;
    }),
  );
  await p.tap('#sgCodeBox summary');
  ok('код раскрывается по нажатию', (await p.isVisible('#sgCode')) && (await p.isVisible('#sgCopy')));
  ok('таблица точек', (await p.locator('#sgRows tr').count()) === 9);
  await sig('v10');
  ok('0–10 В: без отрицательных точек', (await p.locator('#sgRows tr').count()) === 7);

  await sig('ma4');
  await p.fill('#sgHi', '0');
  ok(
    'одинаковые концы шкалы: объяснение вместо ответа',
    (await p.getAttribute('#sgHi', 'aria-invalid')) === 'true' && !(await p.isVisible('#sgCode')) && /разными/.test(await say()),
  );
  await p.fill('#sgHi', '16');
  for (const [id, x] of [
    ['#sgX', 'abc'],
    ['#sgN', '40000'],
    ['#sgN', '1,5'],
    ['#sgY', ''],
  ]) {
    await p.fill(id, '5');
    await p.fill(id, x);
    ok(
      `${id} «${x}»: ошибка у поля`,
      (await p.getAttribute(id, 'aria-invalid')) === 'true' && (await p.locator('#signal [aria-invalid]').count()) === 1,
    );
  }
  await p.fill('#sgX', '10,5');
  const names = () => p.evaluate(() => document.getElementById('sgYn').textContent + '|' + document.getElementById('sgTy').textContent);
  const before = await v('sgY');
  await unit('th');
  ok(
    'единица из списка меняет подписи, числа те же',
    (await names()) === 'т/ч|т/ч' && (await v('sgY')) === before && /10\.0 \.\.\. |т\/ч/.test(await code()),
    await names(),
  );
  await p.tap('#sgUnit');
  const rows = await p.evaluate(() =>
    [...document.querySelectorAll('.u-grid .btn')].map((e) => {
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), cut: e.scrollWidth > e.clientWidth };
    }),
  );
  ok(
    'список единиц: одна сетка, три колонки',
    new Set(rows.map((r) => r.x)).size === 3 && new Set(rows.map((r) => r.w + '×' + r.h)).size === 1 && !rows.some((r) => r.cut),
    JSON.stringify(rows[0]),
  );
  ok(
    'список единиц помещается на экран',
    await p.evaluate(() => document.getElementById('units').scrollHeight <= document.getElementById('units').clientHeight),
  );
  if (axe) {
    await p.evaluate(axe);
    const r = await p.evaluate(() => window.axe.run(document.getElementById('units'), { resultTypes: ['violations'] }));
    ok('axe, список единиц', !r.violations.length, r.violations.map((x) => x.id).join());
  }
  await p.tap('#unitsX');
  ok('крестик закрывает, единица та же', !(await p.isVisible('#units')) && (await names()) === 'т/ч|т/ч');
  ok('поле своей единицы скрыто', !(await p.isVisible('#sgOwn')));
  await unit('own');
  ok('своя единица: поле на месте списка, курсор в нём', await p.evaluate(() => document.activeElement.id === 'sgOwn'));
  await p.fill('#sgOwn', '<img src=x o');
  ok('своя единица: только текст', (await p.locator('#signal img').count()) === 0 && (await names()).startsWith('<img src=x o|'));
  await p.fill('#sgOwn', '');
  ok('пустая своя единица', (await names()) === 'значение|значение');
  await p.fill('#sgOwn', 'об/мин');
  await p.reload();
  ok('своя единица сохраняется', (await names()) === 'об/мин|об/мин' && (await p.isVisible('#sgOwn')) && (await v('sgY')) === before);
  await unit('bar');
  ok('и список снова рядом', (await names()) === 'бар|бар' && !(await p.isVisible('#sgOwn')));
  for (const [was, name] of [
    ['кПа', 'кПа'],
    ['л/с', 'л/с'],
    [undefined, '%'],
  ]) {
    await p.evaluate(
      (u) =>
        localStorage.setItem(
          'pid-signals',
          JSON.stringify({ sig: 'ma4', by: 'sgX', v: { sgLo: '0', sgHi: '16', sgX: '10,5', sgUnit: u } }),
        ),
      was,
    );
    await p.reload();
    ok(`единица из версии 1.8: ${was}`, (await names()) === `${name}|${name}`, await names());
  }
  await p.reload();
  ok(
    'после перезапуска всё на месте',
    (await p.isVisible('#signal')) && (await v('sgX')) === '10,5' && (await v('sgHi')) === '16' && (await v('sgY')) === '6,5',
    await v('sgY'),
  );

  /* NAMUR NE 43: which zone is marked */
  const zone = async (x) => {
    await p.fill('#sgX', x);
    return p.evaluate(() => [...document.querySelectorAll('#sgNe tr')].findIndex((e) => e.hasAttribute('aria-current')));
  };
  const zones = [];
  for (const x of ['22', '21', '20,99', '20,51', '20,5', '12', '3,8', '3,79', '3,61', '3,6', '0']) zones.push(await zone(x));
  ok('пороги NAMUR по току', zones.join() === '0,0,-1,-1,1,1,1,-1,-1,2,2', zones.join());
  const ne = await p.$$eval('#sgNe tr', (l) => l.map((e) => e.cells[1].textContent));
  ok('пороги NAMUR в кодах', ne.join('|') === '≥ 29376|−346…28512|≤ −691', ne.join('|'));
  await sig('ma0');
  ok('у других сигналов NAMUR нет', !(await p.isVisible('#sgNeBox')));
  await sig('ma4');
  await p.fill('#sgX', '10,5');

  /* An output: [code, mA or V] of the tables for S7-1500, S7-300 and S7-1200; null: depends on the module */
  await p.tap('[data-dir=out]');
  ok(
    'выход: пример 50 % = 12 мА',
    (await v('sgY')) === '50' && (await v('sgN')) === '13824' && (await v('sgX')) === '12' && (await names()) === '%|%',
  );
  const order = () =>
    p.evaluate(
      () =>
        [...document.querySelectorAll('#signal .sig3 b')].map((e) => e.textContent).join() +
        '|' +
        [...document.querySelectorAll('#sgTabBox th')]
          .filter((e) => !e.hidden)
          .map((e) => e.textContent)
          .join(),
    );
  ok('выход: %, код, мА в полях и в таблице', (await order()) === '%,Код ПЛК,мА|%,Код,мА', await order());
  ok(
    'выход: единица только %',
    (await p.isDisabled('#sgUnit')) && (await p.textContent('#sgUnit')) === '%' && !(await p.isVisible('#sgUnit svg')),
  );
  ok('у выхода нет порогов NAMUR', !(await p.isVisible('#sgNeBox')) && !(await p.isVisible('#sgDead')));
  const OUT = {
    ma4: [
      [27648, 20],
      [20736, 16],
      [0, 4],
      [-6912, 0],
      [-6913, 0],
      [32511, 22.81],
      [32512, null],
    ],
    ma0: [
      [27648, 20],
      [20736, 15],
      [0, 0],
      [-1, 0],
      [32511, 23.52],
      [32767, null],
    ],
    v10: [
      [27648, 10],
      [20736, 7.5],
      [0, 0],
      [-100, 0],
      [32511, 11.76],
      [32512, null],
    ],
    v1: [
      [27648, 5],
      [20736, 4],
      [0, 1],
      [-6912, 0],
      [-6913, 0],
      [32511, 5.7],
      [32512, null],
    ],
    pm10: [
      [27648, 10],
      [-20736, -7.5],
      [0, 0],
      [-27648, -10],
      [-32512, -11.76],
      [32511, 11.76],
      [-32513, null],
    ],
  };
  for (const s in OUT) {
    await sig(s);
    const wrong = [];
    for (const [n, x] of OUT[s]) {
      await p.fill('#sgN', String(n));
      const got = await v('sgX');
      if (x === null ? got !== '' : got === '' || Math.abs(+got.replace(',', '.') - x) > 0.006) wrong.push(`${n} → ${got}, надо ${x}`);
    }
    ok(`выход ${s}: по таблицам Siemens`, !wrong.length, wrong.join('; '));
  }
  await sig('ma4');
  ok('выход: выше диапазона', /ET 200SP не больше 21 мА/.test(await state('#sgY', '110')), await say());
  ok('выход: ниже 4 мА', /ET 200SP не ниже 3,6 мА/.test(await state('#sgY', '-5')), await say());
  ok('выход: Overflow', /^Overflow: .*SM 332 снимает выход до нуля/.test(await state('#sgN', '32600')), await say());
  await p.fill('#sgY', '200');
  ok('выход: код не помещается в INT', (await p.getAttribute('#sgY', 'aria-invalid')) === 'true' && /INT/.test(await say()), await say());
  await p.fill('#sgX', '25');
  ok('выход: такого тока не бывает', /от 0 до 22,81 мА/.test(await say()), await say());
  await p.fill('#sgX', '4,8');
  ok('выход: ток в проценты', (await v('sgY')) === '5' && (await v('sgN')) === '1382', `${await v('sgY')} ${await v('sgN')}`);
  ok(
    'выход: SCL',
    (await code()).includes('NORM_X(MIN := 0.0, VALUE := #value, MAX := 100.0)') &&
      (await code()).includes('LIMIT(MN := 0.0, IN := #norm, MX := 1.0)') &&
      (await code()).includes('SCALE_X(MIN := 0, VALUE := #norm, MAX := 27648)'),
  );
  ok('выход: формула', (await p.textContent('#sgForm')) === 'значение / 100 · 27648', await p.textContent('#sgForm'));
  await five('выход');
  await p.fill('#sgX', '4,8');
  ok('между точками ни одна не выбрана', !(await p.locator('#sgFive [aria-pressed=true]').count()));
  ok('выход: пять точек', (await p.locator('#sgRows tr').count()) === 5);
  await p.fill('#sgLo', '100');
  await p.fill('#sgHi', '0');
  ok(
    'выход: обратная шкала',
    (await v('sgX')) === '4,8' && (await v('sgY')) === '95' && (await code()).includes('VALUE := 1.0 - #norm'),
    await v('sgY'),
  );
  await p.reload();
  ok('выход запоминается', (await v('sgX')) === '4,8' && (await p.getAttribute('[data-dir=out]', 'aria-pressed')) === 'true');
  await p.tap('[data-dir=in]');
  ok('вход: мА, код, единица', /^мА,Код ПЛК,%\|мА,Код,%,Шкала$/.test(await order()) && !(await p.isDisabled('#sgUnit')), await order());
  ok('у входа свои числа', (await v('sgX')) === '10,5' && (await v('sgHi')) === '16' && (await names()) === '%|%', await v('sgX'));

  await p.tap('#menuBtn');
  await p.tap('#srcBtn');
  ok('источники открываются из меню', (await p.isVisible('#src')) && !(await p.isVisible('#menu')) && !(await p.isVisible('#signal')));
  ok(
    'источники: у каждого документа издание',
    await p.evaluate(() =>
      [...document.querySelectorAll('.docs li')].every((e) =>
        /(\d\d[./]|PN\w+, |Technology, |Ltd., |\/EN, |Ausgabe |издани[ея] [\d.]+, |издания \d+ \(|с\. [\d–]+, )(19|20)\d\d|FAQ, SIOS|Не документация/.test(
          e.textContent,
        ),
      ),
    ),
  );
  ok('ссылки только здесь', await p.evaluate(() => [...document.querySelectorAll('a[href^=http]')].every((a) => a.closest('#src'))));
  await p.goBack();
  ok('«Назад» возвращает в раздел', await p.isVisible('#signal'));
  for (const w of [320, 360, 393, 768, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    const r = await p.evaluate(() => ({
      wide:
        document.documentElement.scrollWidth > innerWidth ||
        [...document.querySelectorAll('#signal .tw')].some((e) => e.scrollWidth > e.clientWidth),
      cut: [...document.querySelectorAll('nav.toc a, #signal button, #signal input, #signal label')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent || e.id),
      small: [...document.querySelectorAll('nav button')].filter((e) => e.getBoundingClientRect().height < 32).length,
    }));
    ok(`${w} px: ничего не обрезано`, !r.wide && !r.cut.length && !r.small, JSON.stringify(r));
  }
  /* Rows of fields and columns of numbers: one height, one width, one middle, the same number of decimals */
  const uneven = () =>
    p.evaluate(() => {
      const seen = (e) => e.getBoundingClientRect().height > 0,
        mid = (e) => {
          const g = document.createRange();
          g.selectNodeContents(e);
          const r = (e.matches('input, button') ? e : g).getBoundingClientRect();
          return r.x + r.width / 2;
        },
        near = (l) => Math.max(...l) - Math.min(...l) < 1.1,
        out = [];
      for (const t of [...document.querySelectorAll('#signal table')].filter(seen)) {
        const th = [...t.tHead.rows[0].cells].filter(seen);
        if (!near(th.map((e) => e.getBoundingClientRect().width))) out.push('ширина столбцов');
        th.forEach((h, i) => {
          const td = [...t.tBodies[0].rows].map((r) => r.cells[i]).filter((e) => e.textContent);
          const box = (e) => e.querySelector('span')?.getBoundingClientRect() || { x: mid(e), width: 0 };
          if (!near([mid(h), ...td.map((e) => box(e).x + box(e).width / 2)])) out.push(`ось: ${h.textContent}`);
          if (td[0].querySelector('span') && new Set(td.map((e) => e.textContent.split(/[.,]/)[1]?.length)).size > 1)
            out.push(`знаки: ${h.textContent}`);
        });
      }
      for (const row of ['#signal .fields', '#signal .sig3']) {
        const l = [...document.querySelectorAll(`${row} > *`)].map((e) => [
          e.querySelector('b') || (e.matches('label') ? e.firstChild : e.querySelector('label')),
          e.querySelector('input:not([hidden]), button'),
        ]);
        const y = (k) => l.map((x) => (k ? x[1] : x[0].parentNode).getBoundingClientRect().top);
        if (!near(y(0)) || !near(y(1))) out.push('высота: ' + row);
        if (
          row === '#signal .sig3' &&
          !l.every(([b, e]) => near([b.getBoundingClientRect().x + b.getBoundingClientRect().width / 2, mid(e)]))
        )
          out.push('подписи: ' + row);
      }
      return out.join('; ');
    });
  for (const w of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    const bad = [];
    for (const [dir, u] of [
      ['in', 'pct'],
      ['in', 'mmH2O'],
      ['in', 'own'],
      ['out', ''],
    ]) {
      await p.tap(`[data-dir=${dir}]`);
      if (u) await unit(u);
      if (u === 'own') await p.fill('#sgOwn', 'кВт·ч/сутки1');
      for (const s of ['ma4', 'v10', 'pm10']) {
        await sig(s);
        const e = await uneven();
        if (e) bad.push(`${dir} ${u} ${s}: ${e}`);
      }
    }
    ok(`${w} px: поля и таблицы ровные`, !bad.length, bad.join(' | '));
  }
  if (axe) {
    await p.evaluate(axe);
    for (const ui of ['dark', 'light']) {
      await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
      const r = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
      ok(`axe, ${ui}`, !r.violations.length, r.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
    }
  }
  ok('нет ошибок скриптов', !errs.length, errs.join('; '));
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
