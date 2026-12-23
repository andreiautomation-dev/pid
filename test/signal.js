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
  const b = await chromium.launch(),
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
    sig = (s) => p.tap(`[data-sig=${s}]`);
  ok('открывается с примером 12 мА', (await v('sgX')) === '12' && (await v('sgN')) === '13824' && (await v('sgY')) === '5');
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
  await p.selectOption('#sgUnit', 'C');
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
      return y('.sig3') < y('#sgTabBox') && y('#sgTabBox') < y('#sgCodeBox') && !document.querySelector('#sgCodeBox').open;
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
  await p.selectOption('#sgUnit', 'th');
  ok(
    'единица из списка меняет подписи, числа те же',
    (await names()) === 'т/ч|т/ч' && (await v('sgY')) === before && /10\.0 \.\.\. |т\/ч/.test(await code()),
    await names(),
  );
  ok('поле своей единицы скрыто', !(await p.isVisible('#sgOwn')));
  await p.selectOption('#sgUnit', 'own');
  ok('своя единица: поле на месте списка, курсор в нём', await p.evaluate(() => document.activeElement.id === 'sgOwn'));
  await p.fill('#sgOwn', '<img src=x o');
  ok('своя единица: только текст', (await p.locator('#signal img').count()) === 0 && (await names()).startsWith('<img src=x o|'));
  await p.fill('#sgOwn', '');
  ok('пустая своя единица', (await names()) === 'значение|значение');
  await p.fill('#sgOwn', 'об/мин');
  await p.reload();
  ok('своя единица сохраняется', (await names()) === 'об/мин|об/мин' && (await p.isVisible('#sgOwn')) && (await v('sgY')) === before);
  await p.selectOption('#sgUnit', 'bar');
  ok('и список снова рядом', (await names()) === 'бар|бар' && !(await p.isVisible('#sgOwn')));
  for (const [was, name] of [
    ['кПа', 'кПа'],
    ['л/с', 'л/с'],
    [undefined, 'бар'],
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

  await p.tap('#menuBtn');
  await p.tap('#srcBtn');
  ok('источники открываются из меню', (await p.isVisible('#src')) && !(await p.isVisible('#menu')) && !(await p.isVisible('#signal')));
  ok(
    'источники: у каждого документа издание',
    await p.evaluate(() => [...document.querySelectorAll('.docs li')].every((e) => /\d\d\/20\d\d/.test(e.textContent))),
  );
  ok('ссылки только здесь', await p.evaluate(() => [...document.querySelectorAll('a[href^=http]')].every((a) => a.closest('#src'))));
  await p.goBack();
  ok('«Назад» возвращает в раздел', await p.isVisible('#signal'));
  for (const w of [320, 360, 393, 768, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    const r = await p.evaluate(() => ({
      wide: document.documentElement.scrollWidth > innerWidth,
      cut: [...document.querySelectorAll('nav.toc a, #signal button, #signal input, #signal label')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent || e.id),
      small: [...document.querySelectorAll('nav button')].filter((e) => e.getBoundingClientRect().height < 32).length,
    }));
    ok(`${w} px: ничего не обрезано`, !r.wide && !r.cut.length && !r.small, JSON.stringify(r));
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
