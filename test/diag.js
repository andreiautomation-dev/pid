/* Diagnostics: the data, every rule of every device, every answer of every route, search, memory, layout.
   node test/diag.js index.html axe.min.js */
const { chromium } = require('playwright'),
  path = require('path'),
  fs = require('fs');
const page = 'file://' + path.resolve(process.argv[2]),
  axe = process.argv[3] && fs.readFileSync(process.argv[3], 'utf8');
let bad = 0;
const ok = (name, good, got = '') => {
  if (!good) bad++;
  console.log((good ? 'OK   ' : 'FAIL ') + name, good ? '' : ` [${got}]`);
};
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const { ST, DEV, ERRORS, LV, TAG, SCN } = new Function(
  src('codes_data.js') + src('diag_data.js') + src('diag_routes.js') + 'return { ST, DEV, ERRORS, LV, TAG, SCN }',
)();

/* ---------- the data itself ---------- */
function data() {
  const errs = [];
  for (const [id, d] of Object.entries(DEV)) {
    const states = Object.fromEntries(d.leds.map((l) => [l.k, l.s]));
    for (const s of Object.values(states).flat()) if (!ST[s]) errs.push(`${id}: state ${s}`);
    for (const r of d.rules)
      for (const [k, v] of Object.entries(r.l))
        for (const s of [v].flat()) if (!states[k]?.includes(s)) errs.push(`${id}: ${r.m}: ${k}=${s}`);
    for (const r of d.routes) if (!SCN[r]) errs.push(`${id}: route ${r}`);
    for (const x of d.x) if (!src('diag.html').includes(`id="${x}"`)) errs.push(`${id}: table ${x}`);
  }
  for (const [id, r] of Object.entries(SCN)) {
    const ids = new Set(),
      used = new Set(),
      E = (m) => errs.push(`${id}: ${m}`);
    const own = (x) => (ids.has(x) || !x ? E('id ' + x) : ids.add(x));
    if (String(Object.keys(r.hyp)) !== String(Object.keys(r.hyp).filter((h) => r.base[h] >= 0 && r.base[h] <= 4))) E('base');
    for (const d of r.dev) if (!DEV[d]) E('device ' + d);
    const walk = (nodes) =>
      nodes.forEach((n) => {
        own(n.t + n.id);
        if (n.t === 'step') {
          if (!TAG[n.tag] || !n.h) E('step ' + n.id);
          for (const h of n.chk || []) r.hyp[h] ? used.add(h) : E(`${n.id}: ${h}`);
        } else {
          if (n.def != null && !n.o.some((o) => o.v === n.def)) E('default of ' + n.id);
          if (new Set(n.o.map((o) => o.v)).size < n.o.length) E('answers of ' + n.id);
          for (const o of n.o) {
            if (!o.l || (o.led && !ST[o.led[0]])) E(`${n.id}/${o.v}`);
            for (const kind of ['set', 'up', 'max'])
              for (const [h, x] of Object.entries(o[kind] || {})) {
                used.add(h);
                if (!r.hyp[h] || !LV[x] || (kind === 'up' && x < r.base[h]) || (kind === 'max' && x > r.base[h]))
                  E(`${n.id}/${o.v}: ${kind} ${h}=${x}`);
              }
            walk(o.flow || []);
          }
        }
      });
    walk(r.flow);
    for (const h of Object.keys(r.hyp)) if (!used.has(h)) E('never checked: ' + h);
  }
  /* tables of the manuals: every state of an OK LED has a meaning, the Y coupler has five of them */
  for (const k of ['LINK1 OK', 'LINK2 OK'])
    for (const v of ['on', 'fl', 'off']) if (!DEV.s7400h6.rules.some((r) => r.l[k] === v)) errs.push(`s7400h6: ${k}=${v} without a rule`);
  const y = JSON.stringify(SCN['ylink-lower']);
  for (const x of ['ON не горит', 'ON горит, DP1 и DP2 не горят', 'Горит DP1, не горит DP2', 'DP2 горит или мигает'])
    if (!y.includes(x)) errs.push('ylink-lower: no answer ' + x);
  ok(`данные: ${Object.keys(DEV).length} устройств, ${Object.keys(SCN).length} маршрутов, ссылки и уровни`, !errs.length, errs.join('; '));
  const all = ['diag.html', 'diag_data.js', 'diag_routes.js'].map(src).join('\n'),
    trace = all.match(/https?:|SIOS|\u0440\u0430\u0437\u0434\.|\b\d{1,2}\.\d{1,2}\.(?:20)?\d\d\b|A5E\d{5}|claude/gi);
  ok('в разделе нет ссылок, номеров документов и дат', !trace, trace?.join());
}

(async () => {
  data();
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    errs = [];
  const open = async (opt) => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, ...opt }),
      p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(page);
    return p;
  };
  const p = await open({ isMobile: true, hasTouch: true });
  await p.tap('.tile[data-tab=diag]');
  ok('сначала открыт список устройств', (await p.locator('#dgItems [data-id]:visible').count()) === Object.keys(DEV).length);

  /* ---------- LEDs: every rule is reached by its own states and is then the first exact one ---------- */
  const wrong = await p.evaluate((DEV) => {
    const bad = [],
      set = (k, v) => {
        const s = document.querySelector(`#diag [data-led="${k}"]`);
        s.value = v;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return s.value === v;
      };
    for (const [id, d] of Object.entries(DEV)) {
      document.querySelector(`#dgItems [data-id="${id}"]`).click();
      if (document.querySelectorAll('#dgAll [data-rule]').length !== d.rules.length) bad.push(id + ': all states');
      for (const r of d.rules) {
        const keys = Object.keys(r.l),
          alt = Math.max(...keys.map((k) => [r.l[k]].flat().length));
        for (let i = 0; i < alt; i++) {
          document.querySelector('#dgRes [data-reset]')?.click();
          if (!keys.every((k) => set(k, [r.l[k]].flat()[i] ?? [r.l[k]].flat()[0]))) bad.push(`${id}: no state for ${r.m}`);
          const exact = [...document.querySelectorAll('#dgRes .rcard h4')].map((e) => e.textContent);
          if (exact.length !== 1 || exact[0] !== r.m || !document.querySelector('#dgRes [data-rule]').matches('.rcard'))
            bad.push(`${id}: ${r.m} -> ${exact.join(' / ') || 'none'}`);
        }
      }
      document.querySelector('#dgRes [data-reset]').click();
      if (!document.getElementById('dgRes').hidden) bad.push(id + ': reset');
    }
    return bad;
  }, DEV);
  ok(`светодиоды: ${Object.values(DEV).flatMap((d) => d.rules).length} правил, каждое находится точно`, !wrong.length, wrong.join('; '));

  await p.evaluate(() => document.querySelector('#dgItems [data-id=g120pn]').click());
  await p.click('#dgWork details:has(#dgF) summary');
  const rows = () => p.locator('#dgCodes details').count();
  await p.waitForSelector('#dgCodes details');
  ok('коды G120: все', (await rows()) === ERRORS.g120.length, await rows());
  await p.fill('#dgF', 'f08501');
  ok('коды G120: поиск', (await rows()) === 1 && (await p.textContent('#dgCodes')).includes('F08501'));

  /* ---------- routes: every answer, also the nested ones ---------- */
  await p.click('#dgPick');
  await p.click('#diag [data-mode=route]');
  const walked = await p.evaluate(
    ([SCN, LV]) => {
      const bad = [],
        q = (s) => document.querySelector(s),
        all = (s) => [...document.querySelectorAll(s)],
        stop = Object.fromEntries(['Маршрут остановлен', 'Если не помогло'].map((t, i) => [t, !i]));
      let n = 0;
      for (const [id, r] of Object.entries(SCN)) {
        const answers = {};
        const walk = (nodes, on) =>
          nodes.forEach((x) => {
            for (const o of x.o || []) {
              answers[x.id + '=' + o.v] = [...on, [x.id, o.v]];
              walk(o.flow || [], [...on, [x.id, o.v]]);
            }
          });
        walk(r.flow, []);
        q(`#dgItems [data-id="${id}"]`).click();
        for (const [name, on] of [['start', []], ...Object.entries(answers)]) {
          q('#dgWork [data-reset]').click();
          for (const [a, v] of on) {
            const e = q(`#dgFlow [data-ask="${a}"] [data-v="${v}"]`);
            if (!e) bad.push(`${id} ${name}: no answer`);
            else e.click();
            if (q(`#dgFlow [data-ask="${a}"] [aria-pressed=true]`)?.dataset.v !== v) bad.push(`${id} ${name}: not pressed`);
          }
          n++;
          const E = (m) => bad.push(`${id} ${name}: ${m}`),
            nums = all('#dgFlow .step summary > i').map((e) => +e.textContent);
          if (nums.some((x, i) => x !== i + 1)) E('steps ' + nums);
          if (/undefined|NaN|\[object/.test(q('#dgWork').textContent)) E('text');
          if (all('#dgFlow .end').length !== 1 || !q('#dgFlow > :last-child').matches('.end')) E('end');
          if (all('#dgCauses [data-go]').some((e) => !document.getElementById('dgS' + e.dataset.go))) E('link to a step');
          const level = all('#dgCauses details').map((e) => +e.dataset.level);
          if (level.length !== Object.keys(r.hyp).length || level.some((x, i) => !LV[x] || x > level[i - 1])) E('levels ' + level);
          let opt = { flow: r.flow };
          for (const [a, v] of on) opt = opt.flow.find((x) => x.id === a).o.find((o) => o.v === v);
          if (stop[q('#dgFlow .end h4').textContent] !== !!opt.stop) E('stop');
        }
        q('#dgWork [data-reset]').click();
      }
      return { bad, n };
    },
    [SCN, LV],
  );
  ok(`маршруты: ${walked.n} вариантов ответов`, !walked.bad.length, walked.bad.slice(0, 5).join('; '));

  await p.evaluate(() => {
    document.querySelector('#dgItems [data-id=modbus]').click();
  });
  await p.tap('#dgFlow [data-v="80c8"]');
  const y = await p.evaluate(() => scrollY);
  await p.evaluate(() => {
    document.querySelector('#dgCauses details').open = true;
  });
  await p.tap('#dgCauses details[open] [data-go] >> nth=0');
  await p.waitForTimeout(500);
  const step = await p.evaluate(() => {
    const e = document.querySelector('#dgFlow .flash'),
      r = e.getBoundingClientRect();
    return {
      open: e.firstChild.open,
      seen: r.top >= document.querySelector('nav.toc').getBoundingClientRect().bottom - 1 && r.top < innerHeight,
    };
  });
  ok('«Шаг N» открывает шаг под шапкой', step.open && step.seen, JSON.stringify(step) + y);

  await p.tap('#dgPick');
  const found = async (q) => {
    await p.fill('#dgQ', q);
    return p.$$eval('#dgItems [data-id]', (a) => a.map((e) => e.dataset.id));
  };
  for (const [q, want] of [
    ['80C8', 'modbus'],
    ['REDF link-up', 'h-linkup'],
    ['4–20 mA', 'ai-420'],
    ['4-20', 'ai-420'],
    ['r0046', 'g120-run'],
    ['ob 86', 'pb-slave'],
    ['имя  устройства', 'pn-device'],
    ['терминатор', 'pb-line'],
    ['ACK_REI', 'f-passiv'],
    ['16#48', 'f-passiv'],
    ['LAN-Sync', 'time-sync'],
    ['ActionOverflow', 'os-hang'],
  ])
    ok(`поиск «${q}»`, (await found(q)).includes(want), await found(q));
  ok('поиск без ответа', !(await found('ёжик')).length && (await p.isVisible('#dgNone')));
  await p.fill('#dgQ', '');

  /* ---------- between the two ways, memory, reset ---------- */
  const again = async () => {
    await p.goto('about:blank');
    await p.goto(page);
    await p.tap('.tile[data-tab=diag]');
  };
  await p.tap('#dgItems [data-id=modbus]');
  await p.tap('#dgWork [data-dev=g120rs]');
  ok('из маршрута к светодиодам', (await p.textContent('#dgPick')).trim() === DEV.g120rs.name && (await p.isVisible('#diag [data-led]')));
  await p.selectOption('#diag [data-led] >> nth=0', { index: 1 });
  await p.tap('#dgWork [data-route=modbus]');
  ok('ответ сохранился', (await p.getAttribute('#dgFlow [data-v="80c8"]', 'aria-pressed')) === 'true');
  await again();
  ok('после перезапуска', (await p.getAttribute('#dgFlow [data-v="80c8"]', 'aria-pressed')) === 'true');
  await p.evaluate(() => localStorage.setItem('pid-diag', '{"mode":5,"dev":"no","route":"no","ans":3}'));
  await again();
  ok('испорченная запись не мешает', (await p.locator('#dgItems [data-id]:visible').count()) === Object.keys(DEV).length);

  /* ---------- layout and accessibility ---------- */
  for (const width of [320, 360, 412, 1280]) {
    const w = await open({ viewport: { width, height: 740 } });
    await w.evaluate(() => window.pidApp.show('diag'));
    const wide = await w.evaluate(
      ([dev, scn]) => {
        const out = [],
          q = (s) => document.querySelector(s),
          look = (id) => {
            for (const d of document.querySelectorAll('#dgWork details')) d.open = true;
            for (const e of document.querySelectorAll('#diag *'))
              if (e.getClientRects().length && e.getBoundingClientRect().right > innerWidth && !e.closest('.tw'))
                out.push(id + ' ' + e.className);
            for (const e of document.querySelectorAll('#diag .tw')) if (e.scrollWidth > e.clientWidth + 1) out.push(id + ' table');
            if (document.documentElement.scrollWidth > innerWidth) out.push(id);
            /* Buttons of one group: one height; one width, or the last one takes the whole row */
            for (const g of document.querySelectorAll('#diag :is(.links, .choices, .leds)')) {
              const r = [...g.children].map((e) => e.getBoundingClientRect()).filter((x) => x.width),
                near = (a, b) => Math.abs(a - b) < 1.5,
                name = `${id} uneven ${g.className} ${g.firstChild?.textContent.slice(0, 20)}`;
              if (!r.length) continue;
              const row = r.filter((x) => near(x.top, r[0].top)).length;
              if (!r.every((x, i) => near(x.width, r[0].width) || (i === r.length - 1 && near(x.width, g.clientWidth)))) out.push(name);
              if (!r.every((x, i) => near(x.left, r[i % row].left))) out.push(name + ' columns');
              if (!g.matches('.leds') && !r.every((x) => near(x.height, r[0].height))) out.push(name + ' heights');
            }
            for (const s of document.querySelectorAll('#diag .state')) {
              const [a, c] = [s.querySelector('.led'), s.querySelector('select')].map((e) => e.getBoundingClientRect());
              if (Math.abs(a.top + a.height / 2 - c.top - c.height / 2) > 1.5) out.push(id + ' the light is off its field');
            }
          };
        look('list');
        for (const id of dev) {
          q(`#dgItems [data-id="${id}"]`).click();
          look(id);
        }
        q('#diag [data-mode=route]').click();
        q('#diag').classList.add('picking');
        look('routes');
        for (const id of scn) {
          q(`#dgItems [data-id="${id}"]`).click();
          for (let i = 0; i < 4; i++)
            for (const a of document.querySelectorAll('#dgFlow [data-ask]:not(:has([aria-pressed=true]))')) a.lastChild.click();
          look(id);
        }
        return out;
      },
      [Object.keys(DEV), Object.keys(SCN)],
    );
    ok(`ничего не выходит за край, кнопки ровные, ${width} px`, !wide.length, [...new Set(wide)].slice(0, 6).join('; '));
    if (axe && width === 360) {
      await w.evaluate(axe);
      for (const theme of ['dark', 'light'])
        for (const [mode, id] of [
          ['led', 's7400h'],
          ['led', 'g120pn'],
          ['route', 'pb-line'],
        ]) {
          const r = await w.evaluate(
            async ([theme, mode, id]) => {
              document.documentElement.dataset.theme = theme;
              document.querySelector(`#diag [data-mode=${mode}]`).click();
              document.querySelector(`#dgItems [data-id="${id}"]`).click();
              for (const d of document.querySelectorAll('#dgWork details')) d.open = true;
              const s = document.querySelector('#diag [data-led]');
              if (s) {
                s.selectedIndex = 1;
                s.dispatchEvent(new Event('change', { bubbles: true }));
              }
              await new Promise((r) => setTimeout(r, 400));
              return (await window.axe.run('#diag', { resultTypes: ['violations'] })).violations;
            },
            [theme, mode, id],
          );
          ok(`axe ${id} ${theme}`, !r.length, r.map((x) => x.id + ' ' + x.nodes[0].html.slice(0, 90)).join(' | '));
        }
    }
    await w.context().close();
  }
  ok('ошибок на странице нет', !errs.length, errs.join());
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
