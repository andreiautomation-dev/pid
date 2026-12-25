// Live mode on the built page: node live.js index.html axe.min.js
const { chromium } = require('playwright');
const path = require('path'),
  fs = require('fs');
let failed = 0;
const ok = (name, c, x = '') => {
  if (!c) failed++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (x !== '' ? '  [' + x + ']' : ''));
};
const n = (s) =>
  Number(
    s
      .replace('−', '-')
      .replace(',', '.')
      .replace(/[^\d.-]/g, ''),
  );
(async () => {
  const url = 'file://' + path.resolve(process.argv[2]) + '#box',
    axe = fs.readFileSync(process.argv[3], 'utf8'),
    errs = [];
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const open = async (o) => {
    const p = await (await b.newContext(o)).newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => Object.defineProperty(window, 'R', { get: () => document.getElementById('box').shadowRoot }));
    await p.goto(url);
    await p.waitForTimeout(400);
    return p;
  };
  const desk = async () => {
    const p = await open({ viewport: { width: 1360, height: 900 } }),
      t = async () => n(await p.textContent('#rT')),
      v = async (id) => n(await p.textContent('#' + id)),
      sleep = (ms) => p.waitForTimeout(ms);
    const till = (x) =>
      p.waitForFunction(
        (y) =>
          Number(
            R.getElementById('rT')
              .textContent.replace(',', '.')
              .replace(/[^\d.]/g, ''),
          ) >= y,
        x,
        { timeout: 30000 },
      );
    await p.selectOption('#pick', 'calm');
    const whole = await p.textContent('#met');
    await p.click('#go');
    ok('по умолчанию ×1', (await p.inputValue('#spd')) === '1');
    const t0 = await t(),
      c0 = Date.now();
    await sleep(3000);
    const dt = (await t()) - t0,
      real = (Date.now() - c0) / 1000;
    ok('×1 идёт вровень с часами', Math.abs(dt - real) < 0.25, `${dt.toFixed(1)} с за ${real.toFixed(1)} с`);
    await p.click('#go');
    const a = await t();
    await sleep(400);
    ok('пауза останавливает', a === (await t()) && (await p.textContent('#goT')) === 'Дальше');
    await p.click('#go');
    await p.selectOption('#spd', '60');
    await till(60);
    await p.selectOption('#spd', '5');
    ok('ступенька уставки по плану отработана', Math.abs((await v('rA0')) - 50) < 0.2, await v('rA0'));
    await p.click('[data-lv=sp][data-d="1"]');
    await p.click('[data-lv=sp][data-d="1"]');
    await sleep(100);
    ok('уставка меняется с пульта', (await p.inputValue('#lv-sp')) === '60');
    await p.selectOption('#spd', '60');
    await till(110);
    ok(
      'PV пришла к новой уставке, возмущение по плану подано',
      Math.abs((await v('rA0')) - 60) < 0.5 && (await p.inputValue('#lv-d')) === '−10',
      await v('rA0'),
    );
    await p.click('#lvm [data-v=man]');
    const u = await v('rA1');
    await sleep(500);
    ok('ручной держит выход', Math.abs((await v('rA1')) - u) < 0.11, u);
    await p.fill('#lv-um', '20');
    await p.press('#lv-um', 'Enter');
    await sleep(1200);
    ok('выход в ручном 20 %', (await v('rA1')) === 20 && (await v('rB1')) === 20);
    await p.click('#lvm [data-v=auto]');
    await sleep(2500);
    ok('автомат вернул PV к уставке', Math.abs((await v('rA0')) - 60) < 0.6, await v('rA0'));
    await p.fill('#f-A-p', '6');
    await p.press('#f-A-p', 'Enter');
    await p.click('[data-lv=sp][data-d="-1"]');
    await sleep(1500);
    const sw = [];
    for (let i = 0; i < 25; i++) {
      sw.push(await v('rA0'));
      await sleep(40);
    }
    ok(
      'Kp на ходу: слишком большой раскачал контур',
      Math.max(...sw) - Math.min(...sw) > 5,
      (Math.max(...sw) - Math.min(...sw)).toFixed(1),
    );
    await p.fill('#f-A-p', '1,25');
    await p.press('#f-A-p', 'Enter');
    await sleep(2500);
    ok('вернули Kp, контур успокоился', Math.abs((await v('rA0')) - 55) < 0.6, await v('rA0'));
    ok('окно тренда бежит', n(await p.getAttribute('#cv', 'aria-valuemin')) > 100, await p.getAttribute('#cv', 'aria-valuemin'));
    const tr = await t();
    await p.evaluate(() => {
      R.querySelectorAll('details').forEach((d) => {
        d.open = true;
      });
    });
    await p.fill('#f-meas-ts', '0.2');
    await p.press('#f-meas-ts', 'Enter');
    await sleep(200);
    ok('новый такт начинает прогон заново', (await t()) < tr);
    await p.selectOption('#pick', 'flow');
    await p.selectOption('#spd', '20');
    for (const d of ['-20', '20']) {
      await p.fill('#lv-d', d);
      await p.press('#lv-d', 'Enter');
      await p.click('#lvm [data-v=man]');
      await p.fill('#lv-um', '0');
      await p.press('#lv-um', 'Enter');
      await sleep(1500);
      ok(
        'клапан закрыт, расход ноль, возмущение ' + d,
        (await p.textContent('#mim [data-pv]')) === '0,0 м³/ч',
        await p.textContent('#mim [data-pv]'),
      );
      await p.click('#lvm [data-v=auto]');
    }
    await sleep(1500);
    ok('автомат вернул расход', Math.abs((await v('rA0')) - 60) < 2, await v('rA0'));
    await p.selectOption('#spd', '60');
    await p.selectOption('#pick', 'tank');
    await sleep(300);
    ok(
      'другой процесс запускается сразу, ×60 для минут',
      (await t()) < 2 && (await p.inputValue('#spd')) === '60' && /м$/.test(await p.textContent('#mim [data-pv]')),
      await p.textContent('#mim [data-pv]'),
    );
    await p.click('#type [data-v=self]');
    await sleep(150);
    await p.click('#unit [data-v=s]');
    await sleep(150);
    ok('смена типа и единицы на ходу', (await p.textContent('#goT')) === 'Пауза');
    await p.selectOption('#pick', 'calm');
    await p.selectOption('#spd', 'all');
    await sleep(100);
    ok('весь график: те же показатели, что до пуска', (await p.textContent('#met')) === whole && (await p.textContent('#goT')) === 'Пуск');
    return p;
  };
  // Every process: the live run up to the end of the plan must show the same metrics as the whole chart
  const proc = async (ids) => {
    const p = await open({ viewport: { width: 1360, height: 900 } });
    for (const id of ids) {
      await p.selectOption('#pick', id);
      if ((await p.getAttribute('#cmp', 'aria-pressed')) === 'false') await p.click('#cmp');
      const r = await p.evaluate(
        () =>
          new Promise((res) => {
            const nums = () => [...R.querySelectorAll('#met td')].map((e) => e.textContent),
              a = nums(),
              fr = window.requestAnimationFrame;
            let now = performance.now(),
              cb = null;
            window.requestAnimationFrame = (f) => {
              cb = f;
              return 1;
            };
            R.getElementById('go').click();
            const spd = R.getElementById('spd'),
              to = (v) => {
                spd.value = v;
                spd.dispatchEvent(new Event('change'));
              };
            to('60');
            const max = Number(R.getElementById('cv').getAttribute('aria-valuemax'));
            const T = () => Number(R.getElementById('cv').getAttribute('aria-valuenow'));
            let i = 0;
            while (T() < max - 1e-6 && i++ < 9000) {
              now += Math.min(250, 40);
              cb(now);
            }
            R.getElementById('go').click();
            const b = nums(),
              t = T();
            to('all');
            window.requestAnimationFrame = fr;
            res({ a, b, t, max });
          }),
      );
      const x = r.a
        .map((q, i) => [n(q), n(r.b[i]), q, r.b[i]])
        .filter(([c, d, q, w]) => q !== w && !(Math.abs(c - d) <= Math.max(0.12, Math.abs(c) * 0.04)));
      ok('живой прогон = весь график: ' + id, !x.length, `t ${r.t} из ${r.max}` + (x.length ? JSON.stringify(x) : ''));
    }
    return p;
  };
  const mob = async () => {
    const p = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    for (const id of ['flow', 'press', 'tank', 'temp', 'draft', 'eqv', 'heat', 'calm']) {
      await p.selectOption('#pick', id);
      if (id === 'flow') await p.tap('#go');
      await p.waitForTimeout(250);
      const o = await p.evaluate(() => ({
        over: document.documentElement.scrollWidth - innerWidth,
        cut: [...R.querySelectorAll('.mim .hd b, .mim small, .seg button, .btn, .pult label, .pult small, .k3 label')]
          .filter((e) => e.getBoundingClientRect().width && e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.textContent),
        hd: [...R.querySelectorAll('.mim .hd')].some((e) => e.scrollWidth > e.clientWidth + 1),
      }));
      ok('телефон, на ходу: ' + id, o.over <= 0 && !o.cut.length && !o.hd, JSON.stringify(o));
    }
    await p.evaluate(() => scrollTo(0, 0));
    await p.selectOption('#pick', 'tank');
    await p.waitForTimeout(150);
    const g = await p.evaluate(() => {
      const f = (q) => R.querySelector(q).getBoundingClientRect();
      return { top: f('.chart').top, bottom: f('.chart').bottom, mim: f('#mim').top, kp: f('#f-A-p').top, h: innerHeight };
    });
    ok('схема, тренд и Kp на одном экране', g.kp > 0 && g.kp < g.top && g.bottom <= g.h, JSON.stringify(g));
    const before = await p.inputValue('#f-A-p');
    await p.tap('[data-st="A.p"][data-d="1"]');
    ok('кнопка + работает на ходу', before !== (await p.inputValue('#f-A-p')));
    await p.tap('#cmp');
    await p.waitForTimeout(150);
    const o2 = await p.evaluate(() => [
      document.documentElement.scrollWidth - innerWidth,
      Math.round(R.querySelector('.chart').getBoundingClientRect().bottom),
      innerHeight,
    ]);
    ok('сравнение на телефоне помещается', o2[0] <= 0 && o2[1] <= o2[2], o2.join());
    await p.tap('#again');
    await p.waitForTimeout(100);
    ok('«Начать сначала»', n(await p.textContent('#rT')) < 20, await p.textContent('#rT'));
    await p.screenshot({ path: process.env.SHOT || '/tmp/live-phone.png' });
    return p;
  };
  const [p1, , , m] = await Promise.all([
    desk(),
    proc(['flow', 'press', 'tank', 'temp']),
    proc(['draft', 'calm', 'windup', 'stick', 'eqv', 'heat', 'dead', 'level', 'noise']),
    mob(),
  ]);
  await p1.click('#go');
  for (const [name, pg] of [
    ['компьютер', p1],
    ['телефон', m],
  ]) {
    await pg.addScriptTag({ content: axe });
    const v = await pg.evaluate(async () =>
      (await axe.run(document, { resultTypes: ['violations'] })).violations.map(
        (x) => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target,
      ),
    );
    ok('доступность на ходу: ' + name, !v.length, v.join('; '));
  }
  ok('нет ошибок скрипта', !errs.length, errs.join('; '));
  await b.close();
  console.log(failed ? 'НЕ ПРОЙДЕНО: ' + failed : 'ВСЁ ПРОЙДЕНО');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
