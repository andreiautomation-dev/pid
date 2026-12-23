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
  };
  /* The wires of contacts 1–8, null: the contact is free */
  const PLUG = {
    A: ['wg', 'g', 'wo', 'b', 'wb', 'o', 'wn', 'n'],
    B: ['wo', 'o', 'wg', 'b', 'wb', 'g', 'wn', 'n'],
    pn: ['y', 'o', 'w', null, null, 'b', null, null],
  };
  const SIGNAL = ['TX+', 'TX−', 'RX+', , , 'RX−'];
  const now = { kind: 'rj45', std: 'B', cord: '0', end: '1' };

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

  const SIDE = 'Контакты к себе, защёлка сзади';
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

  function render() {
    for (const k in now)
      for (const b of document.querySelectorAll(`#wiring [data-${k}]`)) b.setAttribute('aria-pressed', String(b.dataset[k] === now[k]));
    for (const e of document.querySelectorAll('#wiring [data-for]'))
      e.hidden = e.dataset.for !== now.kind && !(now.kind === 'rj45' && e.dataset.for === now.std);
    const [side, drawing, list, facts] = view();
    $('wrSide').textContent = side;
    $('wrPlug').innerHTML = drawing;
    $('wrList').innerHTML = list;
    $('wrFacts').innerHTML = facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    try {
      localStorage.setItem(KEY, JSON.stringify(now));
    } catch (e) {}
  }

  for (const k in now)
    for (const b of document.querySelectorAll(`#wiring [data-${k}]`))
      b.addEventListener('click', () => {
        now[k] = b.dataset[k];
        render();
      });
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    for (const k in now) if (document.querySelector(`#wiring [data-${k}="${CSS.escape(d[k])}"]`)) now[k] = d[k];
  } catch (e) {}
  render();
}
