/* The same page in another browser: every section shows what Chromium shows, nothing sticks out, the main ways work, it starts offline.
   node test/browsers.js . webkit|firefox. WebKit is the engine of Safari */
const playwright = require('playwright'),
  fs = require('fs'),
  path = require('path'),
  serve = require('./server');
const root = path.resolve(process.argv[2]),
  name = process.argv[3];
let bad = 0;
const ok = (title, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + title, good ? '' : ` [${got}]`);
};
const VIEWS = fs
  .readFileSync(path.join(root, 'src/app.js'), 'utf8')
  .match(/VIEWS =\s*'([a-z ]+)'/)[1]
  .split(' ');
const file = (f) => {
  const p = path.join(root, f);
  return p.startsWith(root) && fs.existsSync(p) ? fs.readFileSync(p) : null;
};

(async () => {
  let down = false;
  const { at, close } = await serve(file, () => down),
    b = await playwright[name].launch(),
    chrome = await playwright.chromium.launch(),
    errs = [];
  const open = async (browser, url, width = 393, height = 851) => {
    const p = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })).newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(at + url);
    await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
    return p;
  };
  const show = (p, v) => p.evaluate((v) => window.pidApp.show(v), v);
  const text = (p, v) =>
    p.evaluate((v) => {
      const e = document.getElementById(v);
      return ((e.shadowRoot || e).textContent || '').replace(/\s+/g, ' ');
    }, v);

  /* ---------- every section, the texts and numbers of both browsers side by side ---------- */
  for (const edition of ['index.html', 'en.html']) {
    const [mine, theirs] = await Promise.all([open(b, edition), open(chrome, edition)]),
      differ = [];
    for (const v of VIEWS) {
      const [x, y] = await Promise.all([mine, theirs].map(async (p) => (await show(p, v), await p.waitForTimeout(60), text(p, v))));
      if (x !== y) {
        const i = [...x].findIndex((c, i) => c !== y[i]);
        differ.push(`${v}: ${x.slice(i - 20, i + 30)} | ${y.slice(i - 20, i + 30)}`);
      }
      if (x.length < 20) differ.push(`${v}: empty`);
    }
    ok(`${edition}: во всех ${VIEWS.length} разделах то же, что в Chromium`, !differ.length, differ.slice(0, 4).join('; '));
    await Promise.all([mine, theirs].map((p) => p.context().close()));
  }

  /* ---------- layout ---------- */
  for (const width of [320, 360, 393, 412, 768, 1280])
    for (const edition of ['index.html', 'en.html']) {
      const p = await open(b, edition, width),
        out = [];
      for (const v of VIEWS) {
        await show(p, v);
        out.push(
          ...(await p.evaluate((v) => {
            const out = [],
              root = document.getElementById(v).shadowRoot || document.getElementById(v);
            if (document.documentElement.scrollWidth > innerWidth) out.push(v + ' wide');
            for (const e of root.querySelectorAll('button, .tile, h3, label b')) {
              const r = e.getBoundingClientRect();
              if (
                r.width &&
                getComputedStyle(e).visibility !== 'hidden' &&
                !e.closest('.tw, .sr') &&
                (r.left < -0.5 || r.right > innerWidth + 0.5)
              )
                out.push(`${v} out ${e.textContent.trim().slice(0, 25)}`);
            }
            return out;
          }, v)),
        );
      }
      if (width < 700) {
        await show(p, 'home');
        const wide = await p.$$eval('#home .tile:not(.main)', (l) => [
          ...new Set(l.map((e) => Math.round(e.getBoundingClientRect().width))),
        ]);
        if (wide.length > 1) out.push('tiles ' + wide);
      }
      ok(`${edition}, ${width} px: ничего не выходит за край`, !out.length, out.slice(0, 5).join('; '));
      await p.context().close();
    }

  /* ---------- the main ways, done by hand ---------- */
  {
    const [mine, theirs] = await Promise.all([open(b, 'index.html'), open(chrome, 'index.html')]);
    const both = async (title, act, read) => {
      const [x, y] = await Promise.all(
        [mine, theirs].map(async (p) => {
          await act(p);
          await p.waitForTimeout(150);
          return String(await read(p));
        }),
      );
      ok(title, x === y && x.trim().length > 1, `${x.slice(0, 120)} | ${y.slice(0, 120)}`);
    };
    const tile = async (p, v, inside) => {
      if (await p.isVisible('#homeBtn')) await p.click('#homeBtn');
      if (inside) await p.click('#home [data-tab=book]');
      await p.click(`main [data-view]:not([hidden]) .tile[data-tab=${v}]`);
    };
    await both(
      'ПИД: ответ считается по введённым числам',
      async (p) => {
        await tile(p, 'tune');
        await p.fill('#y1', '62');
      },
      (p) => p.textContent('#bignums'),
    );
    await both(
      'масштабирование: таблица точек',
      async (p) => {
        await tile(p, 'signal');
        const field = p.locator('#signal input[type=text]:visible').first();
        await field.fill('12,5');
      },
      (p) => p.$eval('#signal', (e) => e.textContent.replace(/\s+/g, ' ')),
    );
    await both(
      'расчёты: значения',
      (p) => tile(p, 'tools', true),
      (p) => p.$$eval('#tools output', (l) => l.map((e) => e.textContent)),
    );
    await both(
      'команды: поиск',
      async (p) => {
        await tile(p, 'cmd', true);
        await p.fill('#cmFind', 'TON');
      },
      (p) => p.$$eval('#cmd .cmdl b', (l) => l.map((e) => e.textContent)),
    );
    await both(
      'словарь: поиск',
      async (p) => {
        await tile(p, 'dict', true);
        await p.fill('#dcFind', 'клапан');
      },
      (p) => p.innerText('#dict'),
    );
    await both(
      'позиция КИП',
      async (p) => {
        await tile(p, 'kip', true);
        await p.fill('#kpCode', 'TICA-7');
      },
      (p) => p.textContent('#kpList'),
    );
    await both(
      'маркировка Ex',
      async (p) => {
        await tile(p, 'ex', true);
        await p.fill('#exCode', 'II 2G Ex ia IIC T4 Gb');
      },
      (p) => p.textContent('#exList'),
    );
    await both(
      'тренажёр: проверка на схеме и показание',
      async (p) => {
        await p.evaluate(() =>
          localStorage.setItem('pid-train', JSON.stringify({ id: 'ma', run: { f: 'leak', did: [], wrong: [], log: [], at: 2 } })),
        );
        await p.reload();
        await tile(p, 'train');
        await p.click('#trWork [data-check=cab]');
        await p.click('#trWork [data-fault=leak]');
        await p.click('#trWork [data-fault=leak]');
      },
      (p) => p.textContent('#trWork'),
    );
    await both(
      'тест: начинается и заканчивается статистикой',
      async (p) => {
        await p.click('.tabs [data-tab=exam]');
        await p.click('#exSet [data-n="5"]');
        await p.click('[data-start]');
        await p.click('[data-stop]');
        await p.click('[data-stop]');
      },
      (p) => p.$$eval('#exWork .outs output', (l) => l.map((e) => e.textContent)),
    );
    await both(
      'песочница: считает и рисует',
      async (p) => {
        await tile(p, 'tune');
        await p.click('.tabs [data-tab=box]');
        await p.click('#box #go');
        await p.waitForTimeout(1200);
        await p.click('#box #go');
      },
      (p) =>
        p.evaluate(() => {
          const r = document.getElementById('box').shadowRoot;
          return /^[\d\s,]+/.test(r.getElementById('rT').textContent.trim()) && !/NaN|undefined/.test(r.textContent.replace(/<style.*/, ''))
            ? 'идёт'
            : 'стоит';
        }),
    );
    await both(
      'меню: светлая тема',
      async (p) => {
        await p.click('#menuBtn');
        await p.click('#menu [data-ui=light], #menu [data-ui-theme=light], #menu button:has-text("Светлая")');
      },
      (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor),
    );
    await Promise.all([mine, theirs].map((p) => p.context().close()));
  }

  /* ---------- the installed app: starts with the server gone and keeps what was typed ---------- */
  {
    const c = await b.newContext({ viewport: { width: 393, height: 851 } }),
      p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(at + '#tune');
    await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 20000 });
    await p.fill('#y1', '62');
    await p.waitForTimeout(300);
    down = true;
    await p.reload();
    await p.waitForFunction(() => window.pidBox);
    ok('без сети открывается, введённое на месте', (await p.inputValue('#y1')) === '62');
    const fonts = await p.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((x) => x.status === 'loaded').length;
    });
    ok('без сети: шрифты на месте', fonts >= 4, fonts);
    await c.close();
  }
  ok('ошибок на странице нет', !errs.length, errs.slice(0, 3).join('; '));
  await Promise.all([b.close(), chrome.close()]);
  close();
  console.log(bad ? `${name}, ПЛОХО: ${bad}` : `${name}: ВСЁ ПРОШЛО`);
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.log('FAIL', e.stack);
  process.exit(1);
});
