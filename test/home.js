/* The menu of tiles and the way back to it: node test/home.js folder axe.min.js */
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const dir = 'file://' + path.resolve(process.argv[2] || '.') + '/',
  at = dir + 'index.html',
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
let bad = 0;
const ok = (n, c, x = '') => {
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (x === '' ? '' : '  [' + x + ']'));
};
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    errs = [];
  const open = async (url, width = 360, height = 640) => {
    const p = await (await b.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: true })).newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url.startsWith('en') ? dir + url : at + url);
    await p.waitForTimeout(150);
    return p;
  };
  const seen = (p) =>
    p.evaluate(() =>
      [...document.querySelectorAll('main [data-view]')]
        .filter((e) => e.getBoundingClientRect().height)
        .map((e) => e.id)
        .join(),
    );
  const after = async (p, f) => {
    await f();
    await p.waitForTimeout(150);
    return seen(p);
  };

  for (const [f, w, h] of [
    ['', 320, 568],
    ['', 360, 640],
    ['en.html', 360, 640],
    ['', 360, 740],
    ['en.html', 360, 740],
    ['', 393, 851],
    ['', 412, 915],
    ['', 1280, 800],
    /* a phone on its side, half of a screen */
    ['', 740, 360],
    ['en.html', 740, 360],
    ['', 844, 390],
    ['', 667, 375],
    ['', 568, 320],
    ['', 393, 500],
    ['en.html', 393, 500],
  ]) {
    const p = await open(f, w, h);
    const r = await p.evaluate(() => ({
      over: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth,
      cut: [...document.querySelectorAll('#home :is(.tile, .tile b, .tile span), #where')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
        .map((e) => e.textContent.trim()),
      low: [...document.querySelectorAll('#home .tile')]
        .filter((e) => e.scrollHeight > e.clientHeight + 1)
        .map((e) => e.textContent.trim()),
      /* the words stay inside their tile, a grid can press it lower than they are */
      out: [...document.querySelectorAll('#home .tile')]
        .filter((t) => {
          const a = t.getBoundingClientRect();
          return [...t.querySelectorAll('b, span')].some((e) => {
            const q = e.getBoundingClientRect();
            return q.height && (q.top < a.top || q.bottom > a.bottom + 0.5 || q.right > a.right);
          });
        })
        .map((t) => t.textContent.trim()),
      curve:
        !document.querySelector('#home .tile.main svg').getClientRects().length ||
        document.querySelector('#home .tile.main svg').getBoundingClientRect().left >
          Math.max(...[...document.querySelectorAll('#home .tile.main :is(b, span)')].map((e) => e.getBoundingClientRect().right)),
      last: document.querySelector('#home .tile:last-child').getBoundingClientRect().bottom <= innerHeight,
    }));
    ok(
      `${f || 'ru'} ${w}×${h}: всё меню на одном экране`,
      (await seen(p)) === 'home' && !r.over && !r.cut.length && !r.low.length && !r.out.length && r.curve && r.last,
      JSON.stringify(r),
    );
    if (axe && w === 360 && h === 640) {
      await p.evaluate(axe);
      for (const ui of ['dark', 'light']) {
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        const v = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
        ok(`axe, ${ui}`, !v.violations.length, v.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
      }
    }
    await p.context().close();
  }

  const p = await open('');
  const tiles = await p.$$eval('#home .tile', (l) => l.map((e) => [e.dataset.tab, e.getAttribute('href')]));
  ok(
    'порядок плиток',
    tiles.map((t) => t[0]).join(' ') === 'tune signal types diag train wiring nets scan book',
    tiles.map((t) => t[0]).join(' '),
  );
  {
    /* A phone of 1080 dots: with half a CSS pixel in the width one column would be two dots wider */
    const c = await b.newContext({ viewport: { width: 393, height: 800 }, deviceScaleFactor: 2.75 }),
      q = await c.newPage();
    await q.goto(at);
    const dots = await q.$$eval('#home .tile:not(.main):not(:last-child)', (l) => [
      ...new Set(l.map((e) => (e.getBoundingClientRect().width * devicePixelRatio).toFixed(1))),
    ]);
    ok('обе колонки плиток в целых точках экрана и равны', dots.length === 1 && /\.0$|\.1$/.test(dots[0]), dots.join());
    await c.close();
  }
  for (const [v, href] of tiles) {
    const there = await after(p, () => p.tap(`.tile[data-tab=${v}]`)),
      hash = await p.evaluate(() => location.hash);
    ok(`плитка ${v} и «Назад» в меню`, there === v && hash === href && (await after(p, () => p.goBack())) === 'home', there);
  }
  await p.tap('.tile[data-tab=tune]');
  await p.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
  for (const v of ['box', 'ref', 'tune']) await p.evaluate((v) => document.querySelector(`nav [data-tab=${v}]`).click(), v);
  ok('вкладка помнит место', Math.abs((await p.evaluate(() => scrollY)) - 300) < 2);
  await p.evaluate(() => document.querySelector('nav [data-tab=ref]').click());
  ok('после трёх вкладок «Назад» сразу в меню', (await after(p, () => p.goBack())) === 'home');
  ok('«Вперёд» возвращает в раздел', (await after(p, () => p.goForward())) === 'ref');

  await p.goBack();
  await p.tap('.tile[data-tab=signal]');
  const bar = () =>
    p.evaluate(() =>
      [
        document.getElementById('where').textContent,
        ...[...document.querySelectorAll('.tabs a')].filter((e) => e.offsetWidth).map((e) => e.textContent),
      ].join(),
    );
  ok('«Масштабирование»: две вкладки', (await bar()) === 'Масштабирование,Пересчёт,Протокол', await bar());
  await p.tap('nav [data-tab=proto]');
  ok(
    'протокол открывается вкладкой',
    (await seen(p)) === 'proto' && (await p.isVisible('#pcRows')) && /^Масштабирование/.test(await bar()),
  );
  ok('и «Назад» из него сразу в меню', (await after(p, () => p.goBack())) === 'home');
  await p.tap('.tile[data-tab=types]');
  ok('у раздела без вкладок их нет', (await bar()) === 'Типы данных', await bar());
  await p.goBack();
  await p.tap('.tile[data-tab=tune]');

  /* a jump by a link inside a section returns to where it was made */
  await p.tap('nav [data-tab=tune]');
  await p.evaluate(() => document.querySelector('main a[href="#symptoms"]').click());
  await p.waitForTimeout(150);
  ok('ссылка из расчёта в справочник', (await seen(p)) === 'ref' && (await p.evaluate(() => location.hash)) === '#symptoms');
  ok('«Назад» возвращает в расчёт', (await after(p, () => p.goBack())) === 'tune');
  ok('ещё раз «Назад»: меню', (await after(p, () => p.goBack())) === 'home');
  await p.tap('.tile[data-tab=tune]');
  await p.evaluate(() => document.getElementById('toBox').click());
  ok('из расчёта в песочницу', (await seen(p)) === 'box');
  ok('вкладка после перехода', (await after(p, () => p.tap('nav [data-tab=ref]'))) === 'ref');
  ok('и «Назад» из неё сразу в меню', (await after(p, () => p.goBack())) === 'home');
  await p.tap('.tile[data-tab=tune]');
  await p.evaluate(() => document.getElementById('toBox').click());
  await p.evaluate(() => document.getElementById('box').shadowRoot.getElementById('calc').click());
  ok('кнопка плиток ведёт в меню из любой глубины', (await after(p, () => p.tap('#homeBtn'))) === 'home');
  const len = await p.evaluate(() => history.length);
  await p.tap('.tile[data-tab=tune]');
  await p.evaluate(() => document.querySelector('#mbar a').click());
  await p.waitForTimeout(150);
  ok(
    'кнопка «Результат» не добавляет шаг',
    (await p.evaluate(() => history.length)) <= len && (await after(p, () => p.goBack())) === 'home',
  );

  /* the bar of the app stays at the top of every section, what is pinned stands below it */
  for (const [w, h] of [
    [320, 620],
    [393, 800],
    [700, 900],
    [844, 390],
    [1280, 800],
  ]) {
    const q = await open('', w, h),
      away = [];
    for (const v of [
      'tune',
      'box',
      'ref',
      'proto',
      'src',
      ...tiles.slice(1).map((t) => t[0]),
      'exam',
      'meas',
      'tools',
      'cmd',
      'codes',
      'dict',
      'kip',
      'cores',
      'prox',
      'ex',
      'ip',
    ]) {
      const at = await q.evaluate(async (v) => {
        window.pidApp.show(v);
        await new Promise((r) => setTimeout(r, 60));
        scrollTo({ top: document.documentElement.scrollHeight / 2, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 60));
        const nav = document.querySelector('nav.toc'),
          end = nav.getBoundingClientRect().bottom,
          pin = {
            box: document.getElementById('box').shadowRoot.querySelector('.chart'),
            dict: document.getElementById('dcBar'),
            cmd: document.getElementById('cmBar'),
          }[v],
          up = pin && getComputedStyle(pin).position === 'sticky' ? pin.getBoundingClientRect().top : end;
        return [
          document.querySelector('#homeBtn').getBoundingClientRect().top,
          up - end,
          nav.contains(document.elementFromPoint(innerWidth / 2, 24)),
        ];
      }, v);
      if (!(at[0] >= 0 && at[1] > -5 && at[2])) away.push(v + ' ' + at);
    }
    ok(`${w}×${h}: шапка на месте во всех разделах`, !away.length, away.join('; '));
    await q.context().close();
  }

  /* the sources open from the menu above any place */
  await p.tap('.tile[data-tab=signal]');
  await p.tap('#menuBtn');
  ok('источники', (await after(p, () => p.tap('#srcBtn'))) === 'src');
  ok('из источников обратно в раздел', (await after(p, () => p.goBack())) === 'signal');

  ok('перезагрузка остаётся в разделе', (await after(p, () => p.reload())) === 'signal');
  ok('и «Назад» из него в меню', (await after(p, () => p.goBack())) === 'home');
  await p.tap('.tile[data-tab=signal]');
  await p.goto('about:blank');
  await p.goto(at);
  await p.waitForTimeout(150);
  ok('новый запуск всегда с меню', (await seen(p)) === 'home');

  for (const [hash, v] of [
    ['#box', 'box'],
    ['#symptoms', 'ref'],
    ['#zzz', 'home'],
  ]) {
    const q = await open(hash);
    const first = await seen(q);
    if (v !== 'home') await q.touchscreen.tap(180, 300);
    ok(`открытие по адресу ${hash}, «Назад» в меню`, first === v && (v === 'home' || (await after(q, () => q.goBack())) === 'home'), first);
    await q.context().close();
  }

  /* The scanner is an app for Android: there the tile is a link to it, with #scan of the same page for a phone without the app */
  const droid = await (
    await b.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/143 Mobile', viewport: { width: 393, height: 851 } })
  ).newPage();
  for (const f of ['index.html', 'en.html']) {
    await droid.goto(dir + f);
    const link = await droid.getAttribute('.tile[href^="intent:"]', 'href'),
      extra = link.match(
        /^intent:\/\/open#Intent;scheme=naladchik-scanner;package=ee\.naladchik\.scanner;S\.browser_fallback_url=([^;]+);end$/,
      );
    ok(`Android, ${f}: плитка запускает сканер`, extra && decodeURIComponent(extra[1]) === dir + f + '#scan', link);
    await droid.evaluate((to) => (location.href = to), decodeURIComponent(extra[1]));
    await droid.waitForTimeout(150);
    ok('без сканера: сообщение', (await seen(droid)) === 'scan');
    ok('и кнопка плиток ведёт в меню', (await after(droid, () => droid.click('#homeBtn'))) === 'home');
  }
  await droid.context().close();

  /* The first tap on a number selects it, the second one puts the cursor */
  const mark = (id) =>
    p.evaluate((id) => {
      const e = document.getElementById(id) || document.getElementById('box').shadowRoot.getElementById(id);
      return [e.selectionStart, e.selectionEnd, e.value.length].join();
    }, id);
  await p.tap('.tile[data-tab=signal]');
  for (const id of ['sgX', 'sgN', 'sgY', 'sgLo', 'sgHi']) {
    const n = (await p.inputValue('#' + id)).length;
    await p.tap('#' + id);
    ok(`касание ${id} выделяет число`, (await mark(id)) === [0, n, n].join(), await mark(id));
  }
  await p.tap('#sgN');
  await p.keyboard.type('6912');
  ok('ввод заменяет число', (await p.inputValue('#sgN')) === '6912' && (await p.inputValue('#sgX')) === '8', await p.inputValue('#sgN'));
  await p.waitForTimeout(600); /* sooner it is a double tap, which selects the word */
  await p.tap('#sgN');
  const [from, to] = (await mark('sgN')).split(',');
  ok('второе касание ставит курсор', from === to, from + '–' + to);
  await p.tap('#homeBtn');
  await p.tap('.tile[data-tab=tune]');
  await p.click('[data-src=model]');
  const k = (await p.inputValue('#inK')).length;
  await p.tap('#inK');
  ok('в расчёте так же', (await mark('inK')) === [0, k, k].join(), await mark('inK'));
  await p.tap('nav [data-tab=box]');
  await p.waitForTimeout(200);
  await p.locator('#lv-sp').tap();
  const m = (await mark('lv-sp')).split(',');
  ok('и в песочнице', m[0] === '0' && m[1] === m[2] && +m[2] > 0, m.join());

  ok('нет ошибок скриптов', !errs.length, errs.join('; '));
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
