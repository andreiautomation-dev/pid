/* The English edition: node test/en.js . axe.min.js [parts]; the parts can run side by side: text,switch,layout
   Every state of the three tabs in both languages side by side: no Russian is left, the numbers are the same */
const { chromium } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const root = path.resolve(process.argv[2] || '.'),
  axe = fs.readFileSync(process.argv[3], 'utf8'),
  parts = (process.argv[4] || 'text,switch,layout').split(',');
const TYPE = { html: 'text/html', js: 'text/javascript', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
let bad = 0;
const ok = (n, c, x = '') => {
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (x === '' ? '' : '  [' + x + ']'));
};
(async () => {
  let down = false;
  const srv = http
    .createServer((q, r) => {
      if (down) return q.socket.destroy();
      const u = new URL(q.url, 'http://x').pathname,
        p = path.join(root, u.endsWith('/') ? u + 'index.html' : u);
      if (!p.startsWith(root) || !fs.existsSync(p)) {
        r.statusCode = 404;
        return r.end();
      }
      r.setHeader('content-type', TYPE[p.split('.').pop()] || 'text/plain');
      r.end(fs.readFileSync(p));
    })
    .listen(0);
  const at = `http://localhost:${srv.address().port}/`,
    b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    errs = [];
  /* Everything the page says: texts, names for a screen reader, hints in the fields, letters on the canvas */
  const init = () => {
    const drawn = new Set(),
      own = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...a) {
      drawn.add(String(t));
      return own.call(this, t, ...a);
    };
    window.said = () => {
      const out = [document.title, ...drawn];
      const walk = (root) => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        while (w.nextNode()) {
          const n = w.currentNode;
          if (n.nodeType === 3) {
            if (!n.parentElement?.closest('script, style, #dict [lang=ru]')) out.push(n.data);
          } else {
            for (const a of ['aria-label', 'placeholder', 'title', 'alt', 'label']) if (n.hasAttribute(a)) out.push(n.getAttribute(a));
            if (n.matches('input:not([type=checkbox])')) out.push(n.value);
            if (n.shadowRoot) walk(n.shadowRoot);
          }
        }
      };
      walk(document.body);
      return out.map((s) => s.trim()).filter(Boolean);
    };
  };
  const open = async (url, { lang, view = { width: 1280, height: 900 }, ctx, store = {} } = {}) => {
    ctx ??= await b.newContext({ viewport: view });
    const p = await ctx.newPage();
    p.ctx = ctx;
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(init);
    if (lang) store['pid-lang'] = lang;
    if (Object.keys(store).length)
      await p.addInitScript((s) => {
        if (!sessionStorage.seeded) for (const k in s) localStorage.setItem(k, s[k]);
        sessionStorage.seeded = 1;
      }, store);
    await p.goto(url);
    await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
    return p;
  };

  const R = "document.getElementById('box').shadowRoot";

  /* ---------- every state in both languages ---------- */
  const texts = async () => {
    const left = new Set(),
      differ = [],
      comma = new Set();
    const [ru, en] = [await open(at + '#tune'), await open(at + 'en.html#tune')];
    const numbers = (list) =>
      list
        .join(' ')
        .replaceAll(',', '.')
        .match(/\d+(\.\d+)?/g)
        ?.join(' ') ?? '';
    let states = 0;
    async function both(name, act, compare) {
      for (const p of [ru, en]) await p.evaluate(act);
      await en.waitForTimeout(30);
      const said = await en.evaluate(() => window.said());
      states++;
      for (const s of said) {
        if (/[А-Яа-яЁё«»]/.test(s) && !['Language / Язык', 'Русский'].includes(s)) left.add(s.slice(0, 90));
        if (/\d,\d/.test(s) && s !== '0,05') comma.add(s.slice(0, 90));
      }
      if (compare) {
        const [x, y] = [numbers(await ru.evaluate(compare)), numbers(await en.evaluate(compare))];
        if (x !== y) {
          const i = [...x].findIndex((c, k) => c !== y[k]) - 20;
          differ.push(`${name}: ${x.slice(Math.max(i, 0)).slice(0, 60)} / ${y.slice(Math.max(i, 0)).slice(0, 60)}`);
        }
      }
    }
    await both('tiles', "window.pidApp.show('home')");
    for (const dir of ['in', 'out'])
      for (const s of ['ma4', 'ma0', 'v10', 'v1', 'pm10'])
        for (const n of [13824, 30000, 32767, -500, -1000, -7000, -32768])
          await both(
            `signal ${dir} ${s} ${n}`,
            `for (const q of ['[data-dir=${dir}]', '[data-sig=${s}]']) document.querySelector(q).click(); { const e = document.getElementById('sgN'); e.value = '${n}'; e.dispatchEvent(new Event('input')); }`,
            `[...document.querySelectorAll('#sgSay, #sgRows td, #sgNe td')].map((e) => e.textContent)`,
          );
    ok(
      'английский список единиц по алфавиту',
      (await en.evaluate(() => [...document.querySelectorAll('.u-grid h3')].map((e) => e.textContent).join())) ===
        'Flow,Level,Pressure,Temperature',
    );
    const text = (sel) => `[...document.querySelectorAll('${sel}')].map((e) => e.textContent)`;
    for (const src of ['step', 'model', 'lvl', 'ult', 'none'])
      for (const goal of ['smooth', 'bal', 'fast'])
        for (const form of ['isa', 'par', 'pb'])
          await both(
            `${src} ${goal} ${form}`,
            `for (const [k, v] of [['src', '${src}'], ['goal', '${goal}'], ['form', '${form}']]) document.querySelector('[data-' + k + '="' + v + '"]').click()`,
            text('#bignums, #verdict, #tbl, #methodLine'),
          );
    for (const loop of await en.evaluate("[...document.querySelector('#loopSel').options].map((o) => o.value)"))
      await both(
        'loop ' + loop,
        `{ const s = document.querySelector('#loopSel'); s.value = '${loop}'; for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true })); }`,
        text('#bignums, #verdict'),
      );
    /* wrong and unusual input: each message once */
    for (const [src, id, v] of [
      ['step', 'u1', '40'],
      ['step', 'idT63', '1'],
      ['model', 'inK', '-2'],
      ['model', 'inL', '0'],
      ['model', 'inL', '100'],
      ['model', 'inL', '0,05'],
      ['ult', 'inKu', '0'],
      ['lvl', 'lvY1', '50'],
      ['lvl', 'lvT', '0'],
      ['lvl', 'lvMax', '0'],
      ['lvl', 'lvMax', '1'],
      ['lvl', 'lvU1', '30'],
    ])
      await both(
        `${id} = ${v}`,
        `{ document.querySelector('[data-src="${src}"]').click(); const e = document.getElementById('${id}'), was = e.value; e.value = '${v}'; e.dispatchEvent(new Event('input', { bubbles: true })); window.back = () => { e.value = was; e.dispatchEvent(new Event('input', { bubbles: true })); }; }`,
        text('#bignums, #verdict'),
      ).then(() => Promise.all([ru, en].map((p) => p.evaluate('window.back()'))));
    await both('toasts', "document.querySelector('#rlUse').click()");
    await both('toBox', 'document.querySelector(\'[data-src="model"]\').click(); window.pidApp.tryOut(window.pidTune.result())');
    for (const id of await en.evaluate(`[...${R}.getElementById('pick').options].map((o) => o.value)`))
      for (const mode of ['auto', 'man', 'win'])
        await both(
          `${id} ${mode}`,
          `window.pidBox.open('${id}'); ${R}.querySelectorAll('details').forEach((d) => { d.open = true; }); ${R}.querySelector('#mode [data-v="${mode}"]').click(); ${mode === 'win' ? '' : `${R}.getElementById('cmp').click();`} window.pidBox.redraw()`,
          `[...${R}.querySelectorAll('#met, #see, #info, [data-sum]')].map((e) => e.textContent)`,
        );
    await both('int + eq', `${R}.querySelector('#type [data-v="int"]')?.click(); ${R}.querySelector('#ch [data-v="eq"]')?.click()`);
    await both('par', `${R}.querySelector('#form [data-v="par"]')?.click(); ${R}.querySelector('#unit [data-v="min"]')?.click()`);
    await both(
      'bad field',
      `{ const e = ${R}.querySelector('[data-f="A.umin"]'); e.value = '200'; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }`,
    );
    await both('live', `${R}.getElementById('go')?.click()`);
    await en.waitForTimeout(700);
    await both('live, a second later', '0');
    await both(
      'handbook',
      "window.pidApp.show('ref'); document.querySelectorAll('#ref details').forEach((d) => { d.open = true; })",
      text('#siemens td, #siemens pre'),
    );
    /* Diagnostics: every device with its tables, every route with each first answer */
    const list = (mode) =>
      en.evaluate((m) => {
        window.pidApp.show('diag');
        document.querySelector(`#diag [data-mode=${m}]`).click();
        return [...document.querySelectorAll('#dgItems [data-id]')].map((e) => e.dataset.id);
      }, mode);
    for (const mode of ['led', 'route'])
      for (const id of await list(mode)) {
        await both(
          `${mode} ${id}`,
          `window.pidApp.show('diag'); document.querySelector('#diag [data-mode=${mode}]').click(); document.querySelector('#dgItems [data-id="${id}"]').click(); document.querySelectorAll('#dgWork details').forEach((d) => { d.open = true; })`,
          "[document.getElementById('dgWork').innerText]",
        );
        const answers = await en.evaluate(() =>
          [...document.querySelectorAll('#dgFlow [data-v]')].map((e) => [e.parentNode.dataset.ask, e.dataset.v]),
        );
        for (const [q, v] of answers)
          await both(
            `${id} ${q} ${v}`,
            `document.querySelector('#dgWork [data-reset]').click(); document.querySelector('#dgFlow [data-ask="${q}"] [data-v="${v}"]')?.click()`,
            "[document.getElementById('dgWork').innerText]",
          );
      }
    /* Trainer: the same numbers in the same order in every text; on the page one cause of each situation with all the checks,
       a wrong answer and the right one */
    const files = fs.readdirSync(path.join(__dirname, '../src')).filter((f) => /^train_.*js$/.test(f)),
      { TOPICS, CASES } = new Function(
        files
          .sort((a, b) => (b === 'train_data.js') - (a === 'train_data.js'))
          .map((f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8'))
          .join('\n') + 'return { TOPICS, CASES }',
      )(),
      pairs = new Map(
        fs
          .readFileSync(path.join(__dirname, '../src/en.txt'), 'utf8')
          .split('\n\n')
          .map((b) => b.trim().split('\n')),
      ),
      digits = (s) => String(s.match(/\d+/g)),
      odd = [],
      walk = (v) => {
        if (typeof v === 'object' && v) return Object.values(v).forEach(walk);
        if (typeof v === 'string' && /[а-яё]/i.test(v) && digits(v) !== digits(pairs.get(v) || '')) odd.push(v);
      };
    walk({ TOPICS, CASES });
    ok('тренажёр: числа в переводе те же и в том же порядке', !odd.length, odd.join(' | '));
    const train = "[document.getElementById('train').innerText]",
      press = (f) => `for (let i = 0; i < 2; i++) document.querySelector('#trWork [data-fault="${f}"]').click()`;
    for (const [id, c] of Object.entries(CASES)) {
      const all = Object.keys(c.faults),
        run = { f: all[1], did: Object.keys(c.checks), wrong: [] };
      await Promise.all(
        [ru, en].map(async (p) => {
          await p.evaluate((v) => localStorage.setItem('pid-train', v), JSON.stringify({ id, run }));
          await p.reload();
          await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
        }),
      );
      await both(`train ${id}`, "window.pidApp.show('train'); document.querySelector('#trWork details').open = true", train);
      await both(`train ${id} wrong`, press(all[0]), train);
      await both(`train ${id} right`, press(all[1]), train);
    }
    /* Test: the choice, a question, the statistics with every kind of an answer */
    const asked = Object.entries(CASES).map(([id, c], i) => {
      const [f, other] = Object.keys(c.faults);
      return { id, run: { f, did: i % 3 ? [] : Object.keys(c.checks), wrong: [], over: i % 4 > 0, ...(i % 4 === 1 && { missed: other }) } };
    });
    const { QUIZ } = new Function(fs.readFileSync(path.join(__dirname, '../src/quiz_data.js'), 'utf8') + 'return { QUIZ }')(),
      general = Object.entries(QUIZ).flatMap(([topic, l]) => l.map((_, k) => ({ topic, k, order: [2, 0, 3, 1], pick: k % 4, over: true })));
    for (const [name, v] of Object.entries({
      set: {},
      ask: { list: asked, i: 0 },
      end: { list: [...asked, ...general], i: asked.length + general.length },
      questions: { list: general.map((q) => ({ ...q, over: false })), i: 0 },
    })) {
      await Promise.all(
        [ru, en].map(async (p) => {
          await p.evaluate((v) => localStorage.setItem('pid-exam', v), JSON.stringify(v));
          await p.reload();
          await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
        }),
      );
      await both(
        `exam ${name}`,
        "window.pidApp.show('exam'); document.querySelectorAll('#exWork details').forEach((e) => (e.open = true))",
        "[document.getElementById('exam').innerText]",
      );
      if (name === 'questions')
        for (const i of general.keys())
          await both(
            `question ${i}`,
            "document.querySelector('#exWork [data-answer]')?.click()",
            "[document.getElementById('exWork').innerText]",
          );
    }
    await both('menu', "document.getElementById('menuBtn').click(); document.getElementById('reset').click()");
    ok(`на английской странице нет русского текста (${states} состояний)`, !left.size, [...left].slice(0, 12).join(' | '));
    ok('дробные числа с точкой', !comma.size, [...comma].slice(0, 8).join(' | '));
    ok('числа те же, что на русской странице', !differ.length, differ.slice(0, 9).join(' | '));
    const kept = await ru.evaluate(() => {
      const docs = document.getElementById('src').textContent + document.getElementById('ntDpList').textContent; /* editions, bits */
      return window.said().filter((s) => /\d\.\d/.test(s) && !docs.includes(s)).length;
    });
    ok('на русской странице запятая осталась', kept < 40, kept + ' строк с точкой: версии и адреса блоков');
    await Promise.all([ru.ctx.close(), en.ctx.close()]);

    /* ---------- search ---------- */
    const p = await open(at + 'en.html#ref');
    for (const [q, least] of [
      ['deadband', 1],
      ['dead time', 5],
      ['valves', 3],
      ['autotuning', 2],
      ['мёртвая зона', 1],
      ['уставка', 5],
      ['zzz', 0],
    ]) {
      await p.fill('#q', q);
      await p.waitForTimeout(300);
      const n = await p.evaluate(
        () => [...document.querySelectorAll('#ref .acc-list > details')].filter((d) => d.checkVisibility()).length,
      );
      ok(
        `поиск «${q}»`,
        least ? n >= least && n < 22 : n === 0 || /Nothing/.test(await p.textContent('#qInfo')),
        n + ' · ' + (await p.textContent('#qInfo')),
      );
    }
    await p.ctx.close();
  };

  /* ---------- the switch ---------- */
  const change = async () => {
    let p = await open(at + '#tune', { view: { width: 360, height: 740 } });
    await p.fill('#u1', '52,5');
    await p.click('#toBox');
    await p.waitForFunction(() => document.documentElement.dataset.view === 'box');
    const seeRu = await p.evaluate(`${R}.getElementById('see').textContent + ${R}.getElementById('pick').selectedOptions[0].text`);
    await p.click('#menuBtn');
    ok('в меню отмечен русский', (await p.getAttribute('[data-lang-set=ru]', 'aria-pressed')) === 'true');
    await p.click('[data-lang-set=en]');
    await p.waitForURL('**/en.html#box');
    await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
    ok(
      'переключился на английский, вкладка та же',
      (await p.evaluate(() => document.documentElement.lang + document.documentElement.dataset.view)) === 'enbox',
    );
    ok('введённое число сохранилось', (await p.inputValue('#u1')) === '52.5', await p.inputValue('#u1'));
    ok(
      'объект из расчёта назван по-английски',
      (await p.evaluate(`${R}.getElementById('pick').selectedOptions[0].text`)) === 'From the calculation' && /расчёт/i.test(seeRu),
    );
    await p.goto(at);
    await p.waitForURL('**/en.html*');
    await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
    ok('следующий запуск сразу английский', (await p.title()) === 'Commissioning Tool', p.url());
    await p.click('#menuBtn');
    await p.click('[data-lang-set=ru]');
    await p.waitForFunction(() => document.documentElement.lang === 'ru' && window.pidBox && document.documentElement.dataset.view);
    ok('обратно на русский, число на месте', (await p.inputValue('#u1')) === '52,5' && !p.url().includes('en.html'), p.url());
    await p.reload();
    await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
    ok('после перезагрузки остался русский', (await p.evaluate(() => document.documentElement.lang)) === 'ru');
    await p.ctx.close();

    /* an object saved by 1.6 has its words in Russian */
    p = await open(at + '#tune');
    await p.click('#toBox');
    const saved = await p.evaluate(() => {
      const o = JSON.parse(localStorage.getItem('pid-sandbox-own'));
      delete o.say;
      return JSON.stringify({ ...o, see: 'A: ваш расчёт', note: 'Объект типовой' });
    });
    await p.ctx.close();
    for (const [f, want] of [
      ['', true],
      ['en.html', false],
    ]) {
      p = await open(at + f + '#box', { store: { 'pid-sandbox-own': saved } });
      await p.evaluate(`window.pidBox.open('own'); ${R}.getElementById('cmp').click()`);
      const s = await p.evaluate(`${R}.getElementById('see').textContent`);
      ok('старый сохранённый объект, ' + (f || 'index.html'), s.includes('типовой') === want && (want || !/[а-я]/i.test(s)), s);
      await p.ctx.close();
    }
  };

  /* ---------- layout and accessibility ---------- */
  const layout = async () => {
    for (const width of [320, 360, 768]) {
      const p = await open(at + 'en.html', { view: { width, height: 740 } });
      const wide = [];
      for (const v of [
        'home',
        'tune',
        'box',
        'ref',
        'signal',
        'types',
        'wiring',
        'tools',
        'proto',
        'codes',
        'nets',
        'dict',
        'cmd',
        'book',
        'kip',
        'cores',
        'prox',
        'ex',
        'ip',
        'diag',
        'train',
        'meas',
        'src',
      ]) {
        await p.evaluate((v) => {
          window.pidApp.show(v);
          document.querySelectorAll('#ref details').forEach((d) => {
            d.open = true;
          });
          document
            .getElementById('box')
            .shadowRoot.querySelectorAll('details')
            .forEach((d) => {
              d.open = true;
            });
        }, v);
        await p.waitForTimeout(150);
        const w = await p.evaluate(() => document.documentElement.scrollWidth);
        if (w > width) wide.push(v + ' ' + w);
      }
      await p.evaluate(() => {
        document.getElementById('menuBtn').click();
      });
      const m = await p.evaluate(() => [document.getElementById('menu').scrollWidth, document.getElementById('menu').clientWidth]);
      if (m[0] > m[1]) wide.push('menu ' + m);
      ok(`ничего не выходит за край, ${width} px`, !wide.length, wide.join());
      if (width === 360) {
        await p.evaluate(axe);
        for (const v of [
          'menu',
          'home',
          'tune',
          'box',
          'ref',
          'signal',
          'types',
          'wiring',
          'tools',
          'proto',
          'codes',
          'nets',
          'dict',
          'cmd',
          'book',
          'kip',
          'cores',
          'prox',
          'ex',
          'ip',
          'diag',
          'train',
          'meas',
          'src',
        ]) {
          if (v === 'home') await p.evaluate(() => document.getElementById('menu').close());
          if (v !== 'menu') await p.evaluate((v) => window.pidApp.show(v), v);
          await p.waitForTimeout(100);
          const r = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
          ok('axe ' + v, !r.violations.length, r.violations.map((x) => x.id + ' ' + x.nodes[0].html.slice(0, 80)).join(' | '));
        }
      }
      await p.ctx.close();
    }
  };

  /* ---------- the file for Claude: the English page is inside it ---------- */
  const claude = async () => {
    let p = await open(at + 'claude/index.html#tune');
    await p.evaluate(() => {
      window.kept = 1;
    });
    ok('страница для Claude: по-русски', (await p.title()) === 'Наладчик');
    await p.fill('#u1', '52,5');
    await p.click('#menuBtn');
    await p.click('[data-lang-set=en]');
    await p.waitForFunction(() => document.documentElement.lang === 'en' && window.pidBox && document.documentElement.dataset.view);
    const c = await p.evaluate(() => ({
      title: document.title,
      u1: document.getElementById('u1').value,
      ru: window.said().filter((s) => /[А-Яа-яЁё«»]/.test(s) && !['Language / Язык', 'Русский'].includes(s)),
      plain: document.querySelectorAll('plaintext, #wait').length,
      res: document.getElementById('bignums').textContent,
      font: getComputedStyle(document.body).fontFamily,
    }));
    ok(
      'страница для Claude: по-английски, число на месте',
      c.title === 'Commissioning Tool' && c.u1 === '52.5' && !c.ru.length && !c.plain && /gain/.test(c.res),
      JSON.stringify(c).slice(0, 200),
    );
    await p.click('[data-tab=box]');
    await p.waitForTimeout(200);
    ok('песочница в ней работает', await p.evaluate(`${R}.getElementById('met').textContent.includes('Overshoot')`));
    await p.screenshot({ path: '/tmp/out/en_claude.png' });
    await p.click('#menuBtn');
    await p.click('[data-lang-set=ru]');
    await p.waitForFunction(() => document.documentElement.lang === 'ru' && window.pidBox && document.documentElement.dataset.view);
    ok('и обратно по-русски', (await p.inputValue('#u1')) === '52,5');
    await p.ctx.close();
    /* the host talks to the page through the window: its listener must survive the change of the page */
    {
      const ctx = await b.newContext();
      await ctx.addInitScript(() => {
        window.claude = { complete: async () => '{}' };
        addEventListener('message', () => {
          window.heard = 1;
        });
      });
      p = await open(at + 'claude/index.html', { lang: 'en', ctx });
      await p.evaluate(() => postMessage('x', '*'));
      await p.waitForTimeout(100);
      ok(
        'связь страницы с Claude сохраняется',
        await p.evaluate(() => window.heard === 1 && !!window.claude.complete && document.documentElement.lang === 'en'),
      );
      await ctx.close();
    }
  };

  /* ---------- offline ---------- */
  const offline = async () => {
    const p = await open(at);
    await p.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    down = true;
    await p.click('#menuBtn');
    await p.click('[data-lang-set=en]');
    await p.waitForURL('**/en.html*');
    await p.waitForFunction(() => window.pidBox && document.documentElement.dataset.view);
    await p.goto(at);
    await p.waitForFunction(() => document.documentElement.lang === 'en' && window.pidBox && document.documentElement.dataset.view);
    ok('без сети переключается и запускается по-английски', (await p.title()) === 'Commissioning Tool');
    await p.click('#menuBtn');
    await p.click('#update');
    await p.waitForFunction(() => document.getElementById('updateMsg').textContent.length > 12);
    ok(
      'проверка обновления отвечает по-английски',
      /no connection/.test(await p.textContent('#updateMsg')),
      await p.textContent('#updateMsg'),
    );
    down = false;
    await p.ctx.close();
  };

  const run = { text: [texts], switch: [change, claude, offline], layout: [layout] };
  for (const f of parts.flatMap((k) => run[k])) await f();
  ok('ошибок на страницах нет', !errs.length, [...new Set(errs)].join(' | '));
  await b.close();
  srv.close();
  console.log(bad ? 'FAILED: ' + bad : 'all passed');
  process.exit(bad ? 1 : 0);
})();
