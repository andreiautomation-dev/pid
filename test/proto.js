/* The protocol of a loop, against a calculation written anew: node test/proto.js index.html axe.min.js */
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
const SIG = { ma4: [4, 20], ma0: [0, 20], v10: [0, 10], v1: [1, 5], pm10: [-10, 10] };
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    p = await (await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })).newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=signal]');
  await p.tap('nav [data-tab=proto]');
  const pick = (s) => p.tap(`#proto [data-${s}]`);
  const cell = (r, c) => `#pcRows [data-r="${r}"][data-c="${c}"]`;
  const num = (s) => (s === '' ? null : +s.replace(',', '.').replace('−', '-'));
  const fill = async (values, c = 1) => {
    for (const [i, x] of values.entries()) await p.fill(cell(i, c), x === null ? '' : String(x).replace('.', ','));
  };
  const read = () =>
    p.evaluate(() => {
      const e = [...document.querySelectorAll('#pcRows :is(input, output)')].map((e) => e.value);
      return [0, 1, 2, 3, 4].map((r) => e.slice(4 * r, 4 * r + 4));
    });
  const pill = () => p.textContent('#pcPill');
  const say = async () => (await p.textContent('#pcSay')).replace(/\u00a0/g, ' ');
  const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('pid-proto-saved')));

  ok('сначала пусто: нечего сохранять', (await p.isDisabled('#pcSave')) && !(await p.isVisible('#pcPill')) && /Измерено/.test(await say()));
  ok('точки 4, 8, 12, 16, 20 мА', (await read()).map((r) => r[0]).join() === '4,8,12,16,20', await read());

  /* Every kind of check with every signal: the measured value is off by a known part of the span */
  const OFF = [0.1, -0.2, 0.35, -0.41, 0.05];
  for (const kind of ['in', 'out', 'dev'])
    for (const [sig, [a, z]] of Object.entries(SIG)) {
      await pick(`kind=${kind}`);
      await pick(`sig=${sig}`);
      const [lo, hi] = { in: [-50, 350], out: [0, 100], dev: [16, 0] }[kind];
      await p.fill('#pcLo', String(lo));
      await p.fill('#pcHi', String(hi));
      const [from, to] =
        kind === 'in'
          ? [
              [a, z],
              [lo, hi],
            ]
          : [
              [lo, hi],
              [a, z],
            ];
      const part = [0, 0.25, 0.5, 0.75, 1],
        must = part.map((q) => to[0] + q * (to[1] - to[0]));
      await fill(must.map((m, i) => +(m + (OFF[i] / 100) * Math.abs(to[1] - to[0])).toFixed(6)));
      const wrong = (await read()).filter(
        (r, i) =>
          Math.abs(num(r[0]) - (from[0] + part[i] * (from[1] - from[0]))) > 1e-6 ||
          Math.abs(num(r[1]) - must[i]) > 0.006 ||
          Math.abs(num(r[3]) - OFF[i]) > 0.0051,
      );
      ok(
        `${kind}, ${sig}: расчёт и ошибка`,
        !wrong.length && (await pill()) === 'Годен' && /до 0,41 %/.test(await say()),
        wrong.join(' | ') + (await say()),
      );
    }

  await pick('kind=in');
  await pick('sig=ma4');
  await p.fill('#pcLo', '0');
  await p.fill('#pcHi', '10');
  await fill([0, 2.5, 5, 7.5, 10]);
  await p.fill(cell(2, 0), '12,08');
  await p.locator(cell(2, 0)).blur();
  ok('своя точка 12,08 мА: расчёт 5,050', (await read())[2].join() === '12,08,5,050,5,−0,50', (await read())[2]);
  ok('ошибка ровно в допуск: годен', (await pill()) === 'Годен', await pill());
  await p.fill('#pcTol', '0,49');
  ok(
    'чуть строже: не годен, ячейка отмечена',
    (await pill()) === 'Не годен' && (await p.locator('#pcRows .over').count()) === 1,
    await pill(),
  );
  await p.fill('#pcTol', '-1');
  ok(
    'допуск меньше нуля: ошибка',
    (await p.getAttribute('#pcTol', 'aria-invalid')) === 'true' && (await p.isDisabled('#pcSave')) && /допуск/.test(await say()),
    await say(),
  );
  await p.fill('#pcTol', '0,5');
  await p.fill(cell(2, 0), '');
  await p.locator(cell(2, 0)).blur();
  await p.waitForTimeout(50);
  ok('стёртая точка снова точная', (await p.inputValue(cell(2, 0))) === '12', await p.inputValue(cell(2, 0)));
  await p.fill(cell(4, 1), '');
  ok('четыре точки из пяти', (await pill()) === 'Не все точки' && !(await p.isDisabled('#pcSave')), await pill());
  await p.fill(cell(4, 1), '1,2,3');
  ok(
    'не число: ошибка',
    (await p.getAttribute(cell(4, 1), 'aria-invalid')) === 'true' && (await p.isDisabled('#pcSave')) && /не число/.test(await say()),
    await say(),
  );
  await p.fill(cell(4, 1), '10,02');
  await p.fill('#pcHi', '0');
  ok(
    'пустая шкала: ошибка',
    (await p.getAttribute('#pcHi', 'aria-invalid')) === 'true' && /разными/.test(await say()) && (await p.isDisabled('#pcSave')),
  );
  await p.fill('#pcHi', '10');
  await p.tap('#pcUnit');
  await p.tap('#units [data-unit=bar]');
  ok(
    'единица из общего списка',
    (await p.textContent('#pcUnit')).trim() === 'бар' && (await p.getAttribute('#sgUnit', 'value')) === 'pct',
    await p.textContent('#pcUnit'),
  );
  await pick('kind=out');
  ok('у выхода свои измерения', (await read())[0][2] !== '0', (await read())[0]);
  await pick('kind=in');
  ok('у входа прежние', (await read())[4].join() === '20,10,000,10,02,+0,20', (await read())[4]);

  /* Saved */
  await p.fill('#pcTag', '<img src=x onerror=alert(1)>');
  await p.tap('#pcSave');
  let kept = await stored();
  ok(
    'сохранены факты',
    kept.length === 1 &&
      kept[0].kind === 'in' &&
      kept[0].lo === 0 &&
      kept[0].hi === 10 &&
      kept[0].unit === 'bar' &&
      JSON.stringify(kept[0].points) === '[[null,0],[null,2.5],[null,5],[null,7.5],[null,10.02]]',
    JSON.stringify(kept),
  );
  ok('тег остаётся текстом', (await p.locator('#pcSaved img').count()) === 0 && (await p.textContent('#pcSaved summary')).includes('<img'));
  ok(
    'черновик пуст, шкала осталась',
    (await p.inputValue('#pcTag')) === '' && (await read())[0][2] === '' && (await p.inputValue('#pcHi')) === '10',
  );
  await p.fill('#pcTag', 'TT.102');
  await fill([0.2, null, 5, null, 10]);
  await p.tap('#pcSave');
  await p.reload();
  const heads = await p.evaluate(() => [...document.querySelectorAll('#pcSaved summary')].map((e) => e.innerText.replace(/\s+/g, ' ')));
  ok(
    'после перезагрузки оба, новый сверху',
    heads.length === 2 && /^TT\.102 \d\d\.\d\d\.\d{4}, \d\d:\d\d Не годен$/.test(heads[0]),
    heads.join(' | '),
  );
  await p.tap('#pcSaved summary');
  const rows = await p.evaluate(() =>
    [...document.querySelectorAll('#pcSaved details:first-child tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()),
  );
  ok(
    'таблица записи',
    rows.join('|') === '4 0,000 0,200 +2,00|8 2,500 — —|12 5,000 5,000 0,00|16 7,500 — —|20 10,000 10,000 0,00',
    rows.join('|'),
  );
  const facts = await p.evaluate(() => document.querySelector('#pcSaved details .facts').innerText.replace(/\s+/g, ' '));
  ok('сигнал, шкала, допуск', facts === 'Вход 4–20 мА Шкала 0…10 бар Допуск ±0,5 %', facts);
  await p.fill('#pcHi', '99');
  ok('запись от черновика не зависит', (await stored())[0].hi === 10);

  await p.tap('#menuBtn');
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  await p.evaluate(() => window.pidApp.show('proto'));
  ok(
    'сброс: поля исходные, протоколы целы',
    (await p.inputValue('#pcHi')) === '100' && (await p.locator('#pcSaved details').count()) === 2,
    await p.inputValue('#pcHi'),
  );
  await p.tap('#pcSaved summary');
  const del = p.locator('#pcSaved details:first-child .btn');
  await del.tap();
  ok('первое касание «Удалить» только спрашивает', /ещё раз/.test(await del.textContent()) && (await stored()).length === 2);
  await del.tap();
  kept = await stored();
  ok(
    'второе удаляет только эту запись',
    kept.length === 1 && kept[0].tag.startsWith('<img') && (await p.locator('#pcSaved details').count()) === 1,
  );

  await fill([0, 25, 50, 75, 100]);
  await p.evaluate(() => {
    window.keep = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await p.tap('#pcSave');
  ok(
    'нет места: сказано, введённое на месте',
    /Не сохранилось/.test(await p.textContent('#toast')) &&
      (await read())[4][2] === '100' &&
      (await p.locator('#pcSaved details').count()) === 1,
  );
  await p.evaluate(() => (Storage.prototype.setItem = window.keep));

  /* Two windows: neither may lose what the other has saved */
  const two = await p.context().newPage();
  await two.goto(p.url());
  await two.evaluate(() => window.pidApp.show('proto'));
  const add = async (g, tag) => {
    await g.fill('#pcTag', tag);
    await g.fill(cell(0, 1), '0');
    await g.evaluate(() => document.getElementById('pcSave').click());
  };
  await add(p, 'P-1');
  await add(p, 'P-2');
  await add(two, 'P-3');
  await add(p, 'P-4');
  const tags = async () => (await stored()).map((x) => x.tag).join();
  ok('два окна: целы все записи', (await tags()).startsWith('P-4,P-3,P-2,P-1,<img'), await tags());
  await two.waitForFunction(() => document.querySelectorAll('#pcSaved details').length === 5);
  await two.evaluate(() => {
    const b = [...document.querySelectorAll('#pcSaved details')].find((e) => e.textContent.includes('P-2')).querySelector('.btn');
    b.click();
    b.click();
  });
  ok('удаление в одном окне не трогает другие записи', (await tags()).startsWith('P-4,P-3,P-1,<img'), await tags());
  await two.close();

  await p.evaluate(() => {
    localStorage.setItem('pid-proto', '{"kind":"x","sig":"nope","v":{"pcHi":7,"unit":"zz"},"typed":{"in":[["5"],null,["a","b"]]}}');
    localStorage.setItem(
      'pid-proto-saved',
      '[null,{"kind":"in"},{"kind":"in","sig":"ma4","at":2,"lo":0,"hi":10,"tol":1,"unit":"bar","points":[1,2,3,4,5]},{"kind":"in","sig":"ma4","at":1,"lo":0,"hi":10,"tol":1,"unit":"zz","points":[[null,1],[null,2]]},7]',
    );
  });
  await p.reload();
  ok(
    'испорченная запись не мешает',
    (await p.inputValue('#pcHi')) === '100' && (await p.locator('#pcSaved details').count()) <= 1,
    errs.join(),
  );
  await p.evaluate(() => localStorage.setItem('pid-proto-saved', '{"a":1}'));
  await p.reload();
  ok('и чужая тоже', (await p.isVisible('#pcRows')) && (await p.locator('#pcSaved details').count()) === 0);

  await p.evaluate(() => localStorage.removeItem('pid-proto'));
  await p.reload();
  await p.fill('#pcTag', 'LT-1');
  await p.fill('#pcLo', '-1000');
  await p.fill('#pcHi', '10000');
  await p.tap('#pcUnit');
  await p.tap('#units [data-unit=mmH2O]');
  await fill([-999.5, 1750, 4500, 7250, 10012]);
  await p.tap('#pcSave');
  await fill([-999.5, 1750, 4500, 7250, 10012]);
  await p.tap('#pcSaved summary');
  for (const width of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width, height: 740 });
    const out = [];
    for (const s of ['kind=in', 'kind=out', 'kind=dev']) {
      await pick(s);
      const e = await p.evaluate(() => {
        const r = [];
        if (document.documentElement.scrollWidth > innerWidth) r.push('шире экрана');
        for (const e of document.querySelectorAll('#proto :is(button, b, b span, input, output, th, td, summary)'))
          if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
            r.push('обрезано ' + (e.value || e.textContent));
        for (const g of document.querySelectorAll('#proto :is(.duo, .points, .choices, .sig3, .seg)')) {
          const at = {};
          for (const e of g.querySelectorAll(':is(input, output, button):not([hidden])')) {
            const q = e.getBoundingClientRect();
            (at[Math.round(q.y)] ||= []).push(q);
          }
          const all = Object.values(at).flat(),
            even = (k) => Math.max(...all.map((q) => q[k])) - Math.min(...all.map((q) => q[k])) < 1.1;
          if (!even('width') || !even('height')) r.push('неровно ' + g.className);
        }
        const th = [...document.querySelectorAll('#pcSaved th')].map((e) => e.getBoundingClientRect().width);
        if (Math.max(...th) - Math.min(...th) > 1) r.push('столбцы записи');
        if (document.querySelector('#pcSaved thead').offsetHeight > 58) r.push('заголовок записи в три строки');
        return r.join();
      });
      if (e) out.push(s + ': ' + e);
    }
    ok(`${width} px: ровно`, !out.length, out.join(' | '));
  }
  const phone = await (await b.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).newPage();
  await phone.goto(p.url());
  const modes = await phone.evaluate(() =>
    ['pcLo', 'pcHi', 'gP', 'gT', 'sCold', 'y0', 'inK', 'sgLo', 'wI', 'pcTol'].map((id) => document.getElementById(id).inputMode),
  );
  ok('iPhone: клавиатура с минусом там, где он бывает', modes.join() === 'text,'.repeat(9) + 'decimal', modes.join());
  await phone.close();
  if (axe) {
    await p.evaluate(axe);
    await p.waitForFunction(() => getComputedStyle(document.getElementById('toast')).opacity === '0');
    for (const ui of ['dark', 'light']) {
      await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
      const v = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
      ok(`axe, ${ui}`, !v.violations.length, v.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
    }
  }
  ok('нет ошибок скриптов', !errs.length, errs.join('; '));
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
