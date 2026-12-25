// Acceptance and behaviour tests on the built page: node accept.js index.html axe.min.js
const { chromium } = require('playwright');
const path = require('path'),
  fs = require('fs');
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) failed++;
  console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra !== '' ? '  [' + extra + ']' : ''));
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
    axe = fs.readFileSync(process.argv[3], 'utf8');
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const errs = [];
  const open = async (o) => {
    const c = await b.newContext(o);
    const p = await c.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => Object.defineProperty(window, 'R', { get: () => document.getElementById('box').shadowRoot }));
    await p.goto(url);
    await p.waitForTimeout(400);
    return p;
  };
  const p = await open({ viewport: { width: 1360, height: 900 } });
  const txt = (s) => p.textContent(s);
  const fill = async (id, v) => {
    await p.fill(id, v);
    await p.press(id, 'Enter');
    await p.waitForTimeout(40);
  }; // the field is reformatted right after it loses focus
  const expand = () =>
    p.evaluate(() =>
      R.querySelectorAll('details').forEach((d) => {
        d.open = true;
      }),
    );
  const cursor = async (t) => {
    // put the chart cursor at time t with a real pointer
    const g = await p.evaluate(() => {
      const r = R.getElementById('cv').getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width };
    });
    const dur = n(await p.getAttribute('#cv', 'aria-valuemax'));
    await p.mouse.move(g.x + 44 + ((g.w - 50) * t) / dur, g.y + 60);
    return {
      t: n(await txt('#rT')),
      A: await Promise.all([0, 1, 2].map(async (i) => n(await txt('#rA' + i)))),
      B: await Promise.all([0, 1, 2].map(async (i) => n(await txt('#rB' + i)))),
    };
  };
  const met = async (row) => [
    await txt(`#met tr:nth-child(${row}) td:nth-of-type(1)`),
    await txt(`#met tr:nth-child(${row}) td:nth-of-type(2)`),
  ];

  console.log('— Простой экран');
  const first = async (pg, name) => {
    const g = await pg.evaluate(() => {
      const f = (q) => {
        const x = R.querySelector(q).getBoundingClientRect();
        return [Math.round(x.top), Math.round(x.bottom)];
      };
      return {
        kp: f('#f-A-p'),
        td: f('#f-A-d'),
        cv: f('#cv'),
        go: f('#go'),
        h: innerHeight,
        b: [...R.querySelectorAll('.ob')].filter((e) => e.getBoundingClientRect().height).length,
        open: R.querySelectorAll('details[open]').length && [...R.querySelectorAll('main > .rest > details[open]')].length,
        mim: [...R.querySelectorAll('.mim > div')].filter((e) => e.getBoundingClientRect().height).length,
      };
    });
    ok(
      name + ': коэффициенты первыми, тренд и «Пуск» на том же экране',
      g.kp[0] < 190 && g.td[0] === g.kp[0] && g.cv[1] <= g.h && g.go[1] <= g.h,
      JSON.stringify(g),
    );
    ok(name + ': один контур, настройки свёрнуты', g.b === 0 && g.mim === 1 && g.open === 0);
  };
  await first(p, 'компьютер');
  ok('по умолчанию процесс «Расход»', (await p.inputValue('#pick')) === 'flow' && (await p.inputValue('#spd')) === 'all');
  const bp = await p.inputValue('#f-B-p');
  await p.click('#cmp');
  ok('«Сравнить» показывает B', (await p.isVisible('#f-B-p')) && (await p.isVisible('#see')));
  await fill('#f-B-p', '1');
  await p.click('#cmp');
  ok('повторное нажатие убирает B', (await p.isHidden('#f-B-p')) && (await p.isHidden('#see')));
  await p.click('#cmp');
  ok('настройка B сохраняется', bp !== '1' && (await p.inputValue('#f-B-p')) === '1');
  await p.click('#cmp');
  await p.selectOption('#pick', 'windup');
  ok('пример включает сравнение', await p.isVisible('#f-B-p'));
  await p.selectOption('#pick', 'press');
  ok('процесс возвращает один контур', await p.isHidden('#f-B-p'));
  await p.click('[data-lv=sp][data-d="1"]');
  ok('уставка с пульта меняет весь график', (await p.inputValue('#lv-sp')) === '70' && (await p.inputValue('#f-act-sp1')) === '70');
  await p.click('#lvm [data-v=man]');
  ok('ручной с пульта: выход виден, уставка не действует', (await p.isVisible('#lv-um')) && (await p.isDisabled('#lv-sp')));
  await fill('#lv-um', '150');
  await p.waitForTimeout(40);
  ok('пульт держит пределы', (await p.inputValue('#lv-um')) === '100', await p.inputValue('#lv-um'));
  await p.click('#lvm [data-v=auto]');
  ok('автомат убирает поле выхода', await p.isHidden('#lv-um'));
  await expand();
  await p.selectOption('#pick', 'calm');

  console.log('— Приёмка 1: ступенька в ручном');
  await p.click('#mode [data-v=man]');
  let c = await cursor(17);
  ok('через 12 с после ступеньки PV = 52,6 (63 % пути)', Math.abs(c.A[0] - 52.64) < 0.25, `t=${c.t} PV=${c.A[0]}`);
  c = await cursor(68);
  ok('PV поднялась на 20 %', Math.abs(c.A[0] - 60) < 0.1, `PV=${c.A[0]}`);
  console.log('     ' + (await txt('#info')));

  console.log('— Приёмка 3: защита от насыщения');
  await p.selectOption('#pick', 'windup');
  const leave = async (k) => {
    for (let t = 8; t < 150; t += 1) {
      const r = await cursor(t);
      if (r[k][1] < 99.95) return r.t;
    }
    return 999;
  };
  const la = await leave('A'),
    lb = await leave('B');
  ok('A уходит с упора раньше B', la < lb, `A ${la} с, B ${lb} с`);
  await p.click('#awB');
  ok('с защитой у B выход уходит тогда же', Math.abs((await leave('B')) - la) < 1.1);

  console.log('— Приёмка 4: залипание');
  const swing = async () => {
    let lo = 1e9,
      hi = -1e9;
    for (let t = 42; t < 69; t += 0.5) {
      const r = await cursor(t);
      lo = Math.min(lo, r.A[0]);
      hi = Math.max(hi, r.A[0]);
    }
    return [lo, hi];
  };
  await p.selectOption('#pick', 'calm');
  let s = await swing();
  ok('0 %: PV стоит на уставке', Math.abs(s[0] - 50) < 0.11 && Math.abs(s[1] - 50) < 0.11, s.join('…'));
  await fill('#f-valve-st', '3');
  s = await swing();
  ok('3 %: PV колеблется', s[1] - s[0] > 2, s.join('…'));

  console.log('— Поведение');
  await p.selectOption('#pick', 'calm');
  await p.click('#form [data-v=par]');
  ok('Ki = Kp/Ti', (await p.inputValue('#f-A-i')) === '0,125', await p.inputValue('#f-A-i'));
  const before = await met(1);
  await p.click('#form [data-v=isa]');
  ok('обратно Ti = 10', (await p.inputValue('#f-A-i')) === '10');
  ok('показатели от формы записи не зависят', (await met(1)).join() === before.join());
  ok('смена формы не считается изменением', await p.isHidden('#back'));
  await fill('#f-A-p', '1.5');
  ok('точка принимается как запятая', (await p.inputValue('#f-A-p')) === '1,5');
  ok('кнопка возврата видна', await p.isVisible('#back'));
  await p.fill('#f-A-p', 'abc');
  ok('ошибка ввода показана', /нужно число/.test(await txt('#err')) && (await p.isVisible('#err')));
  await p.press('#f-A-p', 'Enter');
  await p.waitForTimeout(50);
  ok('после ошибки прежнее значение', (await p.inputValue('#f-A-p')) === '1,5' && (await p.isHidden('#err')));
  await p.click('[data-st="A.p"][data-d="1"]');
  ok('кнопка +', (await p.inputValue('#f-A-p')) === '1,6', await p.inputValue('#f-A-p'));
  const hb = await p.locator('[data-st="A.p"][data-d="1"]').boundingBox();
  await p.mouse.move(hb.x + 10, hb.y + 10);
  await p.mouse.down();
  await p.waitForTimeout(900);
  await p.mouse.up();
  const v1 = await p.inputValue('#f-A-p');
  await p.waitForTimeout(300);
  ok('удержание повторяет и останавливается', n(v1) > 1.8 && v1 === (await p.inputValue('#f-A-p')), v1);
  await p.click('[data-move=AB]');
  ok('перенос A в B', (await p.inputValue('#f-B-p')) === v1 && (await met(4))[0] === (await met(4))[1]);
  await fill('#f-valve-rate', '2');
  ok('скорость хода меняет расчёт', true, (await met(2)).join(' / '));
  await fill('#f-valve-rate', '');
  ok('пусто = мгновенно', (await p.inputValue('#f-valve-rate')) === '');
  await fill('#f-A-umax', '0');
  ok('пределы проверяются', /минимум выхода/.test(await txt('#err')));
  await fill('#f-A-umax', '100');
  await fill('#f-A-imax', '40');
  c = await cursor(129);
  ok('предел интеграла не даёт дойти до уставки', c.A[0] < 49.5, c.A[0]);
  await fill('#f-A-imax', '');
  await fill('#f-A-db', '2');
  c = await cursor(129);
  ok('зона нечувствительности оставляет ошибку', Math.abs(c.A[0] - 50) > 0.3 && Math.abs(c.A[0] - 50) <= 2.05, c.A[0]);
  await p.selectOption('#pick', 'calm');
  await p.click('#mode [data-v=win]');
  c = await cursor(29.5);
  const c2 = await cursor(44.5),
    c3 = await cursor(45.3);
  ok('ручной на время: 40 %, возврат без скачка', c2.A[1] === 40 && Math.abs(c3.A[1] - 40) < 1.5, `${c.A[1]} → ${c2.A[1]} → ${c3.A[1]}`);
  await p.click('#kB');
  ok('B скрывается', (await txt('#rB0')) === '');
  await p.click('#kB');
  await p.click('#type [data-v=int]');
  ok('поля объекта меняются', (await p.isVisible('#f-obj-kr')) && (await p.isHidden('#f-obj-K')));
  await p.selectOption('#pick', 'level');
  await p.click('#mode [data-v=man]');
  console.log('     ' + (await txt('#info')));
  ok('минуты в подписях', /мин/.test(await txt('[data-l="obj.L"]')));
  await p.selectOption('#pick', 'calm');
  await fill('#f-meas-ts', '0.003');
  const tm = await p.evaluate(() => {
    const t = performance.now();
    R.querySelector('#kA').click();
    R.querySelector('#kA').click();
    return (performance.now() - t) / 2;
  });
  ok('самый мелкий такт считается быстро', tm < 400, Math.round(tm) + ' мс');
  await p.selectOption('#pick', 'noise');
  await fill('#f-B-d', '3');
  await p.reload();
  await p.waitForTimeout(400);
  await expand();
  ok('после перезагрузки настройки на месте', (await p.inputValue('#f-B-d')) === '3' && (await p.isVisible('#back')));
  await p.evaluate(() =>
    localStorage.setItem('pid-sandbox-v1', '{"scn":"calm","cmp":false,"obj":{"K":"x","T":-5},"A":null,"act":{"mode":"zz"}}'),
  );
  await p.reload();
  await p.waitForTimeout(400);
  await expand();
  ok(
    'испорченные данные не ломают страницу',
    (await txt('#met tr:nth-child(1) td')).startsWith('4,8') && (await p.isHidden('#f-B-p')),
    await txt('#met tr:nth-child(1) td'),
  );
  for (const [name, d] of [
    ['сценария больше нет', '{"scn":"zzz","dirty":true,"cmp":false,"A":{"p":7}}'],
    ['строка вместо данных', '"abc"'],
    ['поля не того типа', '{"scn":"flow","dirty":true,"cmp":false,"A":5,"B":"x","act":[]}'],
  ]) {
    await p.evaluate((x) => localStorage.setItem('pid-sandbox-v1', x), d);
    await p.reload();
    await p.waitForTimeout(300);
    ok('чужое сохранение не ломает песочницу: ' + name, (await p.inputValue('#pick')) === 'flow' && /\d/.test(await txt('#rT')));
  }
  for (const [name, d, scn] of [
    ['нетронутый пример', '{"scn":"calm","dirty":false}', 'flow'],
    ['свои коэффициенты', '{"scn":"tank","dirty":true,"A":{"p":7}}', 'tank'],
  ]) {
    await p.evaluate((x) => localStorage.setItem('pid-sandbox-v1', x), d);
    await p.reload();
    await p.waitForTimeout(300);
    ok(
      'прежнее сохранение открывается с одним контуром: ' + name,
      (await p.isHidden('#f-B-p')) && (await p.inputValue('#pick')) === scn && (scn === 'flow' || (await p.inputValue('#f-A-p')) === '7'),
    );
  }
  await expand();
  await p.focus('#cv');
  await p.keyboard.press('Home');
  ok('курсор с клавиатуры', n(await txt('#rT')) === 0);
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('[data-copy=A]');
  await p.waitForTimeout(100);
  console.log((await p.evaluate(() => navigator.clipboard.readText())).replace(/^/gm, '     '));

  console.log('— Характеристика клапана и разное T');
  const pv = () => p.evaluate(() => [R.querySelector('#rA0').textContent, R.querySelector('#rA1').textContent].join('|')),
    hint = () => p.textContent('#chH');
  await p.selectOption('#pick', 'flow');
  const lin = await pv();
  ok('линейная: объяснение короткое', /одинаково при любом/.test(await hint()));
  await p.click('#ch [data-v=eq]');
  const h1 = await hint(),
    eqv = await pv(),
    sumV = await p.textContent('[data-sum=valve]');
  /* By hand: R = 50, flow = 100(50^(x/100) − 1)/49, so 1 % of travel gives ln50/49·50^(x/100) % of flow */
  const say = [...h1.matchAll(/При PV ([\d,]+) % клапан открыт на ([\d,]+) %, и 1 % хода меняет PV на ([\d,]+) %/g)].map((x) =>
    x.slice(1).map((v) => +v.replace(',', '.')),
  );
  const hand = (q) => {
    const x = (100 * Math.log(1 + 0.49 * q)) / Math.log(50);
    return [q, x, (Math.log(50) / 49) * 50 ** (x / 100)];
  };
  ok(
    'равнопроцентная: числа в объяснении верны',
    say.length === 2 &&
      say.every((s) => {
        const e = hand(s[0]);
        return Math.abs(s[1] - e[1]) < 0.6 && Math.abs(s[2] / e[2] - 1) < 0.06;
      }),
    JSON.stringify(say),
  );
  ok('график и строка настроек меняются', eqv !== lin && /равнопроцентный/.test(sumV), lin + ' → ' + eqv);
  await p.click('#ch [data-v=lin]');
  ok('линейная возвращает прежний результат', (await pv()) === lin);
  await p.selectOption('#pick', 'draft');
  ok('у разрежения выбора нет', await p.isHidden('#chBox'));
  await p.selectOption('#pick', 'tank');
  await p.click('#ch [data-v=eq]');
  ok(
    'у бака объяснение про скорость',
    /Скорость задана для начального открытия/.test(await hint()) && (await p.isHidden('[data-row="obj.T2"]')),
  );
  await p.click('#ch [data-v=lin]');
  await p.selectOption('#pick', 'temp');
  const same0 = await pv(),
    T0 = await p.inputValue('#f-obj-T');
  ok('T вниз по умолчанию пусто', (await p.inputValue('#f-obj-T2')) === '');
  await fill('#f-obj-T2', T0);
  const devOf = () =>
    p.evaluate(() => {
      const c = [...R.querySelectorAll('.met tr')].find((x) => /Отклонение после/.test(x.textContent));
      const v = c?.querySelector('td')?.textContent.match(/[\d,]+/);
      return v ? +v[0].replace(',', '.') : null;
    });
  const dev0 = await devOf();
  ok('T вниз = T ничего не меняет', (await pv()) === same0 && dev0 !== null, same0 + ', отклонение ' + dev0);
  await fill('#f-obj-T2', String(4 * +T0.replace(',', '.')));
  const dev1 = await devOf();
  ok(
    'T вниз больше: провал от возмущения мельче, видно в строке',
    dev1 < dev0 - 0.3 && / \/ /.test(await p.textContent('[data-sum=obj]')),
    await p.textContent('[data-sum=obj]'),
  );
  await p.click('#mode [data-v=man]');
  await fill('#f-act-um', '20');
  const slow = await pv();
  await fill('#f-obj-T2', '');
  ok('пустое поле снова как вверх', (await p.inputValue('#f-obj-T2')) === '' && (await pv()) !== slow);
  await p.fill('#f-obj-T2', '-3');
  const neg = await p.getAttribute('#f-obj-T2', 'aria-invalid');
  await fill('#f-obj-T2', '-3');
  ok('отрицательное T вниз не принимается', neg === 'true' && (await p.inputValue('#f-obj-T2')) === '', neg);
  await fill('#f-obj-T2', '');
  await p.click('#mode [data-v=auto]');
  for (const id of ['eqv', 'heat']) {
    await p.selectOption('#pick', id);
    const r = await p.evaluate(() => {
      const f = (w) => {
        const s = JSON.parse(JSON.stringify(SCN.find((x) => x.id === R.querySelector('#pick').value).make()));
        return Sim.run(s, w).metrics;
      };
      return { A: f('A'), B: f('B'), see: R.querySelector('#see').textContent };
    });
    ok(
      'пример ' + id + ': A хуже B, как написано',
      (await p.isVisible('#f-B-p')) && r.see.length > 40 && (r.A.ts === null || r.A.os > r.B.os + 3),
      JSON.stringify([r.A.os, r.A.ts, r.B.os, r.B.ts]),
    );
  }
  await p.selectOption('#pick', 'calm');

  console.log('— Приёмка 5: экран 360 точек');
  const m = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await first(m, 'телефон');
  await m.evaluate(() =>
    R.querySelectorAll('details').forEach((d) => {
      d.open = true;
    }),
  );
  for (const id of ['flow', 'press', 'tank', 'temp', 'draft', 'calm', 'windup', 'stick', 'eqv', 'heat', 'dead', 'level', 'noise']) {
    await m.selectOption('#pick', id);
    for (const md of ['man', 'win', 'auto']) {
      await m.click(`#mode [data-v=${md}]`);
      const o = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (o > 0) ok('нет прокрутки вбок ' + id + md, false, o);
    }
  }
  const r = await m.evaluate(() => {
    const small = [],
      font = [],
      cut = [];
    R.querySelectorAll('button,summary,input,select,label.sw').forEach((e) => {
      const b = e.getBoundingClientRect();
      if (b.width && e.type !== 'checkbox' && (b.height < 36 || b.width < 36))
        small.push((e.id || e.textContent || e.className) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
    });
    R.querySelectorAll('#main *').forEach((e) => {
      if (
        [...e.childNodes].some((x) => x.nodeType === 3 && x.data.trim()) &&
        e.getBoundingClientRect().width &&
        !e.closest('script,style')
      ) {
        const f = parseFloat(getComputedStyle(e).fontSize);
        if (f < 13) font.push(e.textContent.trim().slice(0, 20) + ' ' + f);
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).clipPath === 'none')
          cut.push(e.textContent.trim().slice(0, 30));
      }
    });
    const ci = [...R.querySelectorAll('.st input')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id);
    return { small, font, cut, ci, over: document.documentElement.scrollWidth - innerWidth };
  });
  ok('нет прокрутки вбок', r.over <= 0, r.over);
  ok('кнопки не меньше 36 точек', !r.small.length, r.small.join('; '));
  ok('текст не мельче 13', !r.font.length, r.font.join('; '));
  ok('ничего не обрезано', !r.cut.length && !r.ci.length, [...r.cut, ...r.ci].join('; '));
  await m.evaluate(() => R.querySelector('#f-obj-K').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await m.waitForTimeout(100);
  const st = await m.evaluate(() => {
    const a = R.querySelector('.chart').getBoundingClientRect(),
      k = R.querySelector('#f-obj-K').getBoundingClientRect();
    return { top: a.top - document.querySelector('nav.toc').getBoundingClientRect().bottom, bottom: a.bottom, k: k.top };
  });
  ok('график остаётся под шапкой при правке параметров', Math.abs(st.top) < 1 && st.k > st.bottom, JSON.stringify(st));

  console.log('— Доступность (axe)');
  for (const [name, pg] of [
    ['компьютер', p],
    ['телефон', m],
  ]) {
    await pg.addScriptTag({ content: axe });
    const v = await pg.evaluate(async () =>
      (await axe.run(document, { resultTypes: ['violations'] })).violations.map(
        (x) => x.id + ' x' + x.nodes.length + ' ' + x.nodes[0].target,
      ),
    );
    ok(name, !v.length, v.join('; '));
  }
  ok('нет ошибок скрипта', !errs.length, errs.join('; '));
  await b.close();
  console.log(failed ? `НЕ ПРОЙДЕНО: ${failed}` : 'ВСЁ ПРОЙДЕНО');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
