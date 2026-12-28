// The merged page: tabs, the calculator against its first version, links between the tabs. node app.js index.html reference_v1.html axe.min.js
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
    String(s)
      .replace('−', '-')
      .replace(',', '.')
      .replace(/[^\d.-]/g, ''),
  );
(async () => {
  const [page, orig] = [2, 3].map((i) => 'file://' + path.resolve(process.argv[i])),
    axe = fs.readFileSync(process.argv[4], 'utf8'),
    errs = [];
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const PC = { viewport: { width: 1360, height: 900 } },
    TEL = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const open = async (o, url = page + '#tune', init) => {
    const p = await (await b.newContext(o)).newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() =>
      Object.defineProperty(window, 'R', { configurable: true, get: () => document.getElementById('box').shadowRoot }),
    );
    if (init) await p.addInitScript(init);
    await p.goto(url);
    await p.waitForTimeout(300);
    return p;
  };
  const view = (p) =>
    p.evaluate(() => ({
      v: document.documentElement.dataset.view,
      seen: ['tune', 'box', 'ref'].filter((i) => document.getElementById(i).getBoundingClientRect().height > 0).join(),
      cur: [...document.querySelectorAll('[data-tab][aria-current]')].map((e) => e.dataset.tab).join(),
      hash: location.hash,
      y: Math.round(scrollY),
    }));
  const set = async (p, o) => {
    for (const [k, v] of Object.entries(o)) await p.fill('#' + k, String(v));
    await p.waitForTimeout(60);
  };

  const tabs = async () => {
    const p = await open(PC);
    let v = await view(p);
    ok('открывается «Настройка»', v.v === 'tune' && v.seen === 'tune' && v.cur === 'tune', JSON.stringify(v));
    await p.evaluate(() => scrollTo({ top: 400, behavior: 'instant' }));
    await p.click('[data-tab=ref]');
    v = await view(p);
    ok('вкладка «Справочник»', v.seen === 'ref' && v.cur === 'ref' && v.hash === '#ref' && v.y === 0, JSON.stringify(v));
    await p.click('[data-tab=tune]');
    v = await view(p);
    ok('место на странице запоминается', Math.abs(v.y - 400) < 2, v.y);
    await p.click('[data-tab=box]');
    await p.waitForTimeout(100);
    v = await view(p);
    ok(
      'вкладка «Песочница»',
      v.seen === 'box' &&
        v.y === 0 &&
        (await p.locator('#cv').evaluate(
          (c) =>
            c.width > 600 &&
            c
              .getContext('2d')
              .getImageData(0, 0, c.width, c.height)
              .data.some((x) => x),
        )),
    );
    const id = await p.evaluate(() => document.querySelector('#ref details.acc[id]')?.id || document.querySelector('#ref details [id]').id);
    await p.goto('about:blank');
    await p.goto(page + '#' + id);
    await p
      .waitForFunction((i) => {
        const y = document.getElementById(i).getBoundingClientRect().top;
        return y >= 40 && y < 200;
      }, id)
      .catch(() => {});
    await p.waitForTimeout(200);
    v = await view(p);
    const d = await p.evaluate((i) => {
      const e = document.getElementById(i);
      return { open: (e.closest('details') || e).open, top: Math.round(e.getBoundingClientRect().top) };
    }, id);
    ok(
      'ссылка на раздел открывает «Справочник» и раздел',
      v.seen === 'ref' && d.open && d.top >= 48 && d.top < 200,
      id + ' ' + JSON.stringify(d),
    );
    /* every inner link leads to an existing place and shows its tab */
    const links = await p.evaluate(() => [...document.querySelectorAll('main a[href^="#"]')].map((a) => a.getAttribute('href')));
    const bad = [];
    for (const h of new Set(links)) {
      await p.evaluate((x) => {
        const a = document.querySelector(`main a[href="${x}"]`);
        a.click();
      }, h);
      const r = await p.evaluate((x) => {
        const e = document.getElementById(x.slice(1));
        return !!e && e.getBoundingClientRect().height > 0;
      }, h);
      if (!r) bad.push(h);
    }
    ok('внутренние ссылки ведут на место: ' + new Set(links).size, !bad.length, bad.join());
    await p.evaluate(() => window.pidApp.show('tune')); /* the last link may lie in another section */
    await p.click('[data-tab=box]');
    const col = () => p.evaluate(() => getComputedStyle(R.querySelector('.card')).backgroundColor),
      px = () =>
        p.locator('#cv').evaluate((c) => {
          const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let s = 0;
          for (let i = 0; i < x.length; i += 4) if (x[i + 3] > 200) s += x[i];
          return s;
        });
    const c0 = await col(),
      p0 = await px();
    await p.click('#menuBtn');
    await p.click('[data-theme-set=light]');
    await p.click('#menuX');
    await p.waitForTimeout(80);
    ok('тема меняет и песочницу, и её график', c0 !== (await col()) && p0 !== (await px()), c0 + ' → ' + (await col()));
    await p.click('#go');
    await p.waitForTimeout(700);
    await p.click('[data-tab=tune]');
    await p.waitForTimeout(100);
    const t = () => p.evaluate(() => R.getElementById('rT').textContent),
      a = await t();
    await p.waitForTimeout(900);
    const a2 = await t();
    await p.click('[data-tab=box]');
    await p.waitForTimeout(60);
    const a3 = await t();
    await p.waitForTimeout(700);
    ok(
      'прогон ждёт, пока открыта другая вкладка, и продолжается',
      a === a2 && n(a3) - n(a) < 0.4 && n(await t()) - n(a) > 0.5,
      [a, a2, a3, await t()].join(' / '),
    );
  };

  /* The result in the notation of the Siemens blocks */
  const siemens = async () => {
    const p = await open(TEL);
    await p.evaluate(() => document.querySelector('[data-src=model]').click());
    await set(p, { inK: '-2', inT: '10', inL: '2' });
    const unit = (u) => p.selectOption('#srcModel .usel', u);
    await unit('min');
    const r = await p.evaluate(() => {
      const x = window.pidTune.result();
      return { ...x.p, N: x.m.N };
    });
    await p.click('main a[href="#siemens"]');
    await p.waitForTimeout(200);
    const read = () =>
      p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#siemens [data-v]')].map((e) => [e.dataset.v, e.textContent])));
    const ms = (s) => {
      const k = { d: 864e5, h: 36e5, m: 6e4, s: 1e3, ms: 1 };
      return s
        .slice(2)
        .split('_')
        .reduce((a, x) => a + parseInt(x) * k[x.replace(/\d+/, '')], 0);
    };
    const near = (a, b) => Math.abs(a - b) <= 0.006 * Math.abs(b);
    const v = await read();
    ok('ссылка из результата открывает раздел', (await view(p)).seen === 'ref' && (await p.isVisible('#siCode')));
    ok(
      'коэффициенты в секундах',
      near(+v.gain, r.Kp) && near(+v.ti, r.Ti * 60) && near(+v.td, r.Td * 60) && near(+v.lag, (r.Td * 60) / r.N) && near(+v.ratio, 1 / r.N),
      JSON.stringify(v),
    );
    ok(
      'время в формате TIME',
      near(ms(v.tiT), r.Ti * 6e4) && near(ms(v.tdT), r.Td * 6e4) && near(ms(v.lagT), (r.Td * 6e4) / r.N),
      v.tiT + ' ' + v.tdT + ' ' + v.lagT,
    );
    ok('обратное действие', v.inv === 'TRUE' && v.neg === '1' && +v.signed === -v.gain);
    const c = await p.textContent('#siCode');
    ok(
      'код с теми же числами',
      c.includes(`Gain := ${v.gain};`) &&
        c.includes(`GAIN := ${v.signed},`) &&
        c.includes(`TI := ${v.tiT},`) &&
        c.includes(`TM_LAG := ${v.lagT},`),
    );
    await p.click('[data-tab=tune]');
    await set(p, { inK: '2' });
    await p.evaluate(() => document.querySelector('[data-type=PI]').click());
    await unit('s');
    await p.click('[data-tab=ref]');
    const pi = await read(),
      c2 = await p.textContent('#siCode');
    ok(
      'у PI нет D',
      pi.dsel === 'FALSE' && pi.tdT === '—' && pi.td === '0.0' && pi.inv === 'FALSE' && !/TM_LAG|TdFilt/.test(c2) && pi.signed === pi.gain,
      JSON.stringify(pi),
    );
    /* A quick loop: CONT_C wants TI and TD not below CYCLE and TM_LAG not below CYCLE/2 */
    await p.evaluate(() => document.querySelector('[data-type=PID]').click());
    const cycles = [];
    for (const [T, L] of [
      ['3', '0.6'],
      ['0.3', '0.05'],
      ['60', '10'],
    ]) {
      await p.click('[data-tab=tune]');
      await set(p, { inT: T, inL: L });
      await p.click('[data-tab=ref]');
      const f = await read(),
        c = ms(f.cycle);
      cycles.push([
        c,
        ms(f.tiT) >= c && ms(f.tdT) >= c && 2 * ms(f.lagT) >= c,
        (await p.textContent('#siCode')).includes(`CYCLE := ${f.cycle},`),
      ]);
    }
    ok(
      'CYCLE не длиннее, чем позволяют TI, TD и TM_LAG',
      JSON.stringify(cycles) === '[[20,true,true],[2,true,true],[100,true,true]]',
      JSON.stringify(cycles),
    );
    ok(
      'свои данные: пометки «пример» нет',
      !/пример/.test(await p.textContent('#siNote')) && !/пример:/.test(await p.textContent('#verdict')),
    );
    await p.click('[data-tab=tune]');
    await set(p, { inT: '' });
    await p.click('[data-tab=ref]');
    ok(
      'без расчёта прочерки',
      Object.values(await read()).every((x) => x === '—') && !(await p.isVisible('#siCode')) && /нет/.test(await p.textContent('#siNote')),
    );
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok('раздел не шире телефона', wide <= 0, wide);
    const cut = await p.evaluate(() => [...document.querySelectorAll('#siemens .tw')].filter((e) => e.scrollWidth > e.clientWidth).length);
    ok('таблицы помещаются без прокрутки вбок', cut === 0, cut);
    const q = await open(TEL, page + '#siemens');
    ok(
      'по ссылке открывается с числами',
      /\d/.test(await q.textContent('#siemens [data-v=gain]')) && /Gain/.test(await q.textContent('#siCode')),
    );
    ok('пример назван примером', /примера/.test(await q.textContent('#siNote')) && /пример:/.test(await q.textContent('#verdict')));
  };

  /* Ready coefficients of another controller in the blocks. The expected numbers are worked out by hand */
  const own = async () => {
    const p = await open(TEL, page + '#siemens');
    const pick = (x) => p.click(`#siemens [data-${x}]`);
    const read = () =>
      p.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('#siemens [data-v]')]
            .filter((e) => e.getClientRects().length)
            .map((e) => [e.dataset.v, e.textContent]),
        ),
      );
    const check = async (name, want) => {
      const v = await read(),
        c = await p.textContent('#siCode'),
        wrong = Object.keys(want).filter((k) => v[k] !== want[k]);
      ok(
        'свои: ' + name,
        !wrong.length &&
          c.includes(`Gain := ${v.gain};`) &&
          c.includes(`GAIN := ${v.signed},`) &&
          c.includes(`I_SEL := ${v.isel},`) &&
          c.includes('TI :=') === (v.tiT !== '—') &&
          c.includes('TD :=') === (v.tdT !== '—'),
        wrong.map((k) => `${k} ${v[k]} вместо ${want[k]}`).join() || c,
      );
    };
    ok('сначала числа из «Настройки»', (await p.isHidden('#oK')) && (await p.isVisible('#siNote')) && !('part' in (await read())));
    await pick('from=own');
    const start = { gain: '2.0', ti: '40.0', td: '0.0', tiT: 'T#40s', tdT: '—', isel: 'TRUE', dsel: 'FALSE', share: '2.0' };
    for (const k of ['isa', 'par', 'pb']) {
      await pick('kind=' + k);
      await check('исходные ' + k, start);
    }
    /* Kp 1.5 % per %, Ki 0.6 1/min, Kd 0.25 min, 0…200 °C: Ti = 1.5 / 0.6 = 2.5 min, Td = 0.25 / 1.5 min = 10 s */
    await pick('kind=par');
    await pick('time=min');
    await set(p, { oKp: '1,5', oKi: '0,6', oKd: '0,25', oLo: '0', oHi: '200' });
    await check('Kp, Ki, Kd в минутах', {
      gain: '0.75',
      signed: '0.75',
      share: '1.5',
      part: '1.5',
      ti: '150.0',
      td: '10.0',
      tiT: 'T#2m_30s',
      tdT: 'T#10s',
      lagT: 'T#2s',
      ratio: '0.2',
      dgain: '5.0',
      inv: 'FALSE',
      neg: '0',
      dsel: 'TRUE',
    });
    /* PB 40 % is 2.5 % per %; −50…150 °C is 200 units */
    await pick('kind=pb');
    await pick('act=down');
    await set(p, { oPb: '40', oPi: '1,5', oPd: '0', oLo: '−50', oHi: '150' });
    await check('PB, обратное действие', {
      gain: '1.25',
      signed: '-1.25',
      share: '-2.5',
      part: '2.5',
      ti: '90.0',
      tiT: 'T#1m_30s',
      tdT: '—',
      inv: 'TRUE',
      neg: '1',
    });
    ok('у PB масштаб один', !(await p.isVisible('#oScale')));
    await pick('kind=isa');
    await pick('time=s');
    await pick('scale=unit');
    await pick('act=up');
    await set(p, { oK: '0,8', oTi: '12,345', oTd: '0,5', oLo: '0', oHi: '16' });
    await check('Kp на единицу PV', {
      gain: '0.8',
      signed: '0.8',
      share: '0.128',
      ti: '12.345',
      tiT: 'T#12s_345ms',
      tdT: 'T#500ms',
      lagT: 'T#100ms',
    });
    await set(p, { oTi: '0', oTd: '0' });
    await check('только P', { gain: '0.8', ti: '0.0', tiT: '—', isel: 'FALSE', dsel: 'FALSE', cycle: 'T#100ms' });
    await set(p, { oTi: '60' });
    for (const [id, x, back] of [
      ['oK', '0', '2'],
      ['oK', '-2', '2'],
      ['oTi', '-1', '60'],
      ['oTd', 'x', '0'],
      ['oHi', '0', '100'],
      ['oLo', '', '0'],
    ]) {
      await set(p, { [id]: x });
      const v = await read(),
        shown = await p.isVisible('#siCode');
      ok(
        `свои: ${id} = «${x}» это ошибка`,
        Object.values(v).every((t) => t === '—') &&
          !shown &&
          !!(await p.$(`#siemens [aria-invalid=true]:visible`)) &&
          ((await p.getAttribute('#' + id, 'aria-invalid')) === 'true' || id === 'oLo'),
        JSON.stringify(v),
      );
      await set(p, { [id]: back });
    }
    ok('ошибка исправлена', (await read()).gain === '2.0' && !(await p.$('#siemens [aria-invalid=true]:visible')));
    for (const width of [320, 360, 412, 1280]) {
      await p.setViewportSize({ width, height: 740 });
      const out = await p.evaluate(() => {
        const r = document.documentElement.scrollWidth > innerWidth ? ['шире экрана'] : [];
        for (const e of document.querySelectorAll('#siemens :is(button, label b, .tw)'))
          if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) r.push('обрезано ' + e.textContent.trim().slice(0, 30));
        for (const g of document.querySelectorAll('#siemens :is(.seg, .duo, .sig3)')) {
          const box = [...g.querySelectorAll('button, input')].map((e) => e.getBoundingClientRect()).filter((q) => q.width);
          for (const k of ['width', 'height'])
            if (box.length && Math.max(...box.map((q) => q[k])) - Math.min(...box.map((q) => q[k])) > 1.5)
              r.push(k + ' ' + g.textContent.trim());
        }
        return r;
      });
      ok(`свои: ${width} px, ровно`, !out.length, out.join('; '));
    }
    await p.setViewportSize(TEL.viewport);
    await p.addScriptTag({ content: axe });
    for (const ui of ['dark', 'light']) {
      const v = await p.evaluate(async (ui) => {
        document.documentElement.setAttribute('data-ui', ui);
        return (await axe.run('#siemens', { resultTypes: ['violations'] })).violations.map((x) => x.id + ' ' + x.nodes[0].target);
      }, ui);
      ok('свои: axe, ' + ui, !v.length, v.join('; '));
    }
    await p.reload();
    await p.waitForTimeout(200);
    ok('свои числа запоминаются', (await p.isVisible('#oK')) && (await p.inputValue('#oPb')) === '40' && (await read()).gain === '2.0');
    await p.click('[data-tab=tune]');
    await p.click('main a[href="#siemens"]');
    await p.waitForTimeout(200);
    ok('ссылка из результата ведёт к его числам', (await p.isHidden('#oK')) && (await p.isVisible('#siNote')));
    await pick('from=own');
    await p.evaluate(() => localStorage.setItem('pid-siemens', '{"from":"x","kind":5,"v":{"oK":7}}'));
    await p.reload();
    await p.waitForTimeout(200);
    ok('испорченная запись не мешает', (await p.isHidden('#oK')) && /\d/.test((await read()).gain));
    await pick('from=own');
    await set(p, { oK: '7' });
    await p.tap('#menuBtn');
    await p.tap('#reset');
    await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
    ok('сброс возвращает исходное', (await p.inputValue('#oK')) === '2' && !(await p.evaluate(() => localStorage.getItem('pid-siemens'))));
  };

  /* The calculator must give what the first version gave */
  const same = async () => {
    const [p, q] = await Promise.all([open(PC), open(PC, orig)]);
    const look = (g) =>
      g.evaluate(
        () =>
          document
            .getElementById('result')
            .innerText.replace('Проверить в песочнице', '')
            .replace('Куда вводить в Siemens', '')
            .replace(/\s+/g, ' ')
            .replace('K_p', 'Kp')
            .replace('пример: введите свои данные ', '') /* new in 1.28 */
            .replace('пропорциональности, если PV в %', 'пропорциональности')
            .replace('«Инверсия регулирования» выключена', '«Invert control logic» выключено')
            .replace('«Инверсия регулирования» включена', '«Invert control logic» включено')
            .replace(/Установление дольше [\d,]+ [а-я]+/, 'Установление ≈ —') +
          '|' +
          document.getElementById('compare').textContent.replace(/\s+/g, ' '),
      );
    await Promise.all(
      [p, q].map((g) =>
        g.evaluate(() => {
          document.getElementById('compare').open = true;
        }),
      ),
    );
    await p.waitForTimeout(60);
    /* Coefficients, Ms and texts must match to the digit. Overshoot and settling now come from the shared model: within 1.5 points and 2 % */
    const far = [0, 0];
    const cells = (g) =>
        g.evaluate(() => [...document.querySelectorAll('#tbl tbody tr')].map((x) => [...x.cells].map((c) => c.textContent))),
      val = (s) =>
        parseFloat(
          String(s)
            .replace(/[^\d,.-]/g, '')
            .replace(',', '.'),
        );
    const near = (a, b, pct) => {
      if (a === b) return true;
      const [x, y] = [val(a), val(b)],
        d = pct ? Math.abs(x - y) : (100 * Math.abs(x - y)) / Math.abs(y);
      far[pct ? 0 : 1] = Math.max(far[pct ? 0 : 1], d || 0);
      return d <= (pct ? 1.5 : 2);
    };
    const cut = (s) => s.split('|')[0].replace(/(Перерегулирование|Установление) [≈<] [\d,]+/g, '$1'),
      get = (s, w) => s.match(new RegExp(w + ' [≈<] ([\\d,]+)'))?.[1];
    const both = async (f) => {
      await Promise.all([f(p), f(q)]);
      await p.waitForTimeout(80);
      const [x, y, tx, ty] = await Promise.all([look(p), look(q), cells(p), cells(q)]);
      if (cut(x) !== cut(y)) return cut(x).slice(0, 160) + ' ≠ ' + cut(y).slice(0, 160);
      for (const [w, pct] of [
        ['Перерегулирование', true],
        ['Установление', false],
      ])
        if (!near(get(x, w), get(y, w), pct)) return w + ' ' + get(x, w) + ' и ' + get(y, w);
      for (let i = 0; i < ty.length; i++)
        for (let j = 0; j < ty[i].length; j++)
          if (j < 5 || !/\d/.test(ty[i][j]) ? tx[i][j] !== ty[i][j] : !near(tx[i][j], ty[i][j], j === 5))
            return tx[i].join(' ') + ' ≠ ' + ty[i].join(' ');
      return tx.length === ty.length ? '' : 'строк ' + tx.length;
    };
    const src = (s) => (g) =>
      g.evaluate((x) => {
        const e =
          document.querySelector(`[data-src="${x}"]`) ||
          [...document.querySelectorAll('#tune button')].find((z) => z.dataset.v === x || z.value === x);
        e.click();
      }, s);
    const goals = await p.evaluate(() => [...document.querySelectorAll('#tune [data-goal]')].map((e) => e.dataset.goal));
    let cnt = 0;
    const bad = [];
    const every = async (tag) => {
      for (const g of goals.length ? goals : [null]) {
        const r = await both(async (w) => {
          if (g) await w.evaluate((x) => document.querySelector(`#tune [data-goal="${x}"]`).click(), g);
        });
        cnt++;
        if (r) bad.push(tag + ' ' + g + ': ' + r);
      }
    };
    await every('пример');
    await both(src('model'));
    for (const [K, T, L] of [
      [2, 10, 2],
      [0.5, 120, 4],
      [1.2, 3, 9],
      [-1.5, 40, 8],
      [8, 600, 30],
    ]) {
      await both((w) => set(w, { inK: K, inT: T, inL: L }));
      await every(`K ${K} T ${T} L ${L}`);
    }
    /* Grimholt and Skogestad, 2018, (15) and (16), in the ideal form: Kc = T/(K(λ + L)), τI = T, τD = L/3 */
    await set(p, { inK: 1, inT: 10, inL: 10 });
    await p.click('[data-goal=bal]');
    await p.click('[data-type=PID]');
    const simc = await p.evaluate(() => window.pidTune.result().p);
    ok(
      'SIMC PID: K 1, T 10, L 10, λ 15',
      [simc.Kp - 0.4 * (4 / 3), simc.Ti - 40 / 3, simc.Td - 2.5].every((d) => Math.abs(d) < 1e-9),
      JSON.stringify(simc),
    );
    await p.click('[data-type=auto]');
    await both(src('ult'));
    await every('Ku, Pu');
    const calm = await p.evaluate(() => {
      const r = window.pidTune.result();
      return ['PI', 'PID'].map((type) => {
        document.querySelector(`#tune [data-type="${type}"]`).click();
        return ['smooth', 'bal', 'fast'].map((g) => window.pidTune.result().other(g).Kp / r.m.Ku);
      });
    });
    ok(
      'Ku, Pu: «Плавно» слабее «Баланса», тот слабее «Быстро»',
      calm.every(([a, b, c]) => a < b && b < c),
      JSON.stringify(calm),
    );
    await p.click('[data-type=auto]');
    await both(src('none'));
    for (const l of await p.evaluate(() => [...document.getElementById('loopSel').options].map((o) => o.value))) {
      await both((w) => w.selectOption('#loopSel', l));
      await every('контур ' + l);
    }
    ok(
      'расчёт совпадает с прежним справочником: ' + cnt + ' вариантов',
      !bad.length && goals.length === 3,
      bad.slice(0, 3).join('; ') + `наибольшая разница: перерегулирование ${far[0].toFixed(2)}, установление ${far[1].toFixed(2)} %`,
    );
    ok(
      'кнопка песочницы скрыта, где объекта нет',
      await (async () => {
        const r = [];
        for (const l of ['speed', 'flow']) {
          await p.selectOption('#loopSel', l);
          await p.waitForTimeout(50);
          r.push(await p.isVisible('#toBox'));
        }
        await src('ult')(p);
        await p.waitForTimeout(50);
        r.push(await p.isVisible('#toBox'));
        return r.join() === 'false,true,false';
      })(),
    );
  };

  /* A computed setting opens in the sandbox and behaves there as the calculator promised */
  const carry = async () => {
    const p = await open(PC);
    await p.evaluate(() => document.querySelector('[data-src="model"]').click());
    const unit = (u) =>
      p.evaluate((x) => {
        const e = document.querySelector('.usel');
        e.value = x;
        e.dispatchEvent(new Event('change'));
        return e.value === x;
      }, u);
    for (const [K, T, L, u] of [
      [2, 10, 2, 's'],
      [0.5, 120, 4, 's'],
      [1.2, 3, 9, 's'],
      [-1.5, 40, 8, 'min'],
      [8, 6, 0.5, 'h'],
      [0.05, 10, 2, 's'],
      [50, 100, 5, 's'],
      [1, 2000, 10, 's'],
    ]) {
      await p.click('[data-tab=tune]');
      const has = await unit(u);
      await set(p, { inK: K, inT: T, inL: L });
      const want = await p.evaluate(() => {
          const r = window.pidTune.result();
          return { p: r.p, txt: document.getElementById('verdict').innerText.replace(/\s+/g, ' ') };
        }),
        k = u === 'h' ? 60 : 1;
      await p.click('#toBox');
      await p.waitForTimeout(120);
      const got = await p.evaluate(() => {
        const S = JSON.parse(localStorage.getItem('pid-sandbox-own')).S;
        return {
          pick: R.getElementById('pick').value,
          A: S.A,
          obj: S.obj,
          act: S.act,
          unit: S.unit,
          met: [...R.querySelectorAll('#met tr')].slice(0, 2).map((e) => e.querySelector('td').textContent),
          see: R.getElementById('see').hidden ? '' : R.getElementById('see').textContent,
          spd: 0,
          m: window.pidProbe(S),
        };
      });
      const num = (rx) => {
          const m = want.txt.match(rx);
          return m ? n(m[1]) : NaN;
        },
        os = num(/регулирование [≈<]? ?([\d,]+)/),
        ts = num(/становление ≈? ?([\d,]+)/) * k,
        near = Math.abs(got.m.os - os) < 2.5 && Math.abs(got.m.ts - ts) < Math.max(0.12 * ts, 0.3 * L * k),
        free = got.m.umax < 100 && got.m.umin > 0;
      const eq = (a, c) => Math.abs(a - c) <= 1e-4 * Math.abs(c);
      ok(
        `K ${K}, T ${T}, L ${L} ${u}: числа перенесены, отклик как в расчёте`,
        has && got.pick === 'own' && eq(got.A.p, want.p.Kp) && eq(got.A.i, want.p.Ti * k) && eq(got.obj.T, T * k) && near && free,
        `перерег. ${os} → ${got.m.os.toFixed(1)}, установление ${ts} → ${got.m.ts?.toFixed(1)}, выход ${got.m.umin.toFixed(0)}…${got.m.umax.toFixed(0)}, ступенька ${got.act.sp0}→${got.act.sp1}` +
          (has ? '' : ' нет единицы'),
      );
      if (K < 0) ok('обратное действие: есть пояснение', /зеркально/.test(got.see), got.see);
    }
    await p.reload();
    await p.waitForTimeout(300);
    ok('объект из расчёта переживает перезагрузку', (await p.inputValue('#pick')) === 'own' && (await p.isVisible('#pick')));
    /* sandbox → calculator → sandbox */
    await p.selectOption('#pick', 'temp');
    await p.fill('#f-A-p', '2');
    await p.press('#f-A-p', 'Enter');
    const o = (await p.textContent('#calc')) && (await p.evaluate(() => SCN.find((s) => s.id === 'temp').make().obj));
    await p.click('#calc');
    await p.waitForTimeout(150);
    const v = await view(p);
    const top = await p.evaluate(() => document.getElementById('result').getBoundingClientRect().top);
    ok(
      'объект песочницы уходит в расчёт',
      v.seen === 'tune' && n(await p.inputValue('#inK')) === o.K && n(await p.inputValue('#inT')) === o.T && top >= 48 && top < 120,
      JSON.stringify(o) + ' результат на ' + Math.round(top),
    );
    const kp = await p.evaluate(() => window.pidTune.result().p.Kp);
    await p.click('#toBox');
    await p.waitForTimeout(100);
    await p.click('#cmp');
    ok(
      'возврат: A новый расчёт, B прежняя настройка, процесс тот же',
      Math.abs(n(await p.inputValue('#f-A-p')) - kp) < 0.01 * kp &&
        (await p.inputValue('#f-B-p')) === '2' &&
        /C/.test(await p.evaluate(() => R.querySelector('#mim [data-pv]').textContent)),
      await p.textContent('#see'),
    );
    await p.click('#cmp');
    await p.selectOption('#pick', 'tank');
    await p.click('#calc');
    await p.waitForTimeout(100);
    const lv = await p.evaluate(() => {
      const r = window.pidTune.result();
      return { src: r.src, k: r.m.k, L: r.m.L0, unit: r.unit, p: r.p };
    });
    await p.click('#toBox');
    await p.waitForTimeout(100);
    ok(
      'бак уходит в расчёт и возвращается',
      lv.src === 'lvl' &&
        Math.abs(lv.k - 0.1) < 1e-6 &&
        lv.L === 0.2 &&
        lv.unit === 'min' &&
        Math.abs(n(await p.inputValue('#f-A-p')) - lv.p.Kp) < 0.01 * lv.p.Kp &&
        /м$/.test(await p.evaluate(() => R.querySelector('#mim [data-pv]').textContent)),
      JSON.stringify(lv),
    );
    /* An uneven object: the strongest gain and the smaller T go to the calculator */
    await p.selectOption('#pick', 'eqv');
    await p.click('#calc');
    await p.waitForTimeout(100);
    const K = n(await p.inputValue('#inK'));
    ok('у нелинейного клапана берётся наибольшее усиление', Math.abs(K - 2.82) < 0.02, K);
    await p.click('#toBox');
    await p.waitForTimeout(100);
    const tail = await p.evaluate(() => window.pidProbe(JSON.parse(localStorage.getItem('pid-sandbox-own')).S));
    ok('с такой настройкой он спокоен', tail.tail < 1.5 && tail.os < 15, JSON.stringify(tail));
    await p.selectOption('#pick', 'heat');
    await p.click('#calc');
    await p.waitForTimeout(60);
    ok('у печи берётся меньшее T', n(await p.inputValue('#inT')) === 8);
    /* typical loops */
    await p.click('[data-tab=tune]');
    await p.evaluate(() => document.querySelector('[data-src="none"]').click());
    const r = [];
    for (const l of ['flow', 'lpress', 'gpress', 'levelavg', 'level', 'temp']) {
      await p.click('[data-tab=tune]');
      await p.selectOption('#loopSel', l);
      await p.waitForTimeout(60);
      const w = await p.evaluate(() => window.pidTune.result().p.Kp);
      await p.click('#toBox');
      await p.waitForTimeout(80);
      const g = await p.evaluate(() => {
        const S = JSON.parse(localStorage.getItem('pid-sandbox-own')).S;
        return { p: S.A.p, proc: S.proc, m: window.pidProbe(S), see: R.getElementById('see').textContent };
      });
      r.push(`${l}→${g.proc} Kp ${g.p} размах в конце ${g.m.tail.toFixed(2)}`);
      if (Math.abs(g.p - w) > 1e-3 * w || !/типовой/.test(g.see) || g.m.tail > 2) r.push('!!!');
    }
    ok('типовые контуры открываются со своим процессом и устойчивы', !r.includes('!!!'), r.join('; '));
    /* handbook figures */
    await p.click('[data-tab=ref]');
    await p.evaluate(() =>
      document.querySelectorAll('#ref details').forEach((d) => {
        d.open = true;
      }),
    );
    const live = await p.evaluate(() => [...document.querySelectorAll('[data-live]')].map((e) => e.dataset.live)),
      res = [];
    for (const l of live) {
      await p.click('[data-tab=ref]');
      await p.click(`[data-live="${l}"]`);
      await p.waitForTimeout(80);
      if ((await p.inputValue('#pick')) !== l || !(await p.isVisible('#pick')) || (await view(p)).y) res.push(l);
    }
    ok('графики справочника открываются вживую: ' + live.length, live.length === 9 && !res.length, live + ' ' + res);
    await p.click('#toTune');
    ok('ссылка из песочницы ведёт в «Настройку»', (await view(p)).seen === 'tune');
  };

  /* Level: the formulas of the handbook, the sandbox against the calculator */
  const level = async () => {
    const p = await open(PC);
    await p.click('[data-src=lvl]');
    const bad = [],
      log = [];
    const unit = (u) =>
      p.evaluate((x) => {
        const e = document.querySelector('.usel');
        e.value = x;
        e.dispatchEvent(new Event('change'));
      }, u);
    for (const [u0, u1, y0, y1, T, L, d, D, u] of [
      [50, 55, 50, 53, 360, 12, 20, 10, 's'],
      [40, 50, 60, 52, 10, 0.5, 10, 20, 'min'],
      [50, 60, 30, 70, 2, 0, 30, 5, 'h'],
      [45, 40, 50, 44, 15, 1, 15, 8, 'min'],
    ])
      for (const g of ['smooth', 'bal', 'fast']) {
        await p.click('[data-tab=tune]');
        await unit(u);
        await set(p, { lvU0: u0, lvU1: u1, lvY0: y0, lvY1: y1, lvT: T, lvL: L, lvJump: d, lvMax: D });
        await p.click(`[data-goal=${g}]`);
        await p.waitForTimeout(40);
        const r = await p.evaluate(() => {
          const x = window.pidTune.result();
          return {
            p: x.p,
            m: { k: x.m.k, L: x.m.L, sign: x.m.sign },
            txt: document.getElementById('verdict').innerText.replace(/\s+/g, ' '),
          };
        });
        const k = Math.abs((y1 - y0) / T / (u1 - u0)),
          f = { smooth: 1, bal: 2, fast: 4 }[g],
          mult = { smooth: 3, bal: 1.5, fast: 0.7 }[g],
          tau = Math.max(D / (k * d) / f, (mult + 1) * r.m.L),
          Kp = 1 / (k * tau),
          Ti = 4 * tau;
        const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e * Math.abs(b);
        if (!near(r.p.Kp, Kp) || !near(r.p.Ti, Ti)) bad.push(['формула', g, u, r.p, Kp, Ti].join(' '));
        if (r.m.sign !== Math.sign((y1 - y0) / (u1 - u0))) bad.push('знак');
        if (r.m.sign < 0 !== /обратного/.test(r.txt)) bad.push('действие ' + r.txt);
        const dev = n(r.txt.match(/уйдёт на ([\d,]+)/)[1]);
        if (dev > D && !/не укладывается/.test(r.txt)) bad.push('нет предупреждения');
        await p.click('#toBox');
        await p.waitForTimeout(60);
        const s = await p.evaluate(() => {
          const S = JSON.parse(localStorage.getItem('pid-sandbox-own')).S;
          const m = Sim.run(S, 'A');
          return {
            dev: m.metrics.dev,
            umax: Math.max(...m.u),
            umin: Math.min(...m.u),
            S,
            over: document.documentElement.scrollWidth - innerWidth,
          };
        });
        /* The sandbox starts the load a little off the setpoint, and a limited output may add to the deviation */
        const lim = s.umax >= 100 || s.umin <= 0;
        if (!lim && Math.abs(s.dev - dev) > Math.max(0.1 * dev, 0.15)) bad.push(`отклонение ${dev} и ${s.dev}`);
        if (s.S.act.dur / s.S.meas.ts > 20001) bad.push('такт');
        log.push(`${dev}/${s.dev.toFixed(1)}${lim ? '*' : ''}`);
      }
    ok('уровень: формулы, знак и отклонение в песочнице, 12 вариантов', !bad.length, bad.slice(0, 3).join('; ') || log.join(' '));
    await p.click('[data-tab=tune]');
    await unit('min');
    await set(p, { lvU0: 50, lvU1: 55, lvY0: 50, lvY1: 53, lvT: 6, lvL: 8, lvJump: 30, lvMax: 5 });
    ok('мешает запаздывание: предупреждение', /не укладывается/.test(await p.textContent('#verdict')));
    await p.evaluate(() => {
      document.getElementById('compare').open = true;
    });
    const rows = await p.evaluate(() => [...document.querySelectorAll('#tbl tbody tr')].map((e) => e.textContent));
    ok(
      'таблица методов для уровня',
      rows.length === 15 &&
        rows.filter((x) => /не для уровня/.test(x)).length >= 4 &&
        rows.filter((x) => /%/.test(x)).length >= 6 &&
        (await p.textContent('#thOs')) === 'Отклон.' &&
        !rows.some((x) => /NaN|Infinity|undefined/.test(x)),
      rows.filter((x) => /не для уровня/.test(x)).length + ' не для уровня',
    );
    const errs2 = [];
    for (const [id, v] of [
      ['lvU1', 50],
      ['lvT', 0],
      ['lvMax', 0],
    ]) {
      const was = await p.inputValue('#' + id);
      await set(p, { [id]: v });
      if ((await p.isVisible('#toBox')) || !/Введите|проверьте/.test(await p.textContent('#lvOut'))) errs2.push(id);
      await set(p, { [id]: was });
    }
    ok('ошибки ввода уровня объясняются', !errs2.length, errs2.join());
    await p.click('[data-src=step]');
    ok(
      'подписи целей и таблицы возвращаются',
      /перерегулирования/.test(await p.textContent('[data-goal=smooth]')) && (await p.textContent('#thOs')) === 'Перерег.',
    );
    await p.click('[data-tab=ref]');
    await p.evaluate(() => {
      document.getElementById('toLvl').closest('details').open = true;
    });
    await p.click('#toLvl');
    await p.waitForTimeout(60);
    ok('из раздела об уровне открывается расчёт', (await view(p)).seen === 'tune' && (await p.isVisible('#lvU0')));
    await p.reload();
    await p.waitForTimeout(300);
    ok('данные уровня запоминаются', (await p.isVisible('#lvU0')) && (await p.inputValue('#lvT')) === '6');
    /* Data saved by the previous version */
    await p.evaluate(() => {
      const o = JSON.parse(localStorage.getItem('pid-sandbox-own'));
      const S = o.S;
      delete S.obj.T2;
      delete S.valve.ch;
      S.proc = 'any';
      localStorage.setItem('pid-sandbox-own', JSON.stringify(o));
      localStorage.setItem('pid-sandbox-v1', JSON.stringify({ ...S, scn: 'own', dirty: true, cmp: false }));
      const t = JSON.parse(localStorage.getItem('pid-tuner'));
      for (const k in t.v) if (/lv/.test(k)) delete t.v[k];
      t.state.src = 'model';
      t.v['#inK'] = '3';
      localStorage.setItem('pid-tuner', JSON.stringify(t));
    });
    await p.reload();
    await p.waitForTimeout(300);
    await p.click('[data-tab=box]');
    await p.waitForTimeout(100);
    ok(
      'данные прежней версии читаются',
      (await p.inputValue('#pick')) === 'own' &&
        (await p.evaluate(() => Sim.run(JSON.parse(localStorage.getItem('pid-sandbox-own')).S, 'A').pv.every(Number.isFinite))) &&
        /^\d/.test(await p.textContent('#rA0')) &&
        (await p.inputValue('#inK')) === '3',
      await p.textContent('#rA0'),
    );
    await p.evaluate(() => {
      const t = JSON.parse(localStorage.getItem('pid-tuner'));
      Object.assign(t.state, { src: 'model', goal: 'zzz', type: 'PI', form: 'zzz', unit: 'toString' });
      localStorage.setItem('pid-tuner', JSON.stringify(t));
    });
    await p.reload();
    await p.waitForTimeout(300);
    await p.click('[data-tab=tune]');
    ok(
      'незнакомые названия в сохранении не ломают расчёт, знакомые остаются',
      /\d/.test(await p.textContent('#bignums b')) &&
        (await p.isVisible('#inK')) &&
        (await p.getAttribute('[data-type=PI]', 'aria-pressed')) === 'true' &&
        (await p.getAttribute('[data-goal=bal]', 'aria-pressed')) === 'true',
      await p.textContent('#bignums b'),
    );
  };
  const search = async () => {
    const p = await open(PC, page + '#ref'),
      q = async (s) => {
        await p.fill('#q', s);
        await p.waitForTimeout(220);
        return p.evaluate(() => ({
          t: [...document.querySelectorAll('#ref .acc-list > details')]
            .filter((e) => !e.hidden)
            .map((e) => e.querySelector('summary').textContent),
          h: [...document.querySelectorAll('#ref .acc-group')].filter((e) => !e.hidden).length,
          i: document.getElementById('qInfo').textContent,
          m: document.querySelectorAll('#ref mark').length,
          hl: CSS.highlights.get('found')?.size ?? 0,
        }));
      };
    const all = await q('');
    const a = await q('залипание'),
      b2 = await q('ЗАЛИПАНИЯ');
    ok(
      'поиск находит слово в любой форме',
      all.t.length === 22 && a.t.length > 3 && a.t.length < 15 && a.t.join() === b2.t.join() && a.m >= a.t.length && a.hl >= a.t.length,
      a.t.length + ' разделов, отмечено ' + a.hl,
    );
    const two = await q('уровень усредняющий');
    ok(
      'два слова сужают',
      two.t.length && two.t.length < (await q('уровень')).t.length && two.t.some((x) => /Интегрирующие/.test(x)),
      two.t.length,
    );
    const ti = await q('PB');
    ok('короткое обозначение ищется целиком', ti.t.length > 0 && ti.t.length < 12, ti.t.length);
    const sub = await q('Kp');
    ok('Kp с нижним индексом находится', sub.t.length > 5 && sub.hl > 20, sub.hl);
    const e1 = await q('расчет'),
      e2 = await q('расчёт');
    ok('е и ё равны', e1.t.length > 0 && e1.t.join() === e2.t.join(), e1.t.length);
    const same = [];
    for (const g of [
      ['мёртвая зона', 'мертвую зону', 'зона нечувствительности', 'deadband'],
      ['самонастройка', 'автонастройки'],
      ['windup', 'насыщение'],
      ['уровень', 'уровня'],
      ['мёртвое время', 'запаздывание', 'dead time'],
    ]) {
      const all = [];
      for (const s of g) all.push((await q(s)).t.join());
      if (!all[0] || new Set(all).size > 1) same.push(g[0]);
    }
    ok('синонимы и формы слов находят одно и то же', !same.length, same.join());
    const dead = await q('мёртвая зона'),
      time = await q('мёртвое время');
    ok('мёртвая зона не путается с мёртвым временем', dead.t.join() !== time.t.join(), dead.t.length + ' и ' + time.t.length);
    const talk = await q('не держит уставку');
    ok(
      'вопрос обычными словами',
      talk.t.some((x) => /Если что-то не так/.test(x)),
      talk.t.length,
    );
    for (const s of ['CONT_C', 'PID_3Step', 'PCS 7', 'CTRL_PID', 'TM_LAG'])
      if (!(await q(s)).t.some((x) => /Siemens/.test(x))) same.push(s);
    ok('блоки Siemens находятся', !same.length, same.join());
    const no = await q('абракадабра');
    ok('нет совпадений: подсказка', !no.t.length && !no.h && /Ничего/.test(no.i));
    const odd = await q('(* [');
    ok('знаки не ломают поиск', Array.isArray(odd.t));
    await q('позиционер');
    await p.click('#ref .acc-list > details:not([hidden]) > summary');
    await p.waitForTimeout(150);
    const pos = await p.evaluate(() => {
      const d = document.querySelector('#ref .acc-list > details[open]');
      const r = [...CSS.highlights.get('found')].filter((x) => d.contains(x.startContainer)).map((x) => x.getBoundingClientRect());
      return r.some((x) => x.height && x.top > 48 && x.bottom < innerHeight);
    });
    ok('раздел открывается на найденном месте', pos);
    await p.keyboard.press('Escape');
    await p.focus('#q');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const z = await q('');
    ok('очистка возвращает всё как было', z.t.join() === all.t.join() && z.h === all.h && !z.m && !z.hl && !z.i);
    await q('залипание');
    await p.click('[data-tab=tune]');
    await p.click('main a[href="#symptoms"]');
    await p.waitForTimeout(200);
    ok(
      'ссылка на раздел снимает фильтр',
      (await p.inputValue('#q')) === '' && (await p.evaluate(() => document.getElementById('symptoms').getBoundingClientRect().height > 0)),
    );
    await p.addScriptTag({ content: axe });
    await q('клапан');
    const v = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => x.id));
    ok('axe: поиск', !v.length, v.join());
  };
  /* Work is done when it is needed; every curve comes from the shared model */
  const lazy = async () => {
    const c = await b.newContext(PC),
      p = await c.newPage(),
      errs2 = [];
    p.on('pageerror', (e) => errs2.push(e.message));
    let asked = 0;
    await p.route(/googleapis|gstatic/, async (x) => {
      asked++;
      await new Promise((z) => setTimeout(z, 2500));
      x.abort();
    });
    await p.goto(page + '#tune', { waitUntil: 'commit' });
    await p.waitForTimeout(2200);
    const f = await p.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 1e9);
    ok(
      'медленный сервер шрифтов не держит первый экран',
      asked === (fs.readFileSync(process.argv[2], 'utf8').includes('googleapis') ? 1 : 0) &&
        f < 2200 /* a held screen would come after 2500 */,
      Math.round(f) + ' мс, запросов к серверу шрифтов ' + asked,
    );
    const s0 = await p.evaluate(() => ({
      g: document.querySelectorAll('.gfx svg').length,
      t: document.querySelectorAll('#tbl tbody tr').length,
      m: document.querySelector('#box').shadowRoot.querySelectorAll('#mim svg').length,
      ink: (() => {
        const v = document.getElementById('chart'),
          d = v.getContext('2d').getImageData(0, 0, v.width, v.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n;
      })(),
    }));
    ok('при открытии считается только «Настройка»', s0.g === 0 && s0.t === 0 && s0.m === 0 && s0.ink > 3000, JSON.stringify(s0));
    await p.evaluate(() => {
      document.getElementById('compare').open = true;
    });
    await p.waitForTimeout(80);
    const k1 = await p.textContent('#tbl tbody');
    await p.click('[data-goal=fast]');
    await p.evaluate(() => {
      document.getElementById('compare').open = false;
    });
    await p.waitForTimeout(60);
    await p.click('[data-src=model]');
    await set(p, { inK: 3, inT: 20, inL: 1 });
    await p.evaluate(() => {
      document.getElementById('compare').open = true;
    });
    await p.waitForTimeout(80);
    const k2 = await p.textContent('#tbl tbody');
    ok('таблица методов считается при раскрытии и свежая', k1.length > 300 && k2.length > 300 && k1 !== k2);
    await p.click('[data-tab=ref]');
    const n0 = await p.evaluate(() => document.querySelectorAll('.gfx svg').length);
    await p.click('#coeffs > summary, #ref .acc-list > details:has(.gfx) > summary');
    await p.waitForTimeout(80);
    const one = await p.evaluate(() => {
      const d = document.querySelector('#ref .acc-list > details[open]');
      return [d.querySelectorAll('.gfx').length, d.querySelectorAll('.gfx svg').length, document.querySelectorAll('.gfx svg').length];
    });
    ok('графики рисуются с открытием раздела', n0 === 0 && one[0] > 0 && one[0] === one[1] && one[2] === one[1], one.join());
    await p.evaluate(() =>
      document.querySelectorAll('#ref details').forEach((d) => {
        d.open = true;
      }),
    );
    await p.waitForTimeout(200);
    const all = await p.evaluate(() =>
      [...document.querySelectorAll('.gfx')]
        .filter((e) => !e.querySelector('svg path') || /NaN|Infinity/.test(e.innerHTML))
        .map((e) => e.dataset.g),
    );
    ok(
      'все графики справочника нарисованы',
      !all.length && (await p.evaluate(() => document.querySelectorAll('.gfx svg').length)) === 15,
      all.join(),
    );
    await p.click('[data-tab=box]');
    await p.waitForTimeout(150);
    ok(
      'песочница готова при первом открытии',
      await p.evaluate(() => {
        const r = document.querySelector('#box').shadowRoot;
        return (
          /\d/.test(r.querySelector('#rA0').textContent) &&
          r.querySelectorAll('#mim svg').length > 0 &&
          /\d/.test(r.querySelector('#mim [data-pv]').textContent)
        );
      }),
    );
    await p.reload({ waitUntil: 'commit' });
    await p.waitForTimeout(900);
    ok(
      'последняя вкладка «Песочница» открывается сразу готовой',
      await p.evaluate(() => /\d/.test(document.querySelector('#box').shadowRoot.querySelector('#rA0').textContent)),
    );
    /* Settings that cannot be computed were saved: the tab still opens, and comparing works */
    await p.evaluate(() => {
      const S = JSON.parse(localStorage.getItem('pid-sandbox-v1'));
      S.dirty = true;
      S.A.umin = 90;
      S.A.umax = 10;
      S.cmp = false;
      localStorage.setItem('pid-sandbox-v1', JSON.stringify(S));
    });
    await p.reload({ waitUntil: 'commit' });
    await p.waitForTimeout(900);
    const e0 = await p.evaluate(() => document.querySelector('#box').shadowRoot.querySelector('#err').textContent);
    await p.click('#cmp');
    await p.waitForTimeout(80);
    ok(
      'сохранённая ошибка в настройках не ломает песочницу',
      /минимум выхода/i.test(e0) && (await p.isVisible('#f-B-p')) && /\d/.test(await p.textContent('#rB0')),
      e0,
    );
    ok('без ошибок страницы', !errs2.length, errs2.join('; '));
    await c.close();
    const w = await open(PC, page + '#symptoms');
    const bad2 = [];
    for (const id of await w.evaluate(() =>
      [...document.querySelectorAll('#ref .acc-list > details:has(.gfx)')].map((e) => e.id).filter(Boolean),
    )) {
      await w.click('[data-tab=tune]');
      await w.evaluate((x) => {
        const a = document.createElement('a');
        a.href = '#' + x;
        a.id = 'tmpA';
        document.querySelector('main').append(a);
        a.click();
        a.remove();
      }, id);
      await w.waitForTimeout(150);
      const top = await w.evaluate((x) => {
        const e = document.getElementById(x);
        return [e.getBoundingClientRect().top, e.querySelectorAll('.gfx svg').length];
      }, id);
      if (!top[1] || top[0] < 0 || (top[0] > 120 && (await w.evaluate(() => innerHeight + scrollY < document.body.scrollHeight - 2))))
        bad2.push(id + ' ' + top);
    }
    ok('ссылка на раздел с графиками прокручивает точно', !bad2.length, bad2.join('; '));
  };
  const phone = async () => {
    const p = await open(TEL);
    const over = async (t) => {
      const r = await p.evaluate(() => {
        const small = [...document.querySelectorAll('nav.toc a, nav.toc button, #toBox, .try')]
          .filter((e) => e.getBoundingClientRect().width && e.getBoundingClientRect().height < 34)
          .map((e) => e.textContent);
        const cut = [...document.querySelectorAll('nav.toc a')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
        return { o: document.documentElement.scrollWidth - innerWidth, small, cut };
      });
      ok('телефон, ' + t + ': без прокрутки вбок, вкладки целиком', r.o <= 0 && !r.small.length && !r.cut.length, JSON.stringify(r));
    };
    await over('Настройка');
    const far = [];
    for (const s of ['step', 'model', 'lvl', 'ult', 'none']) {
      await p.tap(`[data-src=${s}]`);
      await p.waitForTimeout(60);
      far.push(Math.round(await p.evaluate(() => document.getElementById('result').getBoundingClientRect().top + scrollY)));
      if (s === 'lvl') await over('Уровень');
    }
    ok('результат близко: было 1842, 1522, 1583, 1205', far[0] < 1150 && Math.max(...far) < 1250, far.join());
    await p.tap('[data-src=step]');
    const folded = (await p.isHidden('#objSvg')) && (await p.isHidden('[data-type=PI]'));
    await p.tap('#typeBox > summary');
    await p.tap('#objBox > summary');
    ok('рисунок и тип регулятора раскрываются', folded && (await p.isVisible('#objSvg')) && (await p.isVisible('[data-type=PI]')));
    await p.tap('#typeBox > summary');
    await p.tap('#objBox > summary');
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    ok('нижняя строка с результатом есть', await p.isVisible('#mbar'));
    await p.tap('#mbar a, #mbar button');
    await p.waitForTimeout(900);
    const y = await p.evaluate(
      () =>
        document.getElementById('result').getBoundingClientRect().top - document.querySelector('nav.toc').getBoundingClientRect().bottom,
    );
    ok('«Результат» показывает карточку целиком', y >= 0 && y < 30, y);
    await p.tap('#toBox');
    await p.waitForTimeout(150);
    ok('в песочнице нижней строки нет', await p.isHidden('#mbar'));
    await over('Песочница');
    const g = await p.evaluate(() => {
      const f = (q) => R.querySelector(q).getBoundingClientRect();
      return { kp: f('#f-A-p').top, go: f('#go').bottom, h: innerHeight };
    });
    ok('коэффициенты, тренд и «Пуск» на одном экране', g.kp > 48 && g.go <= g.h, JSON.stringify(g));
    await p.tap('[data-tab=ref]');
    await p.evaluate(() =>
      document.querySelectorAll('#ref details').forEach((d) => {
        d.open = true;
      }),
    );
    await p.waitForTimeout(200);
    await over('Справочник');
    ok('в справочнике нижней строки нет', await p.isHidden('#mbar'));
    return p;
  };
  /* Photo of a trend: the box shows up only where the page may ask Claude */
  const photo = async () => {
    const init = () => {
      window.claude = {
        use: async (k) =>
          k === 'sample'
            ? { limits: async () => ({ images: { mediaTypes: ['image/png'], maxInputBytes: 5e6 } }), json: async () => ({}) }
            : null,
      };
    };
    const [p, q] = await Promise.all([open(PC, page + '#tune', init), open(PC, orig, init)]);
    const f = (g) => g.evaluate(() => (document.getElementById('photoBox').getBoundingClientRect().height > 40 ? 'показан' : 'скрыт'));
    await p.waitForTimeout(300);
    const [x, y] = [await f(p), await f(q)];
    ok('разбор фото тренда ведёт себя как в прежнем справочнике', x === y && /показан/.test(x), x + ' | ' + y);
  };
  const probe = async (c) => c;
  await probe();
  /* pidProbe: run the core once more and read the limits of the output */
  const oldNew = b.newContext.bind(b);
  b.newContext = async (o) => {
    const c = await oldNew(o);
    await c.addInitScript(() => {
      window.pidProbe = (S) => {
        const r = Sim.run(S, 'A'),
          i0 = r.t.findIndex((t) => t > S.act.dur * 0.9),
          tail = [...r.pv].slice(i0);
        return {
          os: r.metrics.os,
          ts: r.metrics.ts,
          umax: Math.max(...r.u),
          umin: Math.min(...r.u),
          tail: Math.max(...tail) - Math.min(...tail),
        };
      };
    });
    return c;
  };

  /* Numbers as people type them. The test browser speaks English, its numeric fields would drop the comma */
  const input = async () => {
    const p = await open(TEL);
    const type = async (id, s) => {
      await p.evaluate((i) => {
        for (let d = document.getElementById(i).closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
      }, id);
      await p.focus('#' + id);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(s);
      return p.evaluate((i) => {
        const m = window.pidTune.result()?.m,
          e = document.getElementById(i);
        return { L: m && +m.L.toPrecision(6), K: m && m.K * m.sign, N: m?.N, v: e.value, bad: e.getAttribute('aria-invalid') };
      }, id);
    };
    const comma = await type('idT28', '5,5'),
      point = await type('idT28', '5.5');
    ok('запятая и точка дают одно число', comma.L === 2.25 && point.L === 2.25 && comma.v === '5,5', JSON.stringify([comma, point]));
    const bad = await type('idT28', '5,5,5');
    ok('не число: поле отмечено, результата нет', bad.bad === 'true' && bad.L === undefined, JSON.stringify(bad));
    await type('idT28', '5,33');
    const nf = await type('inN', '8,5');
    ok('дробь в дополнительных параметрах', nf.N === 8.5, nf.N);
    await p.click('[data-src=model]');
    const neg = [];
    for (const s of ['-1,5', '−1,5', '-1.5']) neg.push((await type('inK', s)).K);
    ok('отрицательное K, минус любой', neg.join() === '-1.5,-1.5,-1.5', neg.join(' '));
    ok('большое число с пробелом', (await type('inT', '1 200,5')) && (await p.evaluate(() => window.pidTune.result().m.T)) === 1200.5);
    await type('inT', '10');
    await type('inL', '1,9');
    await p.keyboard.press('ArrowUp');
    await p.keyboard.press('ArrowUp');
    ok('стрелки меняют на шаг', (await p.inputValue('#inL')) === '2,1', await p.inputValue('#inL'));
    const kb = await p.evaluate(
      () => [...document.querySelectorAll('#tune input[type=text]')].filter((e) => e.inputMode !== 'decimal').length,
    );
    ok('у всех полей цифровая клавиатура', kb === 0, kb);
    await type('inL', '20');
    await p.click('[data-goal=smooth]');
    ok(
      'долгое установление названо',
      /Установление дольше 180 с/.test(await p.textContent('#verdict')),
      await p.textContent('#verdict').then((s) => s.slice(0, 160)),
    );
    /* Saved by the version with numeric fields: a point */
    await p.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('pid-tuner'));
      d.v['#inL'] = '2.5';
      localStorage.setItem('pid-tuner', JSON.stringify(d));
    });
    await p.reload();
    await p.waitForTimeout(300);
    ok('прежние данные читаются', (await p.inputValue('#inL')) === '2,5' && (await p.evaluate(() => window.pidTune.result().m.L)) === 2.5);
  };

  const part = process.argv[5],
    use = (n, f) => (!part || part.split(',').includes(n) ? f() : null);
  const [, , , m] = await Promise.all([
    use('tabs', tabs),
    use('same', same),
    use('carry', carry),
    use('phone', phone),
    use('photo', photo),
    use('level', level),
    use('search', search),
    use('lazy', lazy),
    use('input', input),
    use('siemens', siemens),
    use('own', own),
  ]);
  const ax = async (o, dark) => {
    const p = o || (await open(PC));
    for (const v of ['tune', 'box', 'ref']) {
      await p.evaluate((x) => window.pidApp.show(x), v);
      if (dark) await p.evaluate(() => document.documentElement.removeAttribute('data-ui'));
      else await p.evaluate(() => document.documentElement.setAttribute('data-ui', 'light'));
      await p.waitForTimeout(350);
      if (!(await p.evaluate(() => !!window.axe))) await p.addScriptTag({ content: axe });
      const r = await p.evaluate(async () =>
        (await axe.run(document, { resultTypes: ['violations'] })).violations.map(
          (x) => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target,
        ),
      );
      ok(`axe: ${o ? 'телефон' : 'компьютер'}, ${v}, ${dark ? 'тёмная' : 'светлая'}`, !r.length, r.join('; '));
    }
  };
  if (m) await Promise.all([ax(m, true), ax(null, false)]);
  ok('нет ошибок скрипта', !errs.length, [...new Set(errs)].join('; '));
  await b.close();
  console.log(failed ? 'НЕ ПРОЙДЕНО: ' + failed : 'ВСЁ ПРОЙДЕНО');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
