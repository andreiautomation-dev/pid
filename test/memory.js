/* A broken record in the memory of the phone never stops the app: every key of every section with a damaged value.
   node test/memory.js index.html */
const { chromium } = require('playwright'),
  path = require('path'),
  fs = require('fs');
const page = 'file://' + path.resolve(process.argv[2]);
const VIEWS = fs
  .readFileSync(path.join(__dirname, '../src/app.js'), 'utf8')
  .match(/VIEWS =\s*'([a-z ]+)'/)[1]
  .split(' ');
let bad = 0;
const ok = (title, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + title, good ? '' : ` [${got}]`);
};
(async () => {
  const b = await chromium.launch();
  const open = async () => {
    const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
    p.setDefaultTimeout(8000);
    p.errs = [];
    p.on('pageerror', (e) => p.errs.push(e.message));
    await p.goto(page);
    return p;
  };
  const p = await open();
  for (const v of VIEWS) {
    await p.evaluate((v) => window.pidApp.show(v), v);
    await p.waitForTimeout(40);
  }
  await p.evaluate(() => {
    localStorage.setItem(
      'pid-train',
      JSON.stringify({
        id: 'ma',
        run: { f: 'leak', did: ['disp'], wrong: ['off'], log: ['disp', '!off'], at: 1 },
        best: { ma: { leak: 20 } },
        pts: { ma: { leak: 90 } },
      }),
    );
    localStorage.setItem(
      'pid-exam',
      JSON.stringify({ n: 5, i: 0, list: [{ id: 'ma', run: { f: 'leak', did: [], wrong: [], log: [], at: 0 } }] }),
    );
    localStorage.setItem('pid-ui-theme', 'light');
    localStorage.setItem('pid-lang', 'ru');
  });
  const saved = await p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('pid-'))));
  const want = [...fs.readFileSync(path.join(__dirname, '../src/menu.js'), 'utf8').matchAll(/^ +'(pid-[\w-]+)',$/gm)].map((m) => m[1]);
  console.log(
    '     ключей',
    Object.keys(saved).length,
    'в сбросе',
    want.length,
    'не записаны:',
    want.filter((k) => !(k in saved)).join(' ') || 'нет',
  );

  /* The whole value damaged, then every field of it, one at a time */
  const jobs = [];
  for (const k of new Set([...Object.keys(saved), ...want])) {
    for (const v of ['', '{', 'null', '3', '"x"', '[]', '{}', '[null]']) jobs.push([k, v]);
    let d;
    try {
      d = JSON.parse(saved[k]);
    } catch (e) {}
    if (d && typeof d === 'object')
      for (const f of Object.keys(d)) for (const v of [null, 'zzz', -1, [], { a: null }]) jobs.push([k, JSON.stringify({ ...d, [f]: v })]);
  }
  const wrong = {};
  const work = async () => {
    const q = await open();
    for (let job; (job = jobs.shift());) {
      const [k, v] = job;
      q.errs.length = 0;
      await q.evaluate(
        ([k, v]) => {
          localStorage.clear();
          localStorage.setItem(k, v);
        },
        [k, v],
      );
      await q.reload();
      const got = await q
        .evaluate((views) => {
          const out = [];
          if (!window.pidApp || !window.pidBox || !window.pidTune) return ['не запустилось'];
          for (const v of views) {
            window.pidApp.show(v);
            const e = document.getElementById(v),
              t = (e.shadowRoot || e).textContent;
            if (t.trim().length < 40) out.push(v + ' пусто');
          }
          if (!/\d/.test(document.getElementById('bignums').textContent)) out.push('ПИД без ответа');
          return out;
        }, VIEWS)
        .catch((e) => [e.message.split('\n')[0]]);
      got.push(...q.errs);
      if (got.length) (wrong[k] ??= []).push(`${v.slice(0, 90)} → ${got[0]}`);
    }
    await q.context().close();
  };
  const count = jobs.length;
  await Promise.all([1, 2, 3, 4].map(work));
  for (const k of new Set([...Object.keys(saved), ...want])) ok(k, !wrong[k], wrong[k]?.slice(0, 3).join(' | '));
  await b.close();
  console.log(`повреждений проверено: ${count}`);
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
