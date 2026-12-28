/* The menu: node test/menu.js . axe.min.js
   Runs the site from a local server, because the update and the screen lock need one */
const { chromium } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const root = path.resolve(process.argv[2] || '.'),
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
const TYPE = {
  html: 'text/html',
  js: 'text/javascript',
  png: 'image/png',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
};
let bad = 0;
const ok = (n, c, x = '') => {
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (x === '' ? '' : '  [' + x + ']'));
};
(async () => {
  let edit = (f, d) => d,
    down = false;
  const srv = http
    .createServer((q, r) => {
      if (down) return q.socket.destroy();
      const f = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html',
        p = path.join(root, f);
      if (!p.startsWith(root) || !fs.existsSync(p)) {
        r.statusCode = 404;
        return r.end();
      }
      r.setHeader('content-type', TYPE[f.split('.').pop()] || 'text/plain');
      r.end(edit(f, fs.readFileSync(p)));
    })
    .listen(0);
  const at = `http://localhost:${srv.address().port}/`,
    b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    ctx = await b.newContext({
      viewport: { width: 320, height: 568 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'light',
      serviceWorkers: 'allow',
    }),
    p = await ctx.newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  /* The browser of the test has no screen to keep on: count the requests instead */
  await p.addInitScript(() => {
    window.locks = 0;
    const wakeLock = {
      async request() {
        const l = new EventTarget();
        window.locks++;
        l.release = async () => {
          window.locks--;
          l.dispatchEvent(new Event('release'));
        };
        return l;
      },
    };
    Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true });
  });
  await p.goto(at + '#tune');
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  const open = () => p.evaluate(() => document.getElementById('menu').open),
    light = () => p.evaluate(() => document.documentElement.getAttribute('data-ui') === 'light'),
    bar = () => p.getAttribute('meta[name=theme-color]', 'content'),
    locks = () => p.evaluate(() => window.locks);

  /* Open and close */
  ok('меню закрыто при запуске', !(await open()));
  await p.tap('#menuBtn');
  ok('кнопка открывает меню', await open());
  const fit = await p.evaluate(() => {
    const m = document.getElementById('menu'),
      r = m.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && m.scrollWidth <= m.clientWidth;
  });
  ok('меню помещается на самом узком телефоне', fit);
  const small = await p.$$eval('#menu button', (l) =>
    l.filter((x) => x.offsetParent && x.getBoundingClientRect().height < 28).map((x) => x.id || x.textContent),
  );
  ok('кнопки не мельче 28 px', !small.length, small.join());
  await p.keyboard.press('Escape');
  ok('Esc закрывает и возвращает фокус на кнопку', !(await open()) && (await p.evaluate(() => document.activeElement.id)) === 'menuBtn');
  await p.tap('#menuBtn');
  await p.touchscreen.tap(4, 560);
  ok('касание мимо меню закрывает его', !(await open()));

  /* Theme */
  await p.tap('#menuBtn');
  ok(
    'сначала тёмная, хотя в телефоне светлая',
    !(await light()) && (await p.getAttribute('[data-theme-set=dark]', 'aria-pressed')) === 'true',
  );
  await p.tap('[data-theme-set=light]');
  ok('светлая', (await light()) && (await bar()) === '#ffffff');
  await p.tap('[data-theme-set=auto]');
  ok('авто: как в телефоне', await light());
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.waitForTimeout(60);
  ok('авто меняется вместе с телефоном', !(await light()) && (await bar()) === '#0e151a');
  await p.emulateMedia({ colorScheme: 'light' });
  await p.reload();
  ok('после перезапуска выбор тот же', (await light()) && (await p.getAttribute('[data-theme-set=auto]', 'aria-pressed')) === 'true');
  for (const t of ['dark', 'light']) {
    await p.tap('#menuBtn');
    await p.tap(`[data-theme-set=${t}]`);
    for (const s of await p.$$('#menu details:not([open]) summary')) await s.tap();
    if (axe) {
      await p.evaluate(axe);
      const v = await p.evaluate(async () =>
        (await axe.run(document.getElementById('menu'), { resultTypes: ['violations'] })).violations.map(
          (x) => x.id + ': ' + x.nodes[0].html.slice(0, 80),
        ),
      );
      ok('axe, тема ' + t, !v.length, v.join('; '));
    }
    await p.tap('#menuX');
  }

  /* The screen stays on only while the model runs */
  await p.tap('#menuBtn');
  await p.tap('#awake');
  ok('экран не держится, пока песочница не запущена', (await locks()) === 0 && (await p.getAttribute('#awake', 'aria-checked')) === 'true');
  await p.tap('#menuX');
  await p.tap('[data-tab=box]');
  await p.tap('#go');
  await p.waitForTimeout(100);
  ok('живой режим: экран не гаснет', (await locks()) === 1, await locks());
  await p.tap('#go');
  await p.waitForTimeout(50);
  ok('пауза отпускает экран', (await locks()) === 0, await locks());
  await p.tap('#go');
  await p.waitForTimeout(50);
  await p.tap('[data-tab=ref]');
  await p.waitForTimeout(50);
  ok('другая вкладка отпускает экран', (await locks()) === 0, await locks());
  await p.tap('[data-tab=box]');
  await p.waitForTimeout(50);
  ok('возврат держит снова', (await locks()) === 1, await locks());
  await p.tap('#menuBtn');
  await p.tap('#awake');
  await p.waitForTimeout(50);
  ok('выключатель отпускает сразу', (await locks()) === 0, await locks());
  await p.tap('#menuX');

  /* Reset */
  await p.tap('[data-tab=tune]');
  await p.fill('#y1', '62');
  await p.evaluate(() => localStorage.setItem('planner-data', 'чужое'));
  await p.evaluate(() => window.pidApp.show('types'));
  await p.fill('#dR', '3,14');
  await p.evaluate(() => window.pidApp.show('signal'));
  const scale = () =>
    p.evaluate(
      () =>
        ['sgX', 'sgLo', 'sgHi', 'sgY'].map((id) => document.getElementById(id).value).join() +
        ',' +
        document.getElementById('sgYn').textContent,
    );
  for (const dir of ['out', 'in']) {
    await p.tap(`[data-dir=${dir}]`);
    await p.tap('[data-sig=v10]');
    await p.fill('#sgLo', '-50');
    await p.fill('#sgHi', '150');
  }
  await p.tap('#sgUnit');
  await p.tap('[data-unit=C]');
  await p.tap('#menuBtn');
  await p.tap('#reset');
  ok('первое касание только спрашивает', /ещё раз/.test(await p.textContent('#reset')) && (await p.inputValue('#y1')) === '62');
  await p.tap('#menuX');
  await p.tap('#menuBtn');
  ok('закрытие меню отменяет вопрос', !/ещё раз/.test(await p.textContent('#reset')));
  await p.tap('#reset');
  await Promise.all([p.waitForNavigation(), p.tap('#reset')]);
  await p.waitForTimeout(200);
  const back = [await scale()];
  await p.tap('[data-dir=out]');
  back.push(await scale());
  ok('сброс: масштабирование сразу 0–100 % на входе и на выходе', back.join(' ') === '12,0,100,50,% 12,0,100,50,%', back.join(' '));
  ok('сброс: типы данных', (await p.inputValue('#dR')) === '10', await p.inputValue('#dR'));
  ok(
    'второе возвращает пример, тема и чужие данные целы',
    (await p.inputValue('#y1')) === '50' && (await light()) && (await p.evaluate(() => localStorage.getItem('planner-data'))) === 'чужое',
    await p.inputValue('#y1'),
  );

  /* Update */
  const msg = () => p.textContent('#updateMsg'),
    check = async (t) => {
      await p.tap('#update');
      await p.waitForFunction((x) => document.getElementById('updateMsg').textContent.includes(x), t).catch(() => {});
      return (await msg()).includes(t);
    };
  await p.tap('#menuBtn');
  ok('показана версия', /Версия \d+\.\d+(\.\d+)? \(\d\d\.\d\d\.\d{4}\)/.test(await p.textContent('#menu')));
  ok('последняя версия', await check('последняя'), await msg());
  down = true;
  ok('без связи так и написано', await check('нет связи'), await msg());
  down = false;
  const build = /BUILD = '(\w+)'/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'))[1],
    fresh = (d) => Buffer.from(d.toString().replace('<h1 class="sr">', '<h1 class="sr" data-new>').replace(build, 'new1')),
    hash = (d) => 'sha256-' + crypto.createHash('sha256').update(d).digest('base64'),
    page = fs.readFileSync(path.join(root, 'index.html'));
  edit = (f, d) =>
    f === 'index.html'
      ? fresh(d)
      : f === 'sw.js'
        ? Buffer.from(
            d
              .toString()
              .replace(hash(page), hash(fresh(page)))
              .replace(build, 'new1'),
          )
        : d;
  ok('новая версия найдена', await check('загружена'), await msg());
  ok('кнопка меняется на «Обновить»', (await p.textContent('#update')) === 'Обновить');
  await Promise.all([p.waitForNavigation(), p.tap('#update')]);
  ok('после «Обновить» работает новая', !!(await p.$('h1[data-new]')));
  ok('без ошибок страницы', !errs.length, errs.join('; '));

  console.log(bad ? 'НЕ ПРОЙДЕНО: ' + bad : 'ВСЁ ПРОЙДЕНО');
  await b.close();
  srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.log('FAIL ' + e.message);
  process.exit(1);
});
