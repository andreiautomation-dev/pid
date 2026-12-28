/* Every section under random typing and pressing, always the same row of it: no errors, no NaN, nothing wider than the screen.
   node test/random.js index.html */
const { chromium } = require('playwright'),
  path = require('path'),
  fs = require('fs');
const page = 'file://' + path.resolve(process.argv[2]);
const VIEWS = fs
  .readFileSync(path.join(__dirname, '../src/app.js'), 'utf8')
  .match(/VIEWS =\s*'([a-z ]+)'/)[1]
  .split(' ')
  .filter((v) => !['home', 'book', 'src', 'scan'].includes(v));
let bad = 0;
(async () => {
  const b = await chromium.launch(),
    queue = [...VIEWS];
  const work = async () => {
    for (let v; (v = queue.shift());) {
      const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage(),
        errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      p.on('dialog', (d) => d.dismiss());
      await p.goto(page + '#' + v);
      await p.waitForFunction(() => window.pidBox);
      const [n, found] = await p.evaluate(async (v) => {
        let seed = 12345;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
          pick = (l) => l[Math.floor(rnd() * l.length)],
          at = document.getElementById(v),
          root = at.shadowRoot || at;
        const ODD = [
          '',
          '0',
          '-1',
          '0,5',
          '1e-6',
          '1e9',
          '1e308',
          '-0',
          'abc',
          '1,2,3',
          '  7 ',
          '.5',
          '100',
          '99999',
          '∞',
          '1/3',
          '<b>',
          'FFFF',
        ];
        const seen = () => {
          let t = '';
          const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          while (w.nextNode())
            if (w.currentNode.data.trim() && w.currentNode.parentElement?.checkVisibility()) t += w.currentNode.data + ' ';
          return t;
        };
        const WRONG = /.{0,30}(\bNaN\b|\bInfinity\b|\bundefined\b|\[object ).{0,20}/,
          own = (seen().match(new RegExp(WRONG, 'g')) || []).length;
        const found = [];
        let n = 0;
        for (; n < 600 && found.length < 4; n++) {
          const all = [...root.querySelectorAll('input:not([type=file]), select, button, summary')].filter(
              (e) => e.checkVisibility() && !/copy|photo/i.test(e.id) && !e.matches('#toBox, #calc, [data-route], .one'),
            ),
            e = pick(all);
          if (!e) break;
          let typed = '';
          if (e.matches('button, summary, [type=checkbox], [type=radio]')) e.click();
          else {
            typed =
              e.tagName === 'SELECT'
                ? pick([...e.options]).value
                : rnd() < 0.5
                  ? pick(ODD)
                  : String(+(10 ** (rnd() * 4 - 2)).toPrecision(3));
            e.value = typed;
            for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true }));
          }
          if (document.documentElement.dataset.view !== v) window.pidApp.show(v);
          const what = `${e.id || e.className || e.textContent.slice(0, 20)}=${typed}`;
          if (n % 4 === 0) {
            const words = seen().match(new RegExp(WRONG, 'g')) || [];
            if (v !== 'cmd' /* the instructions themselves speak of NaN */ && words.length > own && !words[0].includes('<b>'))
              found.push(`${what}: ${words[0]}`);
            if (
              [...root.querySelectorAll('path, line, rect, circle')].some((q) =>
                [...q.attributes].some((a) => /NaN|undefined|Infinity/.test(a.value)),
              )
            ) {
              const q = [...root.querySelectorAll('path, line, rect, circle')].find((q) => /NaN|undefined|Infinity/.test(q.outerHTML));
              found.push(what + ': NaN in a drawing ' + (q.closest('[id]')?.id || '') + ' ' + q.outerHTML.slice(0, 120));
            }
            if (document.documentElement.scrollWidth > innerWidth) {
              const q = [...root.querySelectorAll('*')].filter(
                (e) => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 0.5,
              );
              found.push(`${what}: wide ${q.slice(-1).map((e) => `${e.id || e.className || e.tagName} «${e.textContent.slice(0, 40)}»`)}`);
            }
          }
          if (n % 25 === 0) await new Promise((r) => setTimeout(r));
        }
        return [n, found];
      }, v);
      const good = !found.length && !errs.length;
      if (!good) bad++;
      console.log((good ? 'OK   ' : 'FAIL ') + `${v}: ${n} действий`, [...found, ...new Set(errs)].slice(0, 5).join(' | '));
      await p.context().close();
    }
  };
  await Promise.all([1, 2, 3].map(work));
  await b.close();
  console.log(bad ? `ПЛОХО: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
