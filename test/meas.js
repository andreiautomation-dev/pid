/* Where the leads of the multimeter go: read from the drawing on the screen and compared with the manuals (see the sources in the app).
   node test/meas.js index.html axe.min.js */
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
/* [the buttons, the mode, the socket of the red lead, the point under the black tip, the point under the red tip].
   A point is a name above the tip, or a side: the leads stand on both sides of the part */
const WANT = [
  ['vdc', 'V DC', 'V', 'M', 'L+'],
  ['vac ln', 'V AC', 'V', 'N', 'L1'],
  ['vac ll', 'V AC', 'V', 'L1', 'L2'],
  ['vac pe', 'V AC', 'V', 'PE', 'N'],
  ['ma cut', 'mA DC', 'mA'],
  ['ma clamp', 'mA DC', null],
  ['ma res', 'V DC', 'V'],
  ['ohm', 'Ω', 'V'],
  ['cont', 'Ω ·))', 'V'],
  ['drop', 'V DC', 'V'],
  ['rtd el', 'Ω', 'V'],
  ['rtd line', 'Ω', 'V'],
  ['tc', 'mV DC', 'V'],
  ['dp', 'Ω', 'V'],
];
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }),
    p = await ctx.newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=train]');
  await p.tap('.tabs [data-tab=meas]');
  const pick = async (s) => {
    const [what, way] = s.split(' ');
    await p.tap(`#meas [data-what=${what}]`);
    if (way) await p.tap(`#meas [data-${what}=${way}]`);
  };
  const read = () =>
    p.evaluate(() => {
      const svg = document.getElementById('msPlug'),
        mid = (e) => {
          const r = e.getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        },
        texts = [...svg.querySelectorAll('text')],
        sockets = [...svg.querySelectorAll('[data-socket]')].map((g) => [g.dataset.socket, ...mid(g.querySelector('.pin'))]);
      const lead = (id) => {
        const tip = svg.querySelector('.tip.' + id);
        if (!tip) return null;
        /* The lead is the wire drawn right before its tip */
        const line = tip.previousElementSibling.querySelector('path'),
          at = line.getPointAtLength(0),
          m = svg.getScreenCTM(),
          x = at.x * m.a + m.e,
          [tx, ty] = mid(tip),
          above = texts.filter((t) => Math.abs(mid(t)[0] - tx) < 6 && mid(t)[1] < ty && ty - mid(t)[1] < 30)[0];
        return {
          socket: sockets.find((s) => Math.abs(s[1] - x) < 1)?.[0],
          x: tx,
          y: ty,
          point: above?.textContent.trim(),
          wires: [...svg.querySelectorAll('[data-wire]')]
            .filter((w) => {
              const r = w.getBoundingClientRect();
              return w !== tip.previousElementSibling && tx > r.x - 6 && tx < r.right + 6 && ty > r.y - 6 && ty < r.bottom + 6;
            })
            .map((w) => w.dataset.wire),
        };
      };
      return {
        black: lead('k'),
        red: lead('r'),
        texts: texts.map((t) => t.textContent.trim()),
        value: svg.querySelector('.lcdtext').textContent,
        used: [...svg.querySelectorAll('[data-socket]')].filter((g) => !g.querySelector('.free')).map((g) => g.dataset.socket),
        facts: document.getElementById('msRead').innerText.replace(/\s+/g, ' '),
        how: document.getElementById('msHow').innerText.replace(/\s+/g, ' '),
      };
    });
  const got = {};
  for (const [key, mode, red, minus, plus] of WANT) {
    await pick(key);
    const r = (got[key] = await read());
    ok(`${key}: режим ${mode}`, r.texts.includes(mode), r.texts.join());
    ok(
      `${key}: гнёзда`,
      red
        ? r.black.socket === 'COM' && r.red.socket === red && r.used.sort().join() === ['COM', red].sort().join()
        : !r.black && !r.red && !r.used.length,
      JSON.stringify([r.black, r.red, r.used]),
    );
    if (plus)
      ok(
        `${key}: чёрный на ${minus}, красный на ${plus}`,
        r.black.point === minus && r.red.point === plus,
        r.black.point + ' ' + r.red.point,
      );
  }
  const on = (key, black, red) =>
    ok(
      `${key}: щупы на своих жилах`,
      got[key].black.wires.includes(black) && got[key].red.wires.includes(red),
      JSON.stringify([got[key].black.wires, got[key].red.wires]),
    );
  on('rtd el', 'r', 'w');
  on('rtd line', 'r', 'r');
  on('tc', 'w', 'g');
  on('dp', 'g', 'r');
  on('cont', 'b', 'n');
  on('ma cut', 'n', 'n');

  /* The examples on the display must agree with each other and with the physics */
  const num = (s) => parseFloat(s.replace(',', '.')),
    v = Object.fromEntries(Object.entries(got).map(([k, r]) => [k, num(r.value)])),
    pt = (t) => 100 * (1 + 3.9083e-3 * t - 5.775e-7 * t * t);
  ok(
    'ток одинаков в разрыв, клещами и на резисторе',
    v['ma cut'] === 12 && v['ma clamp'] === 12 && v['ma res'] / 0.25 === 12,
    JSON.stringify(v),
  );
  ok('24 В в допуске 20,4–28,8 В', v.vdc >= 20.4 && v.vdc <= 28.8 && got.vdc.facts.includes('20,4–28,8 В'));
  ok(
    '230 и 400 В, ±10 %',
    got['vac ln'].facts.includes(`${230 * 0.9}–${Math.round(230 * 1.1)} В`) &&
      got['vac ln'].facts.includes(`${400 * 0.9}–${Math.round(400 * 1.1)} В`),
  );
  ok('Pt100 без кабеля', Math.abs(v['rtd el'] - v['rtd line'] - pt(20)) < 0.05, v['rtd el'] - v['rtd line']);
  ok(
    'Pt100 по IEC 60751',
    got['rtd el'].facts.includes(`${pt(20).toFixed(1).replace('.', ',')} Ом 20 °C`) &&
      got['rtd el'].facts.includes(`${pt(100).toFixed(1).replace('.', ',')} Ом 100 °C`),
  );
  /* Type K by IEC 60584-1: 20 °C is 0,798 mV, 100 °C is 4,096 mV */
  ok(
    'термопара K',
    Math.abs(v.tc + 0.798 - 4.096) < 0.05 && got.tc.facts.includes('0,8 мВ') && got.tc.facts.includes('4,1 мВ'),
    got.tc.facts,
  );
  ok('250 Ом: 1, 3 и 5 В', /1 В 4 мА.*3 В 12 мА.*5 В 20 мА/.test(got['ma res'].facts), got['ma res'].facts);
  ok('PROFIBUS: 110 и 220 Ом', v.dp === 110 && got.dp.facts.includes('Около 220 Ом'));
  ok(
    'ток: в разрыв, питание снять, щупы вернуть',
    /снять питание петли/.test(got['ma cut'].how) && /в гнездо V/.test(await p.innerText('#meas')),
  );

  await pick('rtd line');
  await p.reload();
  ok('выбор запоминается', (await p.isVisible('#meas [data-rtd=line][aria-pressed=true]')) && !(await p.isVisible('#meas [data-ma]')));
  await p.evaluate(() => localStorage.setItem('pid-meas', '{"what":"zzz","vac":5}'));
  await p.reload();
  ok('испорченная запись не мешает', await p.isVisible('#meas [data-what=vdc][aria-pressed=true]'));

  for (const w of [320, 360, 393, 412, 1280]) {
    await p.setViewportSize({ width: w, height: 740 });
    const out = [];
    for (const [key] of WANT) {
      await pick(key);
      out.push(
        ...(await p.evaluate((key) => {
          const l = [],
            box = document.getElementById('msPlug').getBoundingClientRect();
          if (document.documentElement.scrollWidth > innerWidth) l.push(key + ' страница шире экрана');
          for (const e of document.querySelectorAll('#msPlug text')) {
            const r = e.getBoundingClientRect();
            if (r.left < box.left || r.right > box.right) l.push(key + ' ' + e.textContent);
          }
          const shown = [...document.querySelectorAll('#msPlug text')].map((e) => [e.textContent, e.getBoundingClientRect()]);
          shown.forEach(([a, r], i) =>
            shown.slice(i + 1).forEach(([b, q]) => {
              if (r.left < q.right && q.left < r.right && r.top + 3 < q.bottom - 3 && q.top + 3 < r.bottom - 3)
                l.push(`${key} ${a} на ${b}`);
            }),
          );
          const size = [...document.querySelectorAll('#meas .choices .choice')].map((e) => e.getBoundingClientRect());
          if (size.some((r) => Math.abs(r.width - size[0].width) > 0.6 || Math.abs(r.height - size[0].height) > 0.6))
            l.push('кнопки разные');
          for (const e of document.querySelectorAll('#meas button')) if (e.scrollWidth > e.clientWidth) l.push(key + ' ' + e.textContent);
          return l;
        }, key)),
      );
    }
    ok(`${w} px: всё помещается, кнопки равны`, !out.length, out.slice(0, 5).join(' / '));
  }
  await p.goto(page.replace('index.html', 'en.html') + '#meas');
  for (const w of [320, 360, 393]) {
    await p.setViewportSize({ width: w, height: 740 });
    const cut = await p.$$eval('#meas .choices .choice', (l) =>
      l
        .filter((e) => {
          const r = document.createRange();
          r.selectNodeContents(e);
          return r.getBoundingClientRect().width > e.getBoundingClientRect().width - 4;
        })
        .map((e) => e.textContent),
    );
    ok(`английский, ${w} px: названия в кнопках`, !cut.length, cut.join());
  }
  if (axe) {
    await p.setViewportSize({ width: 360, height: 740 });
    await p.evaluate(axe);
    for (const ui of ['dark', 'light']) {
      const found = await p.evaluate(async (ui) => {
        document.documentElement.setAttribute('data-ui', ui);
        return (await window.axe.run('#meas')).violations.map((x) => x.id + ': ' + x.nodes[0].target);
      }, ui);
      ok(`axe, ${ui}`, !found.length, found.join(' / '));
    }
  }
  ok('ошибок на странице нет', !errs.length, errs.join(' / '));
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
