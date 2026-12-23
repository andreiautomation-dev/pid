/* The converter of data types against Node's own reading of the bytes and the examples of the STEP 7 manual.
   node test/types.js index.html axe.min.js */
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
/* The same number in every type, counted here in another way than in the app */
const bcd = (h) => (/[a-f]/.test(h.slice(1)) ? '' : (h[0] >= '8' ? '-' : '') + Number(h.slice(1)));
const time = (h) => {
  if (/[a-f]/.test(h.slice(1))) return '';
  let cs = Number(h.slice(1)) * 10 ** (parseInt(h[0], 16) % 4); /* hundredths of a second */
  const part = (k) => {
    const v = Math.floor(cs / k);
    cs %= k;
    return v;
  };
  const p = [
    [part(360000), 'H'],
    [part(6000), 'M'],
    [part(100), 'S'],
    [cs * 10, 'MS'],
  ];
  return (
    'S5T#' +
    (p
      .filter((x) => x[0])
      .map((x) => x.join(''))
      .join('_') || '0MS')
  );
};
const want16 = (n) => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  const h = b.toString('hex');
  return { wH: h.toUpperCase(), wI: String(b.readInt16BE()), wU: String(n), wB: bcd(h), wT: time(h) };
};
const want32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  const h = b.toString('hex');
  return {
    dH: h.slice(0, 4).toUpperCase() + ' ' + h.slice(4).toUpperCase(),
    dI: String(b.readInt32BE()),
    dU: String(n),
    dA: String(b.readUInt16BE(0)),
    dL: String(b.readUInt16BE(2)),
    dB: bcd(h),
  };
};
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }),
    p = await ctx.newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=types]');
  const all = (s) =>
    p.evaluate((s) => Object.fromEntries([...document.querySelectorAll(`[data-of="${s}"] input`)].map((e) => [e.id, e.value])), s);
  const bits = () =>
    p.evaluate(() =>
      parseInt([...document.querySelectorAll('#tyBits button:not([hidden])')].map((e) => e.lastChild.textContent).join(''), 2),
    );
  const say = () => p.textContent('#tySay');
  const type = async (id, t) => {
    await p.fill('#' + id, t);
    return p.evaluate((id) => document.getElementById(id).hasAttribute('aria-invalid'), id);
  };

  ok('пример: REAL 10 = 4120 0000', (await all(32)).dR === '10' && (await all(32)).dH === '4120 0000' && (await bits()) === 0x41200000);
  /* Examples of the manual, 26.3.2 */
  for (const [id, t, field, want] of [
    ['dR', '3,141593', 'dH', '4049 0FDC'],
    ['dR', '1,414214', 'dH', '3FB5 04F7'],
    ['dR', '-1,5', 'dH', 'BFC0 0000'],
    ['dR', '1e10', 'dH', '5015 02F9'],
    ['dR', '3,402823e+38', 'dH', '7F7F FFFD'],
    ['dR', '0', 'dH', '0000 0000'],
    ['dI', '-500000', 'dH', 'FFF8 5EE0'],
    ['dB', '-9999999', 'dH', 'F999 9999'],
    ['dB', '1234567', 'dH', '0123 4567'],
    ['dH', '41200000', 'dR', '10'],
    ['dH', 'DW#16#4048_F5C3', 'dR', '3,14'],
    ['dH', '3dcccccd', 'dR', '0,1'],
    ['dH', '80000000', 'dR', '-0'],
    ['dH', '4B189680', 'dR', '1e+7'],
    ['dH', '38D1B717', 'dR', '0,0001'],
    ['dH', '00000001', 'dR', '1e-45'],
  ]) {
    const wrong = await type(id, t),
      got = (await all(32))[field];
    ok(`${id} ${t} → ${want}`, !wrong && got === want, got);
  }
  await p.fill('#dR', '10');
  await p.fill('#dL', '1');
  await p.fill('#dA', '16880');
  ok('слова собирают DWORD', (await all(32)).dH === '41F0 0001', (await all(32)).dH);
  await type('dH', '7F800000');
  ok('бесконечность', (await all(32)).dR === '' && /бесконечность/.test(await say()), await say());
  await type('dH', 'FFC00000');
  ok('не число', (await all(32)).dR === '' && /NaN/.test(await say()), await say());

  await p.tap('[data-size="16"]');
  ok('пример: 2127 = 127 с', (await all(16)).wT === 'S5T#2M_7S' && (await say()) === 'S5TIME: база 1 с, значение 127.', await say());
  for (const [id, t, field, want] of [
    ['wI', '44', 'wH', '002C'],
    ['wI', '-1', 'wH', 'FFFF'],
    ['wB', '310', 'wH', '0310'],
    ['wB', '-999', 'wH', 'F999'],
    ['wU', '65535', 'wI', '-1'],
    ['wT', 'S5T#127S', 'wH', '2127'],
    ['wT', 'S5T#2H_46M_30S', 'wH', '3999'],
    ['wT', '2h46m30s', 'wH', '3999'],
    ['wT', '1 м 30 с', 'wH', '1900'],
    ['wT', '90', 'wH', '1900'],
    ['wT', '9,99', 'wH', '0999'],
    ['wT', '10s', 'wH', '1100'],
    ['wT', '500мс', 'wH', '0050'],
    ['wT', '0', 'wH', '0000'],
    ['wH', 'W#16#3999', 'wT', 'S5T#2H_46M_30S'],
    ['wH', 'E127', 'wT', 'S5T#2M_7S'],
  ]) {
    const wrong = await type(id, t),
      got = (await all(16))[field];
    ok(`${id} ${t} → ${want}`, !wrong && got === want, got);
  }
  await type('wT', '20M_35S');
  ok('S5TIME: остаток отброшен и сказано', (await all(16)).wH === '3123' && /Округлено вниз: S5T#20M_30S/.test(await say()), await say());
  await p.tap('#wH');
  ok('после ввода видно, что хранится', (await all(16)).wT === 'S5T#20M_30S', (await all(16)).wT);

  /* Wrong input: the field is marked, the reason is told, the others are empty */
  for (const [size, l] of [
    [
      16,
      {
        wH: ['12345', 'G', ''],
        wI: ['32768', '1,5', '-'],
        wU: ['-1', '65536'],
        wB: ['1000', '-1000'],
        wT: ['2H_46M_31S', '1X', 'S5T#', '10000'],
      },
    ],
    [
      32,
      {
        dR: ['', '3,5e38', '1e-39', '0x10', 'abc'],
        dH: ['123456789'],
        dI: ['2147483648'],
        dU: ['4294967296'],
        dA: ['65536'],
        dB: ['10000000'],
      },
    ],
  ]) {
    await p.tap(`[data-size="${size}"]`);
    const wrong = [];
    for (const [id, texts] of Object.entries(l))
      for (const t of texts) {
        await p.fill('#' + id, size === 16 ? '1' : '2');
        const marked = await type(id, t),
          others = Object.entries(await all(size)).filter(([k]) => k !== id);
        if (!marked || !(await say()) || others.some(([, v]) => v) || !(await p.isDisabled('#tyBits button:not([hidden])')))
          wrong.push(`${id} ${t}`);
      }
    ok(`${size} бит: неверный ввод отмечен`, !wrong.length, wrong.join('; '));
    await p.fill(size === 16 ? '#wH' : '#dH', '0');
  }

  /* Many patterns: from HEX to all the fields and back from each field */
  for (const [size, want, id] of [
    [16, want16, 'wH'],
    [32, want32, 'dH'],
  ]) {
    await p.tap(`[data-size="${size}"]`);
    const list = [0, 1, 2 ** (size - 1), 2 ** size - 1];
    for (let i = 0, x = 12345; i < 400; i++) {
      x = (x * 1103515245 + 12345) % 2 ** 31;
      const d = String(x).padStart(9, '3');
      list.push(i % 2 ? (x * 2 + (i % 4 > 1)) % 2 ** size : parseInt((i % 4 ? 'F' : i % 3) + d.slice(0, size / 4 - 1), 16));
    }
    const got = await p.evaluate(
      ({ list, id, size }) => {
        const put = (id, t) => {
          const e = document.getElementById(id);
          e.value = t;
          e.dispatchEvent(new Event('input'));
        };
        const read = () => Object.fromEntries([...document.querySelectorAll(`[data-of="${size}"] input`)].map((e) => [e.id, e.value]));
        return list.map((n) => {
          put(id, n.toString(16));
          const all = read(),
            back = [];
          for (const [k, t] of Object.entries(all)) {
            if (!t || k === id || k === 'dA' || k === 'dL') continue;
            put(k, t);
            back.push([k, document.getElementById(id).value]);
            put(id, n.toString(16));
          }
          return { n, all, back };
        });
      },
      { list, id, size },
    );
    const wrong = [];
    for (const { n, all: a, back } of got) {
      const w = want(n);
      for (const k in w) if (k !== id && a[k] !== w[k]) wrong.push(`${w[id]} ${k}: ${a[k]}, надо ${w[k]}`);
      if (size === 32) {
        const buf = Buffer.alloc(4);
        buf.writeUInt32BE(n);
        const x = buf.readFloatBE(),
          r = a.dR === '' ? NaN : Math.fround(+a.dR.replace(',', '.'));
        if (isFinite(x) ? !Object.is(r, x) : a.dR !== '') wrong.push(`${w[id]} REAL ${a.dR}`);
      }
      /* BCD and S5TIME ignore some bits, a denormal REAL is refused: the way back is checked by the value */
      for (const [k, h] of back)
        if (
          h.replace(' ', '') !==
            n
              .toString(16)
              .toUpperCase()
              .padStart(size / 4, '0') &&
          !['wB', 'dB', 'wT', 'dR'].includes(k)
        )
          wrong.push(`${w[id]} обратно из ${k}: ${h}`);
    }
    ok(`${size} бит: ${list.length} чисел во всех типах`, !wrong.length, wrong.slice(0, 4).join('; '));
  }

  await p.fill('#dH', '11223344');
  await p.tap('#tyBytes');
  ok('байты местами', (await all(32)).dH === '2211 4433', (await all(32)).dH);
  await p.tap('#tyWords');
  ok('и слова: как SWAP', (await all(32)).dH === '4433 2211', (await all(32)).dH);
  await p.tap('#tyBytes');
  await p.tap('#tyWords');
  ok('обратно', (await all(32)).dH === '1122 3344');
  await p.fill('#dH', '0');
  for (const i of [31, 0, 16]) await p.tap(`[aria-label="Бит ${i}"]`);
  ok('биты нажатием', (await all(32)).dH === '8001 0001', (await all(32)).dH);
  await p.tap('[aria-label="Бит 31"]');
  ok('и обратно', (await all(32)).dH === '0001 0001' && (await p.getAttribute('[aria-label="Бит 31"]', 'aria-pressed')) === 'false');
  await p.tap('[data-size="16"]');
  await p.fill('#wH', '1234');
  await p.tap('#tyBytes');
  ok('WORD: байты местами', (await all(16)).wH === '3412' && !(await p.isVisible('#tyWords')));
  ok('WORD: 16 бит', (await p.locator('#tyBits button:visible').count()) === 16);
  await p.reload();
  ok('запоминается', (await all(16)).wH === '3412' && (await p.isVisible('#wH')));
  await p.tap('[data-size="32"]');
  ok('и у DWORD своё', (await all(32)).dH === '0001 0001');
  await p.evaluate(() => localStorage.setItem('pid-types', '{"size":7,"now":{"16":-5,"32":"x"}}'));
  await p.reload();
  ok('испорченная запись не мешает', (await all(32)).dR === '10', (await all(32)).dR);

  for (const w of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    const wrong = [];
    for (const [size, id, t] of [
      [16, 'wT', '2H_46M_30S'],
      [16, 'wI', '-32768'],
      [32, 'dR', '-3,4028235e+38'],
      [32, 'dI', '-2147483648'],
    ]) {
      await p.tap(`[data-size="${size}"]`);
      await p.fill('#' + id, t);
      const e = await p.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(),
          near = (l) => Math.max(...l) - Math.min(...l) < 1.1,
          mid = (e) => box(e).x + box(e).width / 2,
          seen = (l) => [...l].filter((e) => box(e).height),
          out = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push('шире экрана');
        for (const e of seen(document.querySelectorAll('#types input, #types button')))
          if (e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + e.id + e.textContent);
        for (const l of seen(document.querySelectorAll('.duo .fl')))
          if (!near([mid(l.children[0]), mid(l.children[1])])) out.push('подпись ' + l.textContent);
        const b = seen(document.querySelectorAll('#tyBits button'));
        if (
          !near(b.map((e) => box(e).width)) ||
          !near(b.map((e) => box(e).height)) ||
          new Set(b.map((e) => Math.round(box(e).x))).size !== 8
        )
          out.push('сетка битов');
        const m = box(document.getElementById('menuBtn'));
        if (innerWidth - m.right > box(document.getElementById('homeBtn')).x + 1) out.push('кнопка меню не у края');
        return out.join();
      });
      if (e) wrong.push(`${id} ${t}: ${e}`);
    }
    ok(`${w} px: ровно и ничего не обрезано`, !wrong.length, wrong.join(' | '));
  }
  await p.setViewportSize({ width: 360, height: 740 });
  await p.fill('#dR', '10');
  await p.evaluate(() => scrollTo(0, 0));
  ok(
    'весь раздел на экране 360 × 740',
    await p.evaluate(() => document.getElementById('tyWords').getBoundingClientRect().bottom <= innerHeight),
    await p.evaluate(() => document.getElementById('tyWords').getBoundingClientRect().bottom),
  );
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
