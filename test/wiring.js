/* The drawings of the plugs against the tables of the documents (see the sources in the app), read from the picture itself.
   node test/wiring.js index.html axe.min.js */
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
/* Panduit PN649A gives the order from contact 8 to contact 1, copied as printed */
const PANDUIT = {
  A: 'BRN BRN/WHT ORG BLU/WHT BLU ORG/WHT GRN GRN/WHT',
  B: 'BRN BRN/WHT GRN BLU/WHT BLU GRN/WHT ORG ORG/WHT',
};
const RU = {
  BRN: 'коричневый',
  ORG: 'оранжевый',
  BLU: 'синий',
  GRN: 'зелёный',
  'BRN/WHT': 'бело-коричневый',
  'ORG/WHT': 'бело-оранжевый',
  'BLU/WHT': 'бело-синий',
  'GRN/WHT': 'бело-зелёный',
};
/* Siemens C79000-G8976-C271-03, 5.3.1, pins of the IE FC RJ45 Plug */
const PROFINET = { 1: 'жёлтый', 2: 'оранжевый', 3: 'белый', 6: 'синий' };
/* What a colour must look like: red, green, blue of the wire and of its stripes */
const LOOK = {
  белый: (r, g, b) => Math.min(r, g, b) > 240,
  жёлтый: (r, g, b) => r > 220 && g > 190 && b < 80,
  оранжевый: (r, g, b) => r > 220 && g > 110 && g < 160 && b < 60,
  зелёный: (r, g, b) => g > 1.7 * r && g > 1.5 * b,
  синий: (r, g, b) => b > 200 && b > 1.7 * g && b > 3 * r,
  коричневый: (r, g, b) => r > 1.4 * g && g > 1.4 * b && r < 160,
  красный: (r, g, b) => r > 200 && g < 80 && b < 80,
  чёрный: (r, g, b) => Math.max(r, g, b) < 60,
  серый: (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) < 25 && r > 120 && r < 190,
  розовый: (r, g, b) => r > 220 && g > 120 && g < 180 && b > 150,
  фиолетовый: (r, g, b) => b > r && r > 1.5 * g,
};
const looks = (name, colours) => {
  const [a, b] = name.includes('-') ? ['белый', name.replace('бело-', '')] : [name];
  return LOOK[a](...colours[0]) && (b ? colours.length === 2 && LOOK[b](...colours[1]) : colours.length === 1);
};
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] }),
    ctx = await b.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }),
    p = await ctx.newPage(),
    errs = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(page);
  await p.tap('.tile[data-tab=wiring]');
  const pick = (s) => p.tap(`#wiring [data-${s}]`);
  /* Every contact from left to right with the wire that is under it on the screen */
  const read = () =>
    p.evaluate(() => {
      const rgb = (c) => c.match(/\d+/g).slice(0, 3).map(Number),
        mid = (e) => e.getBoundingClientRect().x + e.getBoundingClientRect().width / 2,
        svg = document.getElementById('wrPlug'),
        start = (e) => {
          const q = e.getPointAtLength(0),
            m = e.getScreenCTM();
          return m.a * q.x + m.e;
        };
      const wires = [...svg.querySelectorAll('[data-wire]')].map((g) => ({
        x: start(g.querySelector('path')),
        colours: [...g.querySelectorAll('path:not(.w-edge)')].map((e) => rgb(getComputedStyle(e).stroke)),
      }));
      const pins = [...svg.querySelectorAll('[data-pin]')]
        .map((g) => {
          const x = mid(g.querySelector('.pin')),
            w = wires.filter((v) => Math.abs(v.x - x) < 2);
          return { pin: g.dataset.pin, text: g.textContent, x, free: !!g.querySelector('.free'), n: w.length, colours: w[0]?.colours };
        })
        .sort((a, b) => a.x - b.x);
      const list = [...document.querySelectorAll('#wrList li')].map((e) => ({
        mark: e.children[0].textContent,
        name: e.children[2].textContent,
      }));
      return {
        pins,
        list,
        wires: wires.length,
        side: document.getElementById('wrSide').textContent,
        facts: document.getElementById('wrFacts').textContent,
      };
    });

  /* The manual shows the plug from the front with the latch on top and contact 1 on the left (2.3, view B).
     The app shows it from the side of the contacts with the cable below. right = up × to the viewer */
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    minus = (a) => a.map((x) => -x),
    latch = [0, 1, 0],
    front = [0, 0, 1];
  const manual = cross(latch, front),
    app = cross(front, minus(latch));
  ok('контакт 1 слева и в виде из руководства, и в нашем', String(manual) === String(app), manual + ' / ' + app);

  for (const std of ['A', 'B']) {
    await pick('kind=rj45');
    await pick(`std=${std}`);
    const r = await read(),
      want = PANDUIT[std]
        .split(' ')
        .reverse()
        .map((x) => RU[x]);
    ok(`T568${std}: контакты 1–8 слева направо`, r.pins.map((x) => x.text).join('') === '12345678', r.pins.map((x) => x.text).join(''));
    const wrong = want.filter((name, i) => r.pins[i].n !== 1 || !looks(name, r.pins[i].colours));
    ok(`T568${std}: цвета жил на рисунке`, !wrong.length && r.wires === 8, wrong.join());
    ok(
      `T568${std}: список`,
      r.list.map((x) => x.mark + x.name).join() === want.map((x, i) => i + 1 + x).join(),
      r.list.map((x) => x.name).join(),
    );
    ok(`T568${std}: сказано, с какой стороны смотрим`, r.side === 'Контакты к себе, защёлка сзади', r.side);
  }
  /* The patch cord: a wire must have the colour of the scheme at both ends */
  for (const [cross, ends] of [
    [0, 'BB'],
    [1, 'BA'],
  ]) {
    await pick('std=cord');
    await pick(`cord="${cross}"`);
    const c = await p.evaluate(() => {
      const svg = document.getElementById('wrPlug'),
        at = (e, k) => {
          const q = e.getPointAtLength(k * e.getTotalLength()),
            m = e.getScreenCTM();
          return [m.a * q.x + m.e, m.d * q.y + m.f];
        };
      const pins = [...svg.querySelectorAll('[data-side]')].map((g) =>
        [...g.querySelectorAll('[data-pin]')].map((e) => {
          const b = e.querySelector('.pin').getBoundingClientRect();
          return { n: e.textContent, x: b.x, right: b.right, y: b.y + b.height / 2 };
        }),
      );
      const near = (list, [x, y]) => list.find((v) => Math.abs(v.y - y) < 2 && x > v.x - 2 && x < v.right + 2)?.n;
      return {
        names: [...svg.querySelectorAll('[data-side] > text')].map((e) => e.textContent).join(),
        wires: [...svg.querySelectorAll('[data-wire]')].map((g) => {
          const e = g.querySelector('path');
          return {
            from: near(pins[0], at(e, 0)),
            to: near(pins[1], at(e, 1)),
            colours: [...g.querySelectorAll('path:not(.w-edge)')].map((e) =>
              getComputedStyle(e).stroke.match(/\d+/g).slice(0, 3).map(Number),
            ),
          };
        }),
      };
    });
    const names = [...ends].map((s) =>
      PANDUIT[s]
        .split(' ')
        .reverse()
        .map((x) => RU[x]),
    );
    ok(
      `патч-корд ${ends}: каждая жила на своих контактах`,
      c.names === [...ends].map((s) => 'T568' + s).join() &&
        c.wires.length === 8 &&
        c.wires.every((w) => looks(names[0][w.from - 1], w.colours) && looks(names[1][w.to - 1], w.colours)),
      JSON.stringify(c),
    );
    const map = c.wires.map((w) => w.from + w.to).join(' ');
    ok(`патч-корд ${ends}: контакты`, map === (cross ? '13 26 31 44 55 62 77 88' : '11 22 33 44 55 66 77 88'), map);
  }
  await pick('kind=pn');
  let r = await read();
  ok(
    'PROFINET: жилы на контактах 1, 2, 3, 6, остальные свободны',
    r.pins.every((x) => (PROFINET[x.pin] ? x.n === 1 && !x.free && looks(PROFINET[x.pin], x.colours) : x.n === 0 && x.free)) &&
      r.wires === 4,
    JSON.stringify(r.pins),
  );
  ok(
    'PROFINET: список',
    r.list.map((x) => x.mark + x.name).join() ===
      Object.entries(PROFINET)
        .map((x) => x.join('') + ', ' + { 1: 'TX+', 2: 'TX−', 3: 'RX+', 6: 'RX−' }[x[0]])
        .join(),
    r.list.map((x) => x.name).join(),
  );
  const rows = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#wiring tbody tr')]
        .filter((e) => e.getClientRects().length)
        .map((e) => [...e.children].map((c) => c.textContent).join(' | '))
        .join('\n'),
    );
  /* C79000-G8976-C271-03, 2.5: length with IE FC RJ45 Plug */
  ok(
    'PROFINET: кабели',
    (await rows()) === 'A | неподвижно | 100 м\nB | гибкий | 85 м\nC | для цепи | 85 м\nC | для робота | 55 м',
    await rows(),
  );

  /* PROFIBUS, C79000-G8976-C124-03: figures 6-4 and 6-13, table 6-3 */
  for (const end of [1, 0]) {
    await pick('kind=dp');
    await pick(`end="${end}"`);
    r = await read();
    const used = end ? 2 : 4;
    ok(`PROFIBUS, ${end ? 'крайняя' : 'средняя'}: клеммы A1 B1 A2 B2`, r.pins.map((x) => x.text).join(' ') === 'A1 B1 A2 B2');
    ok(
      'зелёная жила на A, красная на B',
      r.pins.every((x, i) => (i < used ? x.n === 1 && looks(x.text[0] === 'A' ? 'зелёный' : 'красный', x.colours) : x.n === 0 && x.free)) &&
        r.wires === used,
      JSON.stringify(r.pins),
    );
    const s = await p.evaluate(() => {
      const x = (s) => document.querySelector('#wrPlug ' + s)?.getBoundingClientRect().x,
        hot = document.querySelector('#wrPlug .hot').getBoundingClientRect(),
        on = document.querySelector('#wrPlug .on').getBoundingClientRect();
      return {
        in: x('[data-cable=in]'),
        out: x('[data-cable=out]'),
        sw: document.querySelector('#wrPlug .hot').textContent,
        inside: hot.x > on.x && hot.right < on.right,
      };
    });
    ok(
      'вход слева, терминатор ' + (end ? 'ON' : 'OFF'),
      s.sw === (end ? 'ON' : 'OFF') && s.inside && (end ? s.out === undefined : s.in < s.out),
      JSON.stringify(s),
    );
    ok('то же словами', r.facts.includes(`Терминатор${s.sw}`) && r.facts.includes(end ? 'Выходнет' : 'Выходсправа, A2 и B2'), r.facts);
    ok(
      'контакты D-sub: A 8, B 3',
      r.list.map((x) => x.mark + x.name).join('; ') === 'Aзелёный, контакт D-sub 8; Bкрасный, контакт D-sub 3',
      r.list.map((x) => x.name).join(),
    );
  }
  /* C79000-G8976-C124-03: table 6-6, tables 3-1, 3-3 and 3-6 */
  ok(
    'PROFIBUS: контакты и длина сегмента',
    (await rows()) ===
      `3 | RxD/TxD-P | B, красный
5 | DGND | общий
6 | VP | +5 В
8 | RxD/TxD-N | A, зелёный
93,75 кбит/с | 1000 м | 900 м
187,5 кбит/с | 1000 м | 700 м
500 кбит/с | 400 м | 400 м
1,5 Мбит/с | 200 м | 200 м
12 Мбит/с | 100 м | 100 м`,
    await rows(),
  );
  const pins = await p.evaluate(() =>
    [...document.querySelectorAll('.dsub [data-pin]')].map((g) => {
      const c = g.querySelector('circle');
      return [g.textContent, +c.getAttribute('cx'), +c.getAttribute('cy'), c.getAttribute('fill') || ''];
    }),
  );
  ok(
    'D-sub: пять штырей сверху, четыре снизу, счёт слева направо',
    pins.map((x) => x[0]).join('') === '123456789' &&
      pins.every((x, i) => x[2] === pins[i < 5 ? 0 : 5][2] && (i % 5 === 0 || x[1] > pins[i - 1][1])) &&
      pins[0][2] < pins[5][2],
    JSON.stringify(pins),
  );
  ok(
    'D-sub: 3 красный, 8 зелёный, ещё 5 и 6',
    pins
      .filter((x) => x[3])
      .map((x) => x[0])
      .join('') === '3568' &&
      pins[2][3] === '#d93a32' &&
      pins[7][3] === '#2a9d50',
  );

  /* The diagrams: every wire with its colour and with the terminals under its ends */
  const net = () =>
    p.evaluate(() => {
      const svg = document.getElementById('wrPlug'),
        box = (e) => {
          const r = e.getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        },
        k = svg.getScreenCTM().a;
      const ends = [...svg.querySelectorAll('[data-t]')].map((g) => [
        g.dataset.t[0] + ':' + g.textContent,
        ...box(g.querySelector('circle')),
        3,
      ]);
      for (const t of svg.querySelectorAll(':scope > text'))
        if ('+−'.includes(t.textContent)) ends.push(['24 В' + t.textContent, ...box(t), 12]);
      for (const c of svg.querySelectorAll('.node')) ends.push(['узел', ...box(c), 3]);
      const at = (e, l) => {
        const q = e.getPointAtLength(l),
          m = e.getScreenCTM(),
          x = m.a * q.x + m.e,
          y = m.d * q.y + m.f;
        return ends.find((v) => Math.abs(v[1] - x) < v[3] * k && Math.abs(v[2] - y) < 5 * k)?.[0] || '?';
      };
      return [...svg.querySelectorAll('[data-wire]')].map((g) => {
        const e = g.querySelector('path:not(.w-edge)');
        return { a: at(e, 0), b: at(e, e.getTotalLength()), c: getComputedStyle(e).stroke.match(/\d+/g).slice(0, 3).map(Number) };
      });
    });
  const scheme = async (name, picks, want) => {
    for (const s of picks) await pick(s);
    const got = await net(),
      list = want.split('; ').map((x) => x.split(' | '));
    ok(
      name,
      got.length === list.length && list.every(([a, b, c]) => got.some((w) => w.a === a && w.b === b && LOOK[c](...w.c))),
      JSON.stringify(got),
    );
  };
  /* A5E03461439-AC, figures 4-4 to 4-6: + of a 2-wire transducer to UV or L+, − to I+; the signal of a 4-wire one to I+ and I− */
  await scheme('4–20 мА, 2 провода, питает модуль', ['kind=ma', 'ma="2"', 'feed=ai'], 'l:+ | r:UV | коричневый; l:− | r:I+ | синий');
  ok('клеммы', (await rows()) === 'S7-1500 | 1 | 2\nET 200SP | 9 | 13\nET 200M | 2 | 3', await rows());
  ok('тип 2-wire, положение D', (await read()).facts.includes('2-wire transmitter') && (await read()).facts.includes('положении D'));
  const INPUT = 'S7-1500 | 2 | 4\nET 200SP | 1 | 5\nET 200M | 2 | 3\nS7-1200 | 4 | 5';
  for (const [name, picks, want] of [
    ['2 провода, блок 24 В', ['feed=psu'], 'l:− | r:I+ | синий; l:+ | 24 В+ | коричневый; r:I− | 24 В− | чёрный'],
    ['3 провода', ['ma="3"'], 'l:Сигнал | r:I+ | чёрный; l:− | r:I− | синий; l:+ | 24 В+ | коричневый; 24 В− | узел | синий'],
    ['4 провода', ['ma="4"'], 'l:Сигнал + | r:I+ | чёрный; l:Сигнал − | r:I− | серый; l:L+ | 24 В+ | коричневый; l:M | 24 В− | синий'],
  ]) {
    await scheme('4–20 мА, ' + name, picks, want);
    const f = (await read()).facts;
    ok(
      'клеммы, тип 4-wire, положение C',
      (await rows()) === INPUT && f.includes('4-wire transmitter') && f.includes('положении C'),
      await rows(),
    );
  }
  /* A5E03484864-AF, figure 4-5: a single wire of CH2 to IC+, jumper to M+; S7-1200 V4.2, table A-175: M+ with I+.
     A5E00105505-AK, figure 6-15: SM 331 the other way round, IC− with M−. Colours from A5E47810090-AD, 5.3 */
  const LOW = 'r:IC− | узел | чёрный',
    HIGH = 'r:IC+ | узел | чёрный';
  for (const [n, mod, want] of [
    [2, '', `l: | r:M+ | красный; l: | r:M− | белый; ${HIGH}; ${LOW}`],
    [3, 'mod=s7', `l: | r:M+ | белый; l: | r:M− | красный; l: | r:IC− | красный; ${HIGH}`],
    [3, 'mod=et', `l: | r:IC+ | красный; l: | r:M+ | красный; l: | r:M− | белый; ${LOW}`],
    [4, '', 'l: | r:IC+ | красный; l: | r:M+ | красный; l: | r:M− | белый; l: | r:IC− | белый'],
  ]) {
    const picks = ['kind=temp', 'sensor=rtd', `rtd="${n}"`].concat(mod || []);
    await scheme(`Pt100, ${n} провода ${mod}`, picks, want.replaceAll('l:', '?'));
    if (mod) ok('перемычка в тексте', (await read()).facts.includes(mod === 'mod=s7' ? 'IC+ с M+' : 'IC− с M−'), (await read()).facts);
  }
  for (const s of ['rtd="2"', 'rtd="4"']) {
    await pick(s);
    ok('модуль выбирают только при 3 проводах, ' + s, !(await p.isVisible('#wiring [data-mod=s7]')));
  }
  ok('Pt100: клеммы', (await rows()) === 'M+ | 3 | 2 | 4\nM− | 4 | 3 | 5\nIC+ | 7 | 4 | 6\nIC− | 8 | 5 | 7', await rows());
  await pick('sensor=tc');
  const swatch = await p.evaluate(() =>
    [...document.querySelectorAll('#wrList li')].map((e) => [
      e.children[0].textContent,
      e.children[2].textContent,
      getComputedStyle(e.children[1])
        .backgroundImage.match(/\d+(?=[,)])/g)
        .slice(0, 3)
        .map(Number),
    ]),
  );
  ok(
    'термопары: IEC 60584-3',
    swatch.map((x) => x[0] + ' ' + x[1]).join() === 'K зелёный,J чёрный,N розовый,T коричневый,E фиолетовый,S оранжевый,R оранжевый' &&
      swatch.every((x) => LOOK[x[1]](...x[2])),
    JSON.stringify(swatch),
  );
  await scheme(
    'RS-232: 2 с 3, 3 с 2, 5 с 5',
    ['kind=rs232'],
    'l:2 RxD | r:3 TxD | жёлтый; l:3 TxD | r:2 RxD | зелёный; l:5 GND | r:5 GND | чёрный',
  );
  /* A5E02486680-AK, table A-252, and A5E03790792-01, table 3-1 */
  ok(
    'RS-232: контакты',
    (await rows()) === 'RxD, вход | 2 | 2\nTxD, выход | 3 | 1\nGND | 5 | 9\nRTS | 7 | 3\nCTS | 8 | 4\nDTR | 4 | 5\nDSR | 6 | 6',
    await rows(),
  );
  await pick('kind=rs485');
  /* A5E03790709-01, table 3-1 and 2.4; A5E03790792-01, table 3-2; A5E02486680-AK, tables A-256 and A-248 */
  ok(
    'RS-485: контакты и длина',
    (await rows()) ===
      'S7-1500 | 11 | 4 | 8\nET 200SP | 14 | 12 | 15\nCM 1241 | 3 | 8 | 5\nCB 1241 | T/RB | T/RA | M\n19,2 кбит/с | 1200 м\n38,4 кбит/с | 500 м\n115,2 кбит/с | 250 м',
    await rows(),
  );
  ok('RS-485: два терминатора', (await p.locator('#wrPlug [data-term]').count()) === 2);
  /* M12: A5E01250250-AN, 3.6 (pin 2 on the right from the side of the wires), C79000-G8976-C271-03, table 5-1 */
  for (const [name, picks, want] of [
    [
      'M12, A-код',
      ['kind=m12', 'code=a'],
      { 1: 'коричневый, +24 В', 2: 'белый, второй сигнал', 3: 'синий, 0 В', 4: 'чёрный, сигнал', 5: 'серый, земля FE' },
    ],
    [
      'M12, D-код',
      ['code=d'],
      { 1: 'жёлтый, TX+, на RJ45 1', 2: 'белый, RX+, на RJ45 3', 3: 'оранжевый, TX−, на RJ45 2', 4: 'синий, RX−, на RJ45 6' },
    ],
    ['IO-Link, класс A', ['kind=iol', 'port=a'], { 1: 'коричневый, L+ 24 В', 3: 'синий, L− 0 В', 4: 'чёрный, C/Q, связь' }],
    [
      'IO-Link, класс B',
      ['port=b'],
      { 1: 'коричневый, L+ 24 В', 2: 'белый, 2L+ 24 В', 3: 'синий, L− 0 В', 4: 'чёрный, C/Q, связь', 5: 'серый, 2M 0 В' },
    ],
  ]) {
    for (const s of picks) await pick(s);
    const faces = await p.evaluate(() =>
      [...document.querySelectorAll('#wrPlug [data-face]')].map((f) => {
        const mid = (e) => {
            const r = e.getBoundingClientRect();
            return [r.x + r.width / 2, r.y + r.height / 2];
          },
          c = mid(f.querySelector('.body'));
        return [...f.querySelectorAll('[data-pin]')].map((g) => {
          const e = g.querySelector('.pin'),
            [x, y] = mid(e),
            fill = getComputedStyle(e).fill;
          return [
            g.dataset.pin,
            Math.sign(Math.round(x - c[0])),
            Math.sign(Math.round(y - c[1])),
            fill === 'none' ? null : fill.match(/\d+/g).slice(0, 3).map(Number),
          ];
        });
      }),
    );
    const list = (await read()).list;
    const side = (k) => ({ 1: [0, -1], 2: [k, 0], 3: [0, 1], 4: [-k, 0], 5: [0, 0] });
    ok(
      name,
      list.map((x) => x.mark + x.name).join() ===
        Object.entries(want)
          .map((x) => x.join(''))
          .join() &&
        faces.length === 2 &&
        faces.every((f, i) =>
          f.every(([n, x, y, c]) => String([x, y]) === String(side(i ? 1 : -1)[n]) && (want[n] ? LOOK[want[n].split(',')[0]](...c) : !c)),
        ),
      JSON.stringify([faces, list]),
    );
  }
  ok('IO-Link: клеммы', (await rows()) === '1 | 1 | 9 | 13\n2 | 2 | 10 | 14\n3 | 3 | 11 | 15\n4 | 4 | 12 | 16', await rows());
  await pick('kind=dp');
  await pick('end="0"');

  await p.reload();
  ok(
    'выбор запоминается',
    (await p.getAttribute('#wiring [data-kind=dp]', 'aria-pressed')) === 'true' && (await p.isVisible('#wiring [data-end="0"]')),
  );
  await p.evaluate(() => localStorage.setItem('pid-wiring', '{"kind":"\\"]x","std":5}'));
  await p.reload();
  ok('испорченная запись не мешает', (await read()).pins.length === 8);

  for (const w of [320, 360, 412, 1280]) {
    await p.setViewportSize({ width: w, height: 740 });
    const wrong = [];
    for (const s of [
      'std=A',
      'std=B',
      'std=cord',
      'cord="1"',
      'cord="0"',
      'kind=pn',
      'kind=dp',
      'end="1"',
      'end="0"',
      'kind=m12',
      'code=a',
      'code=d',
      'kind=iol',
      'port=a',
      'port=b',
      'kind=rs485',
      'kind=rs232',
      'kind=ma',
      'ma="2"',
      'feed=ai',
      'feed=psu',
      'ma="3"',
      'ma="4"',
      'kind=temp',
      'sensor=rtd',
      'rtd="2"',
      'rtd="3"',
      'mod=et',
      'rtd="4"',
      'sensor=tc',
    ]) {
      if (s === 'std=A') await pick('kind=rj45');
      await pick(s);
      const e = await p.evaluate(() => {
        const near = (l) => Math.max(...l) - Math.min(...l) < 1,
          out = [],
          card = document.querySelector(document.querySelector('#wrPlug[hidden]') ? '#wrList' : '#wrPlug').getBoundingClientRect();
        if (document.documentElement.scrollWidth > innerWidth) out.push('шире экрана');
        for (const k of [0, 1, 2])
          if (!near([...document.querySelectorAll('#wrList li')].map((e) => e.children[k].getBoundingClientRect().x)))
            out.push('столбец ' + k);
        const group = [...document.querySelectorAll('#wiring .choice')].map((e) => e.getBoundingClientRect());
        if (!near(group.map((r) => r.width)) || !near(group.map((r) => r.height))) out.push('неровные кнопки');
        for (const t of document.querySelectorAll('#wrPlug text')) {
          const r = t.getBoundingClientRect(),
            v = document.getElementById('wrPlug').getBoundingClientRect();
          if (r.right > v.right + 1 || r.x < v.x - 1 || r.bottom > v.bottom + 1 || r.y < v.y - 1) out.push('за рисунком ' + t.textContent);
        }
        for (const e of document.querySelectorAll('#wiring button, #wrList span'))
          if (e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + e.textContent);
        for (const t of document.querySelectorAll('#wiring table')) {
          if (!t.getClientRects().length) continue;
          const h = [...t.rows].map((e) => e.getBoundingClientRect().height),
            w = [...t.rows[0].cells].map((e) => e.getBoundingClientRect().width);
          if (Math.max(...h) - Math.min(...h) > 1.5 || !near(w)) out.push('неровная таблица ' + t.rows[0].textContent);
        }
        if (innerWidth >= 360 && card.bottom > innerHeight) out.push('ниже экрана на ' + (card.bottom - innerHeight));
        return out.join();
      });
      if (e) wrong.push(s + ': ' + e);
    }
    ok(`${w} px: ровно, на одном экране`, !wrong.length, wrong.join(' | '));
  }
  if (axe) {
    await p.evaluate(axe);
    for (const ui of ['dark', 'light'])
      for (const k of ['rj45', 'dp', 'm12', 'ma', 'temp', 'rs485']) {
        await pick(`kind=${k}`);
        await p.evaluate((ui) => document.documentElement.setAttribute('data-ui', ui), ui);
        const v = await p.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
        ok(`axe, ${ui}, ${k}`, !v.violations.length, v.violations.map((x) => x.id + ' ' + x.nodes[0].target).join('; '));
      }
  }
  ok('нет ошибок скриптов', !errs.length, errs.join('; '));
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЁ ПРОШЛО');
  process.exit(bad ? 1 : 0);
})();
