/* Wiring: plugs drawn from tables of contacts. The view is always the same: the cable is below, so the first contact is on the left */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-wiring';
  /* [name, colour, colour of the stripes] */
  const WIRE = {
    wo: ['бело-оранжевый', '#fff', '#f08a24'],
    o: ['оранжевый', '#f08a24'],
    wg: ['бело-зелёный', '#fff', '#2a9d50'],
    g: ['зелёный', '#2a9d50'],
    wb: ['бело-синий', '#fff', '#2f6fdb'],
    b: ['синий', '#2f6fdb'],
    wn: ['бело-коричневый', '#fff', '#8a5a34'],
    n: ['коричневый', '#8a5a34'],
    y: ['жёлтый', '#f5d327'],
    w: ['белый', '#fff'],
    r: ['красный', '#d93a32'],
    k: ['чёрный', '#20272d'],
    e: ['серый', '#98a3ab'],
    p: ['розовый', '#f29ab8'],
    v: ['фиолетовый', '#8646b8'],
  };
  /* The wires of contacts 1–8, null: the contact is free */
  const PLUG = {
    A: ['wg', 'g', 'wo', 'b', 'wb', 'o', 'wn', 'n'],
    B: ['wo', 'o', 'wg', 'b', 'wb', 'g', 'wn', 'n'],
    pn: ['y', 'o', 'w', null, null, 'b', null, null],
  };
  const SIGNAL = ['TX+', 'TX−', 'RX+', , , 'RX−'];
  const now = {
    kind: 'rj45',
    std: 'B',
    cord: '0',
    end: '1',
    code: 'a',
    port: 'a',
    sensor: 'rtd',
    rtd: '3',
    mod: 's7',
    ma: '2',
    feed: 'ai',
  };

  const wire = (id, d) => {
    const [, colour, stripes] = WIRE[id];
    return (
      `<g data-wire="${id}"><path class="w-edge" d="${d}"/><path stroke="${colour}" d="${d}"/>` +
      (stripes ? `<path stroke="${stripes}" stroke-dasharray="7 7" d="${d}"/>` : '') +
      '</g>'
    );
  };
  /* Male plug, pins to the viewer: 1–5 above, 6–9 below. A letter after the number is the colour of its wire */
  for (const e of document.querySelectorAll('[data-dsub]')) {
    const used = Object.fromEntries(e.dataset.dsub.split(' ').map((t) => [t[0], WIRE[t[1]]?.[1] || '#d9a92c']));
    e.innerHTML =
      '<path d="M22 8H198a12 12 0 0 1 12 14l-9 44a12 12 0 0 1-12 10H31a12 12 0 0 1-12-10L10 22a12 12 0 0 1 12-14z"/>' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9]
        .map((n) => {
          const x = n < 6 ? 38 + (n - 1) * 36 : 56 + (n - 6) * 36,
            y = n < 6 ? 28 : 56;
          return `<g data-pin="${n}"><circle class="${used[n] ? 'used' : ''}" cx="${x}" cy="${y}" r="6"${used[n] ? ` fill="${used[n]}"` : ''}/><text x="${x + 14}" y="${y + 4}">${n}</text></g>`;
        })
        .join('');
  }
  const item = (mark, id, more = '') => {
    const [name, colour, stripes = colour] = WIRE[id];
    return `<li data-wire="${id}"><b>${mark}</b><i style="--c1:${colour};--c2:${stripes}"></i><span>${name}${more}</span></li>`;
  };

  function plug(wires, jacket) {
    const used = wires.map((id, i) => [id, i]).filter(([id]) => id);
    const x = (i) => 66 + i * 24;
    return (
      `<rect class="jacket" x="94" y="180" width="112" height="70" rx="8" style="--c1:${jacket}"/>` +
      '<path class="body" d="M42 26h216v106l-34 34H76l-34-34z"/>' +
      used
        .map(([id, i], k) =>
          wire(
            id,
            `M${x(i)} 60V120C${x(i)} 160 ${150 + (k - (used.length - 1) / 2) * 13} 150 ${150 + (k - (used.length - 1) / 2) * 13} 186`,
          ),
        )
        .join('') +
      wires
        .map(
          (id, i) =>
            `<g data-pin="${i + 1}"><rect class="pin${id ? '' : ' free'}" x="${x(i) - 7}" y="32" width="14" height="34" rx="2"/><text x="${x(i)}" y="18">${i + 1}</text></g>`,
        )
        .join('')
    );
  }

  /* Both ends of one cable: a wire goes to the contact that has its colour in the scheme of the other end */
  function cord(left, right) {
    const y = (i) => 40 + i * 26;
    const end = (std, x) =>
      `<g data-side="${std}"><text x="${x}" y="16">T568${std}</text>` +
      PLUG[std]
        .map(
          (id, i) =>
            `<g data-pin="${i + 1}"><rect class="pin" x="${x - 14}" y="${y(i) - 7}" width="28" height="14" rx="2"/><text x="${x + (x < 150 ? -26 : 26)}" y="${y(i) + 5}">${i + 1}</text></g>`,
        )
        .join('') +
      '</g>';
    const run = (id, i) => {
      const to = y(PLUG[right].indexOf(id));
      return wire(id, `M58 ${y(i)}H92C150 ${y(i)} 150 ${to} 208 ${to}H242`);
    };
    return PLUG[left].map(run).join('') + end(left, 44) + end(right, 256);
  }

  /* The bus connector with the cover to you, D-sub on the right, as in the figures of the manual */
  function bus(end) {
    const x = [84, 108, 148, 172];
    const cable = (a, b, way) =>
      `<g data-cable="${way}"><rect class="jacket" x="${a - 11}" y="180" width="46" height="70" rx="6" style="--c1:#7b3fa0"/><rect class="shield" x="${a - 7}" y="160" width="38" height="22"/>` +
      wire('g', `M${a} 128V164`) +
      wire('r', `M${b} 128V164`) +
      `<path class="way" d="${way === 'in' ? `M${a + 12} 226v-34m-8 9l8-9l8 9` : `M${a + 12} 192v34m-8-9l8 9l8-9`}"/></g>`;
    return (
      '<path class="body" d="M62 10h150v100h-14v66H62z"/><path class="body" d="M212 28h26v64h-26z"/><path class="pins" d="M222 42h8M222 54h8M222 66h8M222 78h8"/>' +
      cable(x[0], x[1], 'in') +
      (end ? '' : cable(x[2], x[3], 'out')) +
      ['A1', 'B1', 'A2', 'B2']
        .map(
          (t, i) =>
            `<g data-pin="${t}"><circle class="pin${end && i > 1 ? ' free' : ''}" cx="${x[i]}" cy="118" r="9"/><text x="${x[i]}" y="98">${t}</text></g>`,
        )
        .join('') +
      `<g data-switch="${end ? 'on' : 'off'}"><rect class="sw" x="94" y="30" width="86" height="30" rx="4"/><rect class="on" x="${end ? 94 : 137}" y="30" width="43" height="30" rx="4"/><text class="${end ? 'hot' : ''}" x="115.500" y="50">ON</text><text class="${end ? '' : 'hot'}" x="158.500" y="50">OFF</text></g>`
    );
  }

  /* Two boxes with terminals, row by row from above. Only the wires cross the gap between them */
  const Y = (row) => 40 + row * 30;
  const LEFT = 84,
    RIGHT = 216;
  const terminals = (x, title, names) =>
    `<rect class="body" x="${x === LEFT ? 4 : RIGHT}" y="22" width="80" height="${names.length * 30 + 6}" rx="6"/><text x="${x === LEFT ? 44 : 256}" y="14">${title}</text>` +
    names
      .map((t, i) =>
        t
          ? `<g data-t="${x === LEFT ? 'l' : 'r'}${i}"><circle class="pin" cx="${x}" cy="${Y(i)}" r="6"/><text x="${x === LEFT ? 40 : 260}" y="${Y(i) + 5}">${t}</text></g>`
          : '',
      )
      .join('');
  const across = (id, from, to = from) => wire(id, `M${LEFT} ${Y(from)}H112L188 ${Y(to)}H${RIGHT}`);
  const node = (x, row) => `<circle class="node" cx="${x}" cy="${Y(row)}" r="4.500"/>`;
  const supply = (y, h, inside) => `<rect class="body" x="108" y="${y}" width="84" height="${h}" rx="6"/>${inside}`;
  const label = (x, y, t) => `<text x="${x}" y="${y + 5}">${t}</text>`;

  function current(feed) {
    if (now.ma === '2' && feed === 'ai')
      return across('n', 0) + across('b', 1) + terminals(LEFT, 'Датчик', ['+', '−']) + terminals(RIGHT, 'Вход', ['UV', 'I+']);
    const input = terminals(RIGHT, 'Вход', ['I+', 'I−']);
    if (now.ma === '2')
      return (
        across('b', 0) +
        wire('n', `M${LEFT} ${Y(1)}H96V118H112`) +
        wire('k', `M${RIGHT} ${Y(1)}H204V118H188`) +
        supply(102, 32, label(119, 118, '+') + label(150, 118, '24 В') + label(181, 118, '−')) +
        terminals(LEFT, 'Датчик', ['−', '+']) +
        input
      );
    if (now.ma === '3')
      return (
        across('k', 0) +
        across('b', 1) +
        wire('n', `M${LEFT} ${Y(2)}H112`) +
        wire('b', `M188 ${Y(2)}H202V${Y(1)}`) +
        node(202, 1) +
        supply(84, 32, label(119, 100, '+') + label(150, 100, '24 В') + label(181, 100, '−')) +
        terminals(LEFT, 'Датчик', ['Сигнал', '−', '+']) +
        input
      );
    return (
      across('k', 0) +
      across('e', 1) +
      wire('n', `M${LEFT} ${Y(2)}H112`) +
      wire('b', `M${LEFT} ${Y(3)}H112`) +
      supply(84, 62, label(119, 100, '+') + label(119, 130, '−') + label(158, 115, '24 В')) +
      terminals(LEFT, 'Датчик', ['Сигнал +', 'Сигнал −', 'L+', 'M']) +
      input
    );
  }

  /* Pt100: wires of one colour go to one end of the resistor. With three wires the jumper stands at the single
     one: IC+ and M+ of S7-1500 (figure 4-5) and S7-1200 (table A-175), IC− and M− of SM 331 (figure 6-15) */
  function rtd(n) {
    const alone = n === 3 && now.mod === 's7',
      top = n > 2 && !alone ? [0, 1] : [1],
      low = n > 3 || alone ? [2, 3] : [2];
    const inside = (rows, y) =>
      `M36 ${y}V${(Y(rows[0]) + Y(rows[rows.length - 1])) / 2}H62` +
      rows.map((r) => `M62 ${(Y(rows[0]) + Y(rows[rows.length - 1])) / 2}V${Y(r)}H${LEFT}`).join('');
    const bridge = (from, to) => wire('k', `M${RIGHT} ${Y(from)}H198V${Y(to)}`) + node(198, to);
    return (
      top.map((r) => across(alone ? 'w' : 'r', r)).join('') +
      low.map((r) => across(alone ? 'r' : 'w', r)).join('') +
      (top.length < 2 ? bridge(0, 1) : '') +
      (low.length < 2 ? bridge(3, 2) : '') +
      terminals(LEFT, 'Pt100', ['', '', '', '']) +
      `<path class="lead" d="${inside(top, 74)}${inside(low, 96)}"/><rect class="rod" x="29" y="68" width="14" height="34" rx="2"/>` +
      terminals(RIGHT, 'Вход', ['IC+', 'M+', 'M−', 'IC−'])
    );
  }

  /* M12 plug of a cable from both sides; the wires are {contact: colour} */
  function m12(wires, notches) {
    const face = (x, side, title) => {
      const at = { 1: [0, -31], 2: [side * 31, 0], 3: [0, 31], 4: [side * -31, 0], 5: [0, 0] };
      const pin = (n) => {
        const id = wires[n],
          cx = x + at[n][0],
          cy = 66 + at[n][1];
        return `<g data-pin="${n}"><circle class="pin${id ? '' : ' free'}" cx="${cx}" cy="${cy}" r="12"${id ? ` style="fill:${WIRE[id][1]}"` : ''}/><text class="${id ? ('nbk'.includes(id) ? 'light' : 'dark') : ''}" x="${cx}" y="${cy + 5}">${n}</text></g>`;
      };
      return (
        `<g data-face="${side}"><circle class="body" cx="${x}" cy="66" r="56"/>` +
        notches
          .map((turn) => `<rect class="notch" x="-5" y="-56" width="10" height="9" transform="translate(${x} 66) rotate(${side * turn})"/>`)
          .join('') +
        (notches.length > 1 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5]).map(pin).join('') +
        `<text x="${x}" y="140">${title}</text></g>`
      );
    };
    return face(72, -1, 'штыри к себе') + face(228, 1, 'провода к себе');
  }

  /* RS-485: one line, the terminators only at its ends */
  function line() {
    const x = [40, 150, 260];
    return (
      wire('r', 'M20 30H280') +
      wire('g', 'M20 56H280') +
      [20, 280].map((e) => `<rect class="rod" data-term x="${e - 8}" y="26" width="16" height="34" rx="2"/>`).join('') +
      x
        .map(
          (c, i) =>
            wire('r', `M${c + (i ? (i > 1 ? -22 : -10) : 12)} 30V92`) +
            wire('g', `M${c + (i ? (i > 1 ? -2 : 10) : 32)} 56V92`) +
            `<rect class="body" x="${[8, 105, 202][i]}" y="88" width="90" height="34" rx="6"/>` +
            label([53, 150, 247][i], 105, ['ПЛК', 'Прибор', 'Прибор'][i]),
        )
        .join('') +
      label(97, 11, 'B') +
      label(97, 75, 'A')
    );
  }

  const SIDE = 'Контакты к себе, защёлка сзади';
  const TYPE2 = ['Тип в TIA', 'Current (2-wire transmitter)'],
    TYPE4 = ['Тип в TIA', 'Current (4-wire transmitter)'];
  /* A sensor with three or four wires never takes its supply from the input */
  const feed = () => (now.ma === '2' ? now.feed : 'psu');
  /* What is shown: [the side we look from, the drawing, the list, the facts] */
  function view() {
    const list = (wires) => wires.map((id, i) => (id ? item(i + 1, id) : '')).join('');
    if (now.kind === 'dp') {
      const end = now.end === '1';
      return [
        'Крышка к себе, кабели внизу',
        bus(end),
        item('A', 'g', ', контакт D-sub 8') + item('B', 'r', ', контакт D-sub 3'),
        [
          ['Вход', 'слева, A1 и B1'],
          ['Выход', end ? 'нет' : 'справа, A2 и B2'],
          ['Экран', 'под прижимом, касается металла'],
          ['Терминатор', end ? 'ON, станция всегда под напряжением' : 'OFF. При ON выход отключён'],
        ],
      ];
    }
    if (now.kind === 'm12')
      return now.code === 'a'
        ? [
            'Штекер M12 для датчиков',
            m12({ 1: 'n', 2: 'w', 3: 'b', 4: 'k', 5: 'e' }, [45]),
            item(1, 'n', ', +24 В') +
              item(2, 'w', ', второй сигнал') +
              item(3, 'b', ', 0 В') +
              item(4, 'k', ', сигнал') +
              item(5, 'e', ', земля FE'),
            [
              ['4–20 мА', 'плюс 1, минус 3, у трёхпроводного сигнал 4. Сверить с паспортом датчика'],
              ['Гнездо', 'зеркально штекеру, номера те же'],
            ],
          ]
        : [
            'Штекер M12 для PROFINET',
            m12({ 1: 'y', 2: 'w', 3: 'o', 4: 'b' }, [45, 135]),
            item(1, 'y', ', TX+, на RJ45 1') +
              item(2, 'w', ', RX+, на RJ45 3') +
              item(3, 'o', ', TX−, на RJ45 2') +
              item(4, 'b', ', RX−, на RJ45 6'),
            [
              ['Концы кабеля', 'оба одинаково'],
              ['Сигналы', 'со стороны устройства, у коммутатора TX и RX наоборот'],
              ['Скорость', 'до 100 Мбит/с. Для 1 Гбит/с нужен X-код, восемь контактов'],
            ],
          ];
    if (now.kind === 'iol')
      return now.port === 'a'
        ? [
            'Штекер M12 на стороне мастера',
            m12({ 1: 'n', 3: 'b', 4: 'k' }, [45]),
            item(1, 'n', ', L+ 24 В') + item(3, 'b', ', L− 0 В') + item(4, 'k', ', C/Q, связь'),
            [
              ['Контакт 2', 'свободен или обычный DI/DQ'],
              ['Кабель', '3 жилы, до 20 м, экран не нужен'],
              ['Порт', 'IO-Link, DI или DQ, выбирается в проекте'],
              ['Скорость', 'COM1 4,8, COM2 38,4, COM3 230,4 кбит/с'],
            ],
          ]
        : [
            'Штекер M12 на стороне мастера',
            m12({ 1: 'n', 2: 'w', 3: 'b', 4: 'k', 5: 'e' }, [45]),
            item(1, 'n', ', L+ 24 В') +
              item(2, 'w', ', 2L+ 24 В') +
              item(3, 'b', ', L− 0 В') +
              item(4, 'k', ', C/Q, связь') +
              item(5, 'e', ', 2M 0 В'),
            [
              ['2L+ и 2M', 'второе питание для клапанов и приводов'],
              ['Кабель', '5 жил, до 20 м, экран не нужен'],
              ['A и B вместе', 'только кабель на 3 жилы: 1, 3 и 4'],
            ],
          ];
    if (now.kind === 'rs485')
      return [
        'Одна линия, терминаторы на концах',
        line(),
        item('B', 'r', ', плюс, в Modbus D1') + item('A', 'g', ', минус, в Modbus D0'),
        [
          ['GND', 'соединить у всех приборов'],
          ['Экран', 'на корпус, с GND не соединять'],
        ],
      ];
    if (now.kind === 'rs232')
      return [
        'Два устройства с D-sub 9',
        across('y', 0, 1) +
          across('g', 1, 0) +
          across('k', 2) +
          terminals(LEFT, 'Модуль', ['2 RxD', '3 TxD', '5 GND']) +
          terminals(RIGHT, 'Прибор', ['2 RxD', '3 TxD', '5 GND']),
        '',
        [
          ['Жилы', '2 с 3, 3 с 2, 5 с 5'],
          ['Длина', 'S7-1200 до 10 м, S7-1500 и ET 200SP до 15 м'],
          ['Терминатор', 'не нужен'],
          ['Экран', 'на корпус, с GND не соединять'],
        ],
      ];
    if (now.kind === 'ma')
      return [
        'Датчик 4–20 мА и вход модуля',
        current(feed()),
        '',
        {
          2:
            feed() === 'ai'
              ? [TYPE2, ['Питание', 'даёт модуль с клеммы UV'], ['ET 200M', 'модуль диапазона в положении D']]
              : [
                  TYPE4,
                  ['Питание', 'внешний блок, датчик и вход в одной петле'],
                  ['ET 200M', 'модуль диапазона в положении C'],
                  ['Развязка', 'вход связан с питанием 24 В'],
                ],
          3: [TYPE4, ['Минус', 'общий у питания и сигнала'], ['ET 200M', 'модуль диапазона в положении C']],
          4: [TYPE4, ['Питание', 'своё, отдельными жилами. Ток даёт сам датчик'], ['ET 200M', 'модуль диапазона в положении C']],
        }[now.ma],
      ];
    if (now.kind === 'temp') {
      if (now.sensor === 'tc')
        return [
          'Цвет плюса, минус всегда белый',
          '',
          [
            ['K', 'g'],
            ['J', 'k'],
            ['N', 'p'],
            ['T', 'n'],
            ['E', 'v'],
            ['S', 'o'],
            ['R', 'o'],
          ]
            .map((x) => item(...x))
            .join(''),
          [
            ['До модуля', 'кабель из того же материала. Медь только после точки с известной температурой'],
            ['Красный', 'в США минус, по старому DIN плюс'],
          ],
        ];
      return [
        'Pt100 и вход модуля',
        rtd(+now.rtd),
        '',
        {
          2: [
            ['Жилы', 'красная и белая'],
            ['Перемычки', 'на модуле: IC+ с M+, IC− с M−'],
            ['Линия', 'сопротивление входит в показание, 1 Ω прибавляет 2,6 °C'],
          ],
          3: [
            ['Жилы', 'две красные и белая, одного сечения'],
            ...(now.mod === 's7'
              ? [
                  ['Перемычка', 'на модуле: IC+ с M+'],
                  ['Линия', 'сопротивление компенсирует модуль'],
                ]
              : [
                  ['Перемычка', 'на модуле: IC− с M−'],
                  ['Линия', 'SM 331 7KF02 не компенсирует: 1 Ω белой жилы прибавляет 2,6 °C'],
                ]),
          ],
          4: [
            ['Жилы', 'две красные и две белые'],
            ['Перемычки', 'не нужны'],
            ['Линия', 'на показание не влияет, самая точная схема'],
          ],
        }[now.rtd].concat([['Второй датчик', 'чёрные и жёлтые жилы']]),
      ];
    }
    if (now.kind === 'pn')
      return [
        SIDE,
        plug(PLUG.pn, '#4c9f38'),
        PLUG.pn.map((id, i) => (id ? item(i + 1, id, `, ${SIGNAL[i]}`) : '')).join(''),
        [
          ['Концы кабеля', 'оба одинаково'],
          ['Сигналы', 'со стороны устройства, у коммутатора TX и RX наоборот'],
        ],
      ];
    if (now.std !== 'cord') return [SIDE, plug(PLUG[now.std], '#8b98a3'), list(PLUG[now.std]), []];
    return now.cord === '1'
      ? [
          'Два конца одного кабеля',
          cord('B', 'A'),
          '',
          [
            ['Вилки', 'разные: T568B и T568A'],
            ['Соединяет', 'одинаковые порты, например два коммутатора'],
            ['Autocrossing', 'с ним подходит и прямой'],
          ],
        ]
      : [
          'Два конца одного кабеля',
          cord('B', 'B'),
          '',
          [
            ['Вилки', 'одинаковые, обе T568B или обе T568A'],
            ['Соединяет', 'устройство и коммутатор'],
          ],
        ];
  }

  /* The drawings that are lower than the plug */
  const HEIGHT = { m12: 148, iol: 148, rs485: 126, rs232: 122, ma: 152, temp: 152 };
  const height = () => (now.kind !== 'ma' ? HEIGHT[now.kind] : { 2: feed() === 'ai' ? 92 : 138, 3: 122, 4: 152 }[now.ma]) || 236;
  function render() {
    window.pidApp.choose('wiring', { ...now, feed: feed() });
    const [side, drawing, list, facts] = view();
    $('wrSide').textContent = side;
    $('wrPlug').innerHTML = drawing;
    $('wrPlug').setAttribute('viewBox', `0 0 300 ${height()}`);
    $('wrPlug').classList.toggle('thin', now.kind in HEIGHT);
    $('wrPlug').toggleAttribute('hidden', !drawing);
    $('wrList').innerHTML = list;
    $('wrFacts').innerHTML = facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    try {
      localStorage.setItem(KEY, JSON.stringify(now));
    } catch (e) {}
  }

  window.pidApp.draw = { item, wire, across, label, supply, LEFT, RIGHT, Y };
  window.pidApp.choices('wiring', now, render);
  try {
    window.pidApp.chosen('wiring', now, JSON.parse(localStorage.getItem(KEY)));
  } catch (e) {}
  render();
}
