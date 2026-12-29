/* An update on a phone: the former version is installed and filled in, then the site gets the new one. Everything typed and chosen stays.
   node test/update.js . [the former version for git, by default the last one with another build] */
const { chromium } = require('playwright'),
  { execFileSync } = require('child_process'),
  path = require('path'),
  fs = require('fs'),
  serve = require('./server');
const root = path.resolve(process.argv[2]),
  git = (...a) => execFileSync('git', ['-C', root, ...a], { maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }),
  former =
    process.argv[3] ||
    git('log', '-3', '--format=%h', '--', 'sw.js')
      .toString()
      .trim()
      .split('\n')
      .find((c) => !git('show', c + ':sw.js').equals(fs.readFileSync(path.join(root, 'sw.js'))));
let bad = 0;
const ok = (title, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + title, good ? '' : ` [${got}]`);
};
(async () => {
  let fresh = false,
    down = false;
  const { at, close } = await serve(
    (f) => {
      try {
        return fresh ? fs.readFileSync(path.join(root, f)) : git('show', `${former}:${f}`);
      } catch (e) {
        return null;
      }
    },
    () => down,
  );
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 393, height: 851 }, serviceWorkers: 'allow' })).newPage(),
    errs = [];
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(at + '#tune');
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await p.waitForFunction(() => window.pidBox);
  /* In every section the last button of each group and another number in the first field */
  await p.evaluate(async () => {
    for (const s of document.querySelectorAll('main section[data-view]')) {
      window.pidApp.show(s.dataset.view);
      for (const g of s.querySelectorAll('.seg'))
        [...g.querySelectorAll('button')]
          .filter((e) => e.checkVisibility())
          .at(-1)
          ?.click();
      const f = [...s.querySelectorAll('input[type=text][inputmode=decimal]')].find((e) => e.checkVisibility() && /^\d+$/.test(e.value));
      if (f) {
        f.value = String(+f.value + 1);
        f.dispatchEvent(new Event('input', { bubbles: true }));
        f.dispatchEvent(new Event('change', { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  });
  await p.waitForTimeout(400);
  await p.reload();
  await p.waitForFunction(() => window.pidBox);
  const state = () =>
    p.evaluate(() => {
      const o = {};
      for (const e of document.querySelectorAll('main :is(input[type=text], select)[id]')) o['#' + e.id] = e.value;
      for (const e of document.querySelectorAll('main section[id] .seg button'))
        o[`${e.closest('section').id} ${Object.entries(e.dataset).join()}`] = e.getAttribute('aria-pressed');
      return o;
    });
  const before = await state();
  fresh = true;
  await p.reload();
  await p.waitForSelector('#newVer:not([hidden])');
  ok('новая версия предложена', true);
  await Promise.all([p.waitForNavigation(), p.click('#newVer button')]);
  await p.waitForFunction(() => window.pidBox);
  const after = await state(),
    group = (k) => k.split(',')[0],
    /* A chosen button that the new version does not have any more: its group takes another one */
    gone = Object.keys(before)
      .filter((k) => before[k] === 'true' && !(k in after))
      .map(group),
    lost = Object.keys(before).filter((k) => k in after && after[k] !== before[k] && !gone.includes(group(k)));
  ok(
    `введённое и выбранное на месте: ${Object.keys(before).length}`,
    !lost.length,
    lost
      .slice(0, 6)
      .map((k) => `${k}: ${before[k]} → ${after[k]}`)
      .join('; '),
  );
  const build = (s) => s.match(/BUILD = '(\w+)'/)[1];
  const shown = await p.evaluate(
    () =>
      new Promise((done) => {
        const c = new MessageChannel();
        c.port1.onmessage = (e) => done(e.data);
        navigator.serviceWorker.controller.postMessage('build', [c.port2]);
      }),
  );
  ok('работает новая сборка', shown === build(fs.readFileSync(path.join(root, 'sw.js'), 'utf8')), shown);
  down = true;
  await p.reload();
  await p.waitForFunction(() => window.pidBox);
  ok('после обновления открывается без сети', JSON.stringify(await state()) === JSON.stringify(after));
  ok('ошибок на странице нет', !errs.length, errs.slice(0, 3).join('; '));
  await b.close();
  close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.log('FAIL', e.message);
  process.exit(1);
});
