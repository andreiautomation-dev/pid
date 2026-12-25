// The site as an installed app: offline start, updates, a neighbour on the same origin. node test/pwa.js <folder of the site> <axe.min.js>
const { chromium } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const root = path.resolve(process.argv[2] || '.'),
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
let bad = 0;
const ok = (n, c, x = '') => {
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (x === '' ? '' : '  [' + x + ']'));
};
const TYPE = {
  html: 'text/html',
  js: 'text/javascript',
  png: 'image/png',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
};
(async () => {
  let edit = (f, b) => b,
    broken = false,
    down = false;
  const hits = [];
  const srv = http
    .createServer((q, r) => {
      const u = new URL(q.url, 'http://x').pathname;
      hits.push(u);
      if (down) return q.socket.destroy();
      let f = u.startsWith('/pid/') ? u.slice(5) || 'index.html' : null;
      if (u === '/other/') {
        r.setHeader('content-type', 'text/html');
        return r.end('<title>other</title>');
      }
      const p = f && path.join(root, f);
      if (!p || !p.startsWith(root) || !fs.existsSync(p) || (broken && f === 'index.html')) {
        r.statusCode = 404;
        return r.end();
      }
      r.setHeader('content-type', TYPE[f.split('.').pop()] || 'text/plain');
      r.setHeader('cache-control', 'max-age=600');
      r.end(edit(f, fs.readFileSync(p)));
    })
    .listen(0);
  const at = `http://localhost:${srv.address().port}/pid/`,
    b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--font-render-hinting=none'] });
  const ctx = await b.newContext({
      viewport: { width: 360, height: 740 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'allow',
    }),
    p = await ctx.newPage(),
    errs = [],
    away = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  ctx.on('request', (q) => {
    if (!q.url().startsWith(at) && !/^(blob|data):/.test(q.url())) away.push(q.url());
  });
  await p.goto(at);
  await p.click('#home [data-tab=tune]');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  ok('ничего не просит у чужих сайтов', !away.length, away.slice(0, 3).join());
  ok('первый запуск без сообщения о новой версии', await p.isHidden('#newVer'));
  const s = await ctx.newCDPSession(p);
  const inst = await s.send('Page.getInstallabilityErrors').catch((e) => ({ installabilityErrors: [e.message] }));
  ok(
    'браузер разрешает установку',
    !inst.installabilityErrors.filter((e) => e.errorId !== 'in-incognito').length,
    JSON.stringify(inst.installabilityErrors),
  );
  const man = await s.send('Page.getAppManifest');
  const m = JSON.parse(man.data);
  const sizes = await p.evaluate(
    async (l) =>
      Promise.all(
        l.map(
          (i) =>
            new Promise((z) => {
              const x = new Image();
              x.onload = () => z(x.naturalWidth + 'x' + x.naturalHeight === i.sizes);
              x.onerror = () => z(false);
              x.src = i.src;
            }),
        ),
      ),
    m.icons,
  );
  ok('манифест без ошибок, размеры значков верны', !man.errors.length && sizes.every(Boolean), m.name + ', ' + sizes.length);
  ok('распознавания по фото здесь нет', await p.isHidden('#photoBox'));
  await p.fill('#y1', '62');
  await p.waitForTimeout(100);
  const kp = await p.textContent('#bignums');

  /* No network, the server is gone, and a neighbour has cleared every cache of the origin */
  await p.evaluate(async () => {
    await caches.open('x');
    for (const k of await caches.keys()) await caches.delete(k);
  });
  down = true;
  hits.length = 0;
  const off = async (tag) => {
    await p.goto(at);
    await p.waitForTimeout(400);
    await p.tap('#home [data-tab=tune]');
    ok(tag + ': открывается', (await p.textContent('#bignums')) === kp && (await p.inputValue('#y1')) === '62', kp.slice(0, 20));
    const f = await p.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((x) => x.status === 'loaded').length;
    });
    ok(tag + ': шрифты на месте', f >= 4, f);
    await p.tap('[data-tab=box]');
    await p.waitForTimeout(150);
    await p.tap('#go');
    await p.waitForTimeout(600);
    ok(
      tag + ': песочница живая',
      /t = [1-9\d]/.test(await p.evaluate(() => document.querySelector('#box').shadowRoot.querySelector('#rT').textContent)),
    );
    await p.tap('[data-tab=ref]');
    await p.fill('#q', 'залипание');
    await p.waitForTimeout(250);
    ok(tag + ': поиск работает', /Нашлось в \d+/.test(await p.textContent('#qInfo')));
    await p.fill('#q', '');
    await p.tap('[data-tab=tune]');
  };
  await off('без сети');
  const p2 = await ctx.newPage();
  await p2.goto(at + '#box');
  await p2.waitForTimeout(400);
  ok('ярлык «Песочница» открывает вкладку без сети', (await p2.evaluate(() => document.documentElement.dataset.view)) === 'box');
  await p2.close();

  /* A new version: a broken download changes nothing, a good one offers to restart */
  down = false;
  const mark = 'версия-проверка',
    build = /BUILD = '(\w+)'/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'))[1],
    fresh = (d) => Buffer.from(d.toString().replace('<h1 class="sr">', `<h1 class="sr" data-v="${mark}">`).replace(build, 'new1')),
    hash = (d) => 'sha256-' + crypto.createHash('sha256').update(d).digest('base64'),
    swap = (f, d) => {
      if (f === 'index.html') return fresh(d);
      if (f !== 'sw.js') return d;
      const page = fs.readFileSync(path.join(root, 'index.html'));
      return Buffer.from(
        d
          .toString()
          .replace(hash(page), hash(fresh(page)))
          .replace(build, 'new1'),
      );
    };
  edit = swap;
  broken = true;
  await p.goto(at);
  await p.waitForTimeout(900);
  ok('сбой загрузки новой версии: работает прежняя', (await p.isHidden('#newVer')) && !(await p.$(`[data-v="${mark}"]`)));
  broken = false;
  edit = (f, d) => (f === 'index.html' ? d : swap(f, d));
  await p.reload();
  await p.waitForTimeout(900);
  ok('сервер отдал старую страницу к новой версии: работает прежняя', await p.isHidden('#newVer'));
  edit = swap;
  down = true;
  await p.reload();
  await p.waitForTimeout(300);
  ok('и без сети тоже', (await p.inputValue('#y1')) === '62');
  down = false;
  hits.length = 0;
  await p.reload();
  await p.waitForSelector('#newVer:not([hidden])');
  ok('новая версия: предложение обновить', true);
  const got = [...new Set(hits)].filter((u) => u !== '/pid/sw.js');
  ok('обновление скачивает только изменившийся файл', got.join() === '/pid/index.html', got.join());
  const box = await p.evaluate(() => {
    const r = document.getElementById('newVer').getBoundingClientRect(),
      m = document.getElementById('mbar').getBoundingClientRect();
    return [r.left >= 0, r.right <= innerWidth, m.height === 0 || r.bottom <= m.top];
  });
  ok('сообщение помещается и не закрывает панель результата', box.every(Boolean), box.join());
  await p.screenshot({ path: '/tmp/shots/pwa-new.png' });
  if (axe) {
    await p.addScriptTag({ content: axe });
    const v = await p.evaluate(async () =>
      (await axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => x.id + ': ' + x.nodes[0].html.slice(0, 80)),
    );
    ok('axe', !v.length, v.join('; '));
  }
  await Promise.all([p.waitForNavigation(), p.tap('#newVer button')]);
  await p.waitForTimeout(400);
  ok(
    'после «Обновить» новая версия, данные на месте',
    !!(await p.$(`[data-v="${mark}"]`)) && (await p.inputValue('#y1')) === '62' && (await p.isHidden('#newVer')),
  );
  down = true;
  await off('новая версия без сети');
  const left = await p.evaluate(
    () =>
      new Promise((z) => {
        const o = indexedDB.open('pid-app-files');
        o.onsuccess = () => {
          const q = o.result.transaction('files').objectStore('files').getAllKeys();
          q.onsuccess = () => z(q.result);
        };
      }),
  );
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'),
    files = JSON.parse(sw.match(/FILES = (\{[\s\S]*?\});/)[1]),
    list = Object.keys(files),
    old = hash(fs.readFileSync(path.join(root, 'index.html')));
  ok('старые файлы удалены', left.length === new Set(Object.values(files)).size && !left.includes(old), left.length);
  ok('без ошибок страницы', !errs.length, errs.join('; '));

  /* The file list matches the folder */
  ok(
    'все файлы из списка существуют',
    list.every((f) => fs.existsSync(path.join(root, f))),
    list.length,
  );
  console.log(bad ? 'НЕ ПРОЙДЕНО: ' + bad : 'ВСЁ ПРОЙДЕНО');
  await b.close();
  srv.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.log('FAIL ' + e.message);
  process.exit(1);
});
