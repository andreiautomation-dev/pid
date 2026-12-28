/* The published site: waits for this build to arrive, then every file is the same as here and the page opens and counts.
   node test/site.js . https://.../pid/ */
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const [root, url] = process.argv.slice(2),
  local = (f) => fs.readFileSync(path.join(root, f)),
  get = async (f) => {
    const r = await fetch(url + f + '?' + Date.now()).catch(() => null);
    return r?.ok ? Buffer.from(await r.arrayBuffer()) : null;
  };
let bad = 0;
const ok = (name, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + name, good ? '' : ` [${got}]`);
};
(async () => {
  const sw = local('sw.js'),
    until = Date.now() + 12 * 60000;
  let here;
  while (!(here = (await get('sw.js'))?.equals(sw)) && Date.now() < until) await new Promise((r) => setTimeout(r, 10000));
  ok('на сайте эта сборка', here);
  const files = [...sw.toString().matchAll(/^\s*"([^"]+)": "sha256-/gm)].map((m) => m[1]),
    differ = [];
  for (const f of files) if (!(await get(f))?.equals(local(f))) differ.push(f);
  ok(`файлы те же, ${files.length}`, files.length > 10 && !differ.length, differ.join());
  const b = await chromium.launch(),
    p = await (await b.newContext()).newPage(),
    errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('requestfailed', (r) => errs.push(r.url()));
  await p.goto(url + '#tune');
  await p.waitForFunction(() => window.pidBox);
  ok('страница считает', /\d/.test(await p.textContent('#bignums')));
  await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForFunction(() => window.pidBox);
  ok('без сети открывается', /\d/.test(await p.textContent('#bignums')));
  ok('ошибок нет', !errs.length, errs.slice(0, 3).join('; '));
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.log('FAIL', e.stack);
  process.exit(1);
});
