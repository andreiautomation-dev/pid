/* The second ways to the same number: linked fields typed from every side, bits and bytes, copy buttons, a new row, memory of a level.
   node test/ways.js index.html */
const { chromium } = require('playwright'),
  path = require('path');
const page = 'file://' + path.resolve(process.argv[2]);
let bad = 0;
const ok = (name, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + name, good ? '' : ` [${got}]`);
};
(async () => {
  const b = await chromium.launch(),
    c = await b.newContext({ viewport: { width: 393, height: 851 }, permissions: ['clipboard-read', 'clipboard-write'] }),
    p = await c.newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.waitForFunction(() => window.pidBox);

  /* ---------- calculations: type a number, take what a linked field shows, type that there: the first number comes back ---------- */
  const tools = await p.evaluate(() => {
    window.pidApp.show('tools');
    const all = [...document.querySelectorAll('#tools [data-part]')],
      out = [];
    for (const part of all) {
      part.click();
      for (const t of document.querySelectorAll('#tools [data-tool]'))
        if (t.checkVisibility()) out.push([part.dataset.part, t.dataset.tool]);
    }
    return out;
  });
  let pairs = 0;
  for (const [part, tool] of tools) {
    const r = await p.evaluate(
      ([part, tool]) => {
        const click = (s) => document.querySelector(`#tools ${s}`).click(),
          num = (e) => Number(e.value.replace(',', '.')),
          type = (e, x) => {
            e.value = String(x).replace('.', ',');
            e.dispatchEvent(new Event('input', { bubbles: true }));
          },
          wrong = [];
        let n = 0;
        click(`[data-part=${part}]`);
        click(`[data-tool=${tool}]`);
        const fields = () => [...document.querySelectorAll('#tools input[type=text]')].filter((e) => e.checkVisibility() && e.id && num(e));
        /* The groups of buttons of this calculation: every choice of each one */
        const groups = [...document.querySelectorAll('#tools .seg, #tools .choices')]
          .filter((g) => g.checkVisibility() && !g.querySelector('[data-part], [data-tool]'))
          .map((g) => [...g.querySelectorAll('button')]);
        for (const button of [null, ...groups.flat()]) {
          button?.click();
          for (const e of fields()) {
            const before = new Map(fields().map((q) => [q, q.value])),
              x = +(num(e) * 0.97).toPrecision(3);
            type(e, x);
            for (const q of fields())
              if (q !== e && q.value && q.value !== before.get(q)) {
                const there = q.value;
                type(q, there);
                n++;
                /* Shown numbers are rounded, so a small difference is allowed */
                if (!(Math.abs(num(e) / x - 1) < 0.012)) wrong.push(`${e.id} ${x}, ${q.id} ${there}: ${e.value}`);
                type(e, x);
              }
            type(e, before.get(e));
          }
        }
        return [n, wrong];
      },
      [part, tool],
    );
    pairs += r[0];
    ok(`${tool}: связанные поля сходятся, ${r[0]}`, !r[1].length, r[1].slice(0, 4).join(' | '));
  }
  ok('связанных пар не меньше 60', pairs >= 60, pairs);

  /* ---------- a new row of the 24 V supply ---------- */
  await p.evaluate(() => document.querySelector('#bRows').closest('[data-for]') && window.pidApp.show('tools'));
  await p.evaluate(() => {
    const at = document.getElementById('bRows').closest('[data-for^="tool="]').dataset.for.split('=')[1],
      button = document.querySelector(`#tools [data-tool="${at}"]`);
    document.querySelector(`#tools [data-part="${button.closest('[data-for]').dataset.for.split('=')[1]}"]`).click();
    button.click();
  });
  const rows = () => p.locator('#bRows input').count(),
    had = await rows();
  await p.click('#bAdd');
  ok(
    'строка питания добавлена, курсор в ней',
    (await rows()) === had + 3 && (await p.evaluate(() => !!document.activeElement.closest('#bRows'))),
  );

  /* ---------- data types ---------- */
  await p.evaluate(() => window.pidApp.show('types'));
  const val = (id) => p.inputValue('#' + id);
  await p.click('#types [data-size="16"]');
  await p.fill('#wI', '4660'); /* 16#1234 */
  await p.click('#tyBytes');
  ok('WORD: байты местами', (await val('wH')).endsWith('3412') && (await val('wI')) === '13330', await val('wH'));
  await p.fill('#wB', '-123');
  ok('BCD с минусом: 16#F123', (await val('wH')).endsWith('F123'), await val('wH'));
  await p.fill('#wH', '16#8000');
  ok('16#8000 = −32768', (await val('wI')).replace('−', '-') === '-32768' && (await val('wU')) === '32768', await val('wI'));
  await p.fill('#wI', '0');
  await p.locator('#tyBits button:visible').first().click();
  ok('старший бит: 16#8000', (await val('wH')).endsWith('8000'), await val('wH'));
  await p.locator('#tyBits button:visible').last().click();
  ok('младший бит: 16#8001', (await val('wH')).endsWith('8001'), await val('wH'));
  await p.click('#types [data-size="32"]');
  await p.fill('#dH', '12345678');
  const hex = async () => (await val('dH')).replace(/^.*#/, '').replace(/[_ ]/g, '');
  await p.click('#tyBytes');
  ok('DWORD: байты местами в каждом слове', (await hex()) === '34127856', await hex());
  await p.click('#tyWords');
  ok('DWORD: слова местами', (await hex()) === '78563412', await hex());
  await p.fill('#dR', '1');
  ok('REAL 1,0 = 16#3F800000', (await hex()) === '3F800000', await hex());
  await p.fill('#dA', '16576'); /* 16#40C0 */
  await p.fill('#dL', '0');
  ok('два слова дают REAL 6,0', (await hex()) === '40C00000' && +(await val('dR')).replace(',', '.') === 6, await val('dR'));
  await p.fill('#dL', '43981');
  ok('младшее слово 43981 = 16#ABCD', (await hex()) === '40C0ABCD', await hex());

  /* ---------- Modbus numbers in both forms ---------- */
  await p.evaluate(() => window.pidApp.show('nets'));
  await p.evaluate(() =>
    document
      .querySelector(
        `#nets [data-part="${document.getElementById('mbNum').closest('[data-for]').dataset.for.split('=')[1].split('|')[0]}"]`,
      )
      .click(),
  );
  for (const [number, addr] of [
    ['40001', '0'],
    ['400001', '0'],
    ['465535', '65534'],
    ['30010', '9'],
    ['10001', '0'],
    ['49999', '9998'],
  ]) {
    await p.fill('#mbNum', number);
    ok(`Modbus ${number}: адрес ${addr}`, (await val('mbAddr')) === addr, await val('mbAddr'));
  }
  for (const number of ['40000', '465537', '50001', 'abc']) {
    await p.fill('#mbNum', number);
    ok(`Modbus ${number}: ошибка`, (await p.getAttribute('#mbNum', 'aria-invalid')) === 'true');
  }

  /* ---------- copy buttons ---------- */
  const copied = () => p.evaluate(() => navigator.clipboard.readText());
  await p.evaluate(() => window.pidApp.show('tune'));
  await p.evaluate(() => document.getElementById('copyBtn').click());
  ok('скопированы коэффициенты', /Kp.*\d/s.test(await copied()), await copied());
  await p.evaluate(() => window.pidApp.show('signal'));
  await p.evaluate(() => document.getElementById('sgCopy').click());
  const scl = await p.textContent('#sgCode');
  ok('скопирован код масштабирования', scl.length > 40 && (await copied()) === scl);
  await p.evaluate(() => {
    window.pidApp.show('ref');
    const e = document.getElementById('siCopy');
    e.closest('details').open = true;
  });
  await p.waitForTimeout(100);
  await p.evaluate(() => document.getElementById('siCopy').click());
  ok('скопирован код для Siemens', (await copied()).includes('CtrlParams.Gain'), (await copied()).slice(0, 60));

  ok('ошибок на странице нет', !errs.length, errs.slice(0, 3).join('; '));
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.log('FAIL', e.stack);
  process.exit(1);
});
