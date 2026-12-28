/* The reference section: wires, sensors, Ex marking and the IP code */
{
  const $ = (id) => document.getElementById(id),
    app = window.pidApp;
  /* An order number is not broken at its hyphen */
  const facts = (rows) => rows.map(([a, b]) => `<dt>${a}</dt><dd>${b.replace(/-(?=\d)/g, '-\u2060')}</dd>`).join('');
  const store = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  };
  /* A page of buttons and at most one field: what was chosen and typed is kept */
  function page(id, now, draw, field) {
    const render = () => {
      if (Object.keys(now).length) app.choose(id, now);
      draw?.();
      store('pid-' + id, { ...now, ...(field && { code: field.value }) });
    };
    app.choices(id, now, render);
    field?.addEventListener('input', render);
    try {
      const d = JSON.parse(localStorage.getItem('pid-' + id));
      app.chosen(id, now, d);
      if (field && typeof d.code === 'string') field.value = d.code;
    } catch (e) {}
    render();
  }

  page('cores', { part: 'colour' });

  /* ---------- sensors ---------- */
  {
    const { item, wire, across, label, supply, LEFT, RIGHT, Y } = app.draw,
      now = { kind: 'pnp' };
    const box = (x, title, names, at) =>
      `<rect class="body" x="${x === LEFT ? 4 : RIGHT}" y="22" width="80" height="${names.length * 30 + 6}" rx="6"/>${label(x === LEFT ? 44 : 256, 9, title)}` +
      names.map((t, i) => (t ? `<circle class="pin" cx="${x}" cy="${Y(i)}" r="6"/>${label(at, Y(i), t)}` : '')).join('');
    /* The switch of the sensor stands between its output and the wire that it connects, the load of the input opposite to it */
    const three = (up) => {
      const [a, b] = up ? [Y(0), Y(1)] : [Y(1), Y(2)],
        [c, d] = up ? [Y(1), Y(2)] : [Y(0), Y(1)];
      return (
        across('n', 0) +
        across('k', 1) +
        across('b', 2) +
        box(LEFT, 'Датчик', ['+', 'Q', '−'], 66) +
        `<path class="lead" d="M56 ${a}H28V${a + 7}M28 ${b - 7}V${b}H56M28 ${b - 7}L38 ${a + 6}"/>` +
        box(RIGHT, 'Вход', ['L+', 'DI', 'M'], 238) +
        `<path class="lead" d="M252 ${c}H272V${d}H252"/><rect class="rod" x="266" y="${c + 6}" width="12" height="18" rx="2"/>`
      );
    };
    const wires =
      item(1, 'n', ', плюс 24 В') + item(4, 'k', ', выход') + item(3, 'b', ', минус') + item(2, 'w', ', второй выход, обычно NC');
    const VIEW = {
      pnp: () => [
        'Датчик PNP подаёт на вход плюс',
        three(true),
        wires,
        [
          ['Вход', 'P-reading, sinking: ток течёт из датчика во вход'],
          ['Модули', 'обычные модули DI 24 V DC, у S7-1200 клемма 1M на минус'],
          ['Сигнал 1', 'S7-1200: от 15 В, сигнал 0 до 5 В относительно M'],
          ['Проверка', 'сработал: между Q и минусом около 24 В'],
        ],
      ],
      npn: () => [
        'Датчик NPN соединяет вход с минусом',
        three(false),
        wires,
        [
          ['Вход', 'M-reading, sourcing: ток течёт из входа в датчик'],
          ['Модули', 'SRC: 6ES7521-1BH50, 6ES7131-6BF61. У S7-1200 клемма 1M на плюс'],
          ['Сигнал 1', '6ES7131-6BF61: от −11 до −30 В относительно L+'],
          ['Проверка', 'сработал: между Q и минусом около 0 В'],
          ['На обычном DI', 'не работает: оба ждут плюс от другого'],
        ],
      ],
      nam: () => [
        'Датчик NAMUR и вход 8,2 В',
        across('n', 0) +
          across('b', 1) +
          box(LEFT, 'Датчик', ['+', '−'], 66) +
          box(RIGHT, 'Вход', ['+', '−'], 234) +
          `<path class="lead" d="M242 ${Y(0)}H262V${Y(1)}H242"/><rect class="rod" x="256" y="${Y(0) + 6}" width="12" height="18" rx="2"/>`,
        item('+', 'n') + item('−', 'b'),
        [
          ['Питание', 'даёт вход: 8,2 В через 1 кОм'],
          ['Сигнал', 'ток, а не напряжение, IEC 60947-5-6'],
          ['Индуктивный', 'обычно металл рядом: ток падает ниже 1,2 мА'],
          ['Модули', 'NAMUR: 6ES7521-7TH00, 6ES7131-6TF00, или разделительный усилитель'],
          ['Зона Ex', 'через искробезопасный барьер или усилитель, их параметры в сертификатах'],
        ],
      ],
    };
    page('prox', now, () => {
      const [side, drawing, list, about] = VIEW[now.kind]();
      $('pxSide').textContent = side;
      $('pxPlug').innerHTML = drawing;
      $('pxPlug').setAttribute('viewBox', `0 0 300 ${now.kind === 'nam' ? 92 : 122}`);
      $('pxList').innerHTML = list;
      $('pxFacts').innerHTML = facts(about);
    });
  }

  /* The letters of the Russian keyboard that look like Latin ones */
  const TWINS = Object.fromEntries(
    [...'\u0410\u0412\u0415\u041a\u041c\u041d\u041e\u0420\u0421\u0422\u0425'].flatMap((c, i) => [
      [c, 'ABEKMHOPCTX'[i]],
      [c.toLowerCase(), 'abekmhopctx'[i]],
    ]),
  );
  const latin = (s) => [...s].map((c) => TWINS[c] ?? c).join('');

  /* ---------- Ex marking, IEC 60079-0 ---------- */
  {
    /* mark: [name, standard, level of protection, true for a mark of older equipment] */
    const TYPE = {
      da: ['Взрывонепроницаемая оболочка', '60079-1', 'a'],
      db: ['Взрывонепроницаемая оболочка', '60079-1', 'b'],
      dc: ['Взрывонепроницаемая оболочка', '60079-1', 'c'],
      eb: ['Повышенная безопасность', '60079-7', 'b'],
      ec: ['Повышенная безопасность', '60079-7', 'c'],
      ia: ['Искробезопасная цепь', '60079-11', 'a'],
      ib: ['Искробезопасная цепь', '60079-11', 'b'],
      ic: ['Искробезопасная цепь', '60079-11', 'c'],
      ma: ['Герметизация компаундом', '60079-18', 'a'],
      mb: ['Герметизация компаундом', '60079-18', 'b'],
      mc: ['Герметизация компаундом', '60079-18', 'c'],
      pxb: ['Продувка под избыточным давлением', '60079-2', 'b'],
      pyb: ['Продувка под избыточным давлением', '60079-2', 'b'],
      pzc: ['Продувка под избыточным давлением', '60079-2', 'c'],
      ob: ['Заполнение маслом', '60079-6', 'b'],
      oc: ['Заполнение маслом', '60079-6', 'c'],
      q: ['Заполнение песком', '60079-5', 'b'],
      nC: ['Искрящие контакты закрыты', '60079-15', 'c'],
      nR: ['Ограниченный пропуск газа', '60079-15', 'c'],
      ta: ['Защита от пыли оболочкой', '60079-31', 'a'],
      tb: ['Защита от пыли оболочкой', '60079-31', 'b'],
      tc: ['Защита от пыли оболочкой', '60079-31', 'c'],
      'op is': ['Безопасное оптическое излучение', '60079-28'],
      'op pr': ['Оптическое излучение под защитой', '60079-28'],
      'op sh': ['Оптическое излучение с блокировкой', '60079-28'],
      sa: ['Специальный вид защиты', '60079-33', 'a'],
      sb: ['Специальный вид защиты', '60079-33', 'b'],
      sc: ['Специальный вид защиты', '60079-33', 'c'],
      h: ['Неэлектрическое оборудование', '80079-37'],
      d: ['Взрывонепроницаемая оболочка', '60079-1', 'b', true],
      e: ['Повышенная безопасность', '60079-7', 'b', true],
      m: ['Герметизация компаундом', '60079-18', 'b', true],
      o: ['Заполнение маслом', '60079-6', 'b', true],
      px: ['Продувка под избыточным давлением', '60079-2', 'b', true],
      py: ['Продувка под избыточным давлением', '60079-2', 'b', true],
      pz: ['Продувка под избыточным давлением', '60079-2', 'c', true],
      nA: ['Неискрящее оборудование, теперь ec', '60079-15', 'c', true],
      nL: ['Ограничение энергии, теперь ic', '60079-15', 'c', true],
      iaD: ['Искробезопасная цепь для пыли', '61241-11', 'a', true],
      ibD: ['Искробезопасная цепь для пыли', '61241-11', 'b', true],
      maD: ['Герметизация компаундом для пыли', '61241-18', 'a', true],
      mbD: ['Герметизация компаундом для пыли', '61241-18', 'b', true],
      pD: ['Продувка для пыли', '61241-4', null, true],
      tD: ['Защита от пыли оболочкой', '61241-1', null, true],
    };
    const FIRST = 'abc',
      NAMES = Object.fromEntries(Object.keys(TYPE).map((t) => [t.toLowerCase(), t]));
    const ZONES = {
      G: ['зоны 0, 1 и 2', 'зоны 1 и 2', 'зона 2'],
      D: ['зоны 20, 21 и 22', 'зоны 21 и 22', 'зона 22'],
      M: ['шахты, работает и при появлении газа', 'шахты, при появлении газа отключают'],
    };
    const GROUP = {
      I: ['Шахты, рудничный газ', 'рудничный газ'],
      II: ['Газ, подгруппа не указана', 'IIA, IIB и IIC'],
      IIA: ['Газ, типичный пропан', 'IIA'],
      IIB: ['Газ, типичный этилен', 'IIB и IIA'],
      IIC: ['Газ, типичные водород и ацетилен', 'IIC, IIB и IIA'],
      III: ['Пыль, подгруппа не указана', 'пыль'],
      IIIA: ['Горючие волокна', 'IIIA'],
      IIIB: ['Непроводящая пыль', 'IIIB и IIIA'],
      IIIC: ['Проводящая пыль', 'IIIC, IIIB и IIIA'],
    };
    const LIMIT = [450, 300, 200, 135, 100, 85];

    /* Combined marks of older equipment: "de" is d and e, "emib" is e, m and ib */
    function split(word) {
      const list = word.toLowerCase().match(/ia|ib|ic|[demoq]/g) || [];
      return list.length > 1 && list.join('') === word.toLowerCase() ? list : null;
    }
    /* The parts of a marking in their order, what the whole of it allows, and the words that are not known.
       The place decides what a word is: before the group "db" is a type of protection, after it the level Db */
    function read(typed) {
      const parts = [],
        unknown = [],
        levels = [],
        inner = [] /* the level of what stands in brackets: circuits that lead into the zone */,
        types = [],
        groups = [],
        heat = [];
      let ambient = null,
        text = latin(typed)
          .replace(/[−–]/g, '-')
          .replace(/([-+]?\d+)\s*°?\s*C?\s*(?:≤|<=|<)\s*T\s*a(?:mb)?\s*(?:≤|<=|<)\s*([-+]?\d+)\s*°?\s*C?/i, (_, a, b) => {
            ambient = [a, b].map((x) => app.fixed(+x, 0));
            return ' ';
          });
      const start = text.search(/(^|[^a-z])(a?ex|eex)(?![a-z]*:)/i),
        atex = (start < 0 ? /^\s*I{1,2}\s*(M?\d|\()/i.test(text) : start > 0) ? text.slice(0, start < 0 ? undefined : start + 1) : '';
      const m = atex.match(/(?:^|[^A-Z])(I{1,2})\s*((?:M\s*[12]|[123()/\s])+)\s*(GD|G|D)?(?![A-Z])/i);
      if (m) {
        const kinds = (m[3] || (m[1].length < 2 ? 'M' : '')).toUpperCase(),
          own = m[2].replace(/\(.*?\)/g, '').match(/[123]/g) || [],
          far = m[2].match(/\(\s*M?\s*([123])\s*\)/i)?.[1];
        const where = (n) =>
          [...kinds]
            .map((k) => ZONES[k][n - 1])
            .filter(Boolean)
            .join(', ');
        parts.push([
          `${m[1].toUpperCase()} ${m[2].replace(/\s+/g, '').toUpperCase()}${m[3] ? ' ' + kinds : ''}`,
          'ATEX',
          `Категория ${[...own, far].filter(Boolean).join(', ')}`,
          [own.length && where(own[0]), far && `цепи в скобках: ${where(far)}`].filter(Boolean).join('; '),
        ]);
      }
      if (atex) text = text.slice(start < 0 ? text.length : start);
      const words = text
        .replace(/([[\]()])/g, ' $1 ')
        .replace(/°\s*C/gi, '°C')
        .replace(/(\d)\s+°C/g, '$1°C')
        .replace(/\bT\s+(?=\d)/gi, 'T')
        .replace(/\bop\s+(is|pr|sh)\b/gi, 'op_$1')
        .split(/[\s,;]+/)
        .filter(Boolean);
      let far = false,
        group = false;
      words.forEach((w, i) => {
        const up = w.toUpperCase(),
          put = (name, text, more) => parts.push([far ? `[${name}]` : name, , text, more]);
        let q;
        if (/^[[\]()]$/.test(w)) far = /[[(]/.test(w);
        else if (/^(EX|AEX|EEX)$/.test(up)) {
          group = false;
          if (!parts.some((p) => p[0] === w && !p[1]))
            put(
              up === 'EX' ? 'Ex' : up === 'EEX' ? 'EEx' : 'AEx',
              {
                EX: 'Взрывозащита по IEC 60079 или ISO 80079',
                EEX: 'Старый европейский знак, до перехода на IEC',
                AEX: 'Взрывозащита США по зонам, NEC',
              }[up],
            );
        } else if ((q = up.match(/^(III[ABC]?|II[ABC]?|I)(\+H2)?$/))) {
          group = true;
          groups.push([q[1], !!q[2], far]);
          put(up, GROUP[q[1]][0] + (q[2] ? ' и водород' : ''));
        } else if ((q = up.match(/^T([1-6])(?:(?:\.+|…|-|\/)T([1-6]))?$/))) {
          const [a, b] = [q[1], q[2]].filter(Boolean).map((n) => LIMIT[n - 1]);
          heat.push(b ? `${Math.min(a, b)}–${Math.max(a, b)} °C, зависит от условий в сертификате` : `до ${a} °C`);
          put(up, 'Температурный класс', b ? `поверхность не горячее ${a} и ${b} °C` : `поверхность не горячее ${a} °C`);
        } else if ((q = up.match(/^T(\d{2,3})(°?C)?$/)) && !(!q[2] && /^\d+°?C$/i.test(words[i + 1]))) {
          heat.push(`до ${+q[1]} °C`);
          put(`T${q[1]}`, `Поверхность не горячее ${+q[1]} °C`);
        } else if (q) put(`T${q[1]}`, `Слой пыли ${+q[1]} мм`);
        else if ((q = up.match(/^(\d{2,3})°?C$/)) && /^T\d{2,3}$/i.test(words[i - 1])) {
          heat.push(`до ${+q[1]} °C`);
          put(`${q[1]}`, `Поверхность под этим слоем не горячее ${+q[1]} °C`);
        } else if (
          (q = up.match(/^([GDM])([ABC])(?:\/([GD])([ABC]))?$/)) &&
          !(q[1] === 'M' && q[2] === 'C') &&
          (group || q[1] === 'G' || (/^[DM][abc]$/.test(w) && types.length))
        ) {
          const list = [q[1] + q[2].toLowerCase(), q[3] && q[3] + q[4].toLowerCase()].filter(Boolean);
          for (const l of list) (far ? inner : levels).push(l);
          put(list.join('/'), 'Уровень защиты оборудования, EPL', list.map((l) => ZONES[l[0]][FIRST.indexOf(l[1])]).join('; '));
        } else if (up === 'X') put('X', 'Особые условия применения, они в сертификате');
        else if (up === 'U') put('U', 'Компонент: отдельно не применяется, только в составе оборудования');
        else if ((q = up.match(/^([AB])(2[0-2])$/)) && types.some((t) => t[0] === 'tD'))
          put(up, `Зона ${q[2]}, испытание по методу ${q[1]}`);
        else if (/^IP\d/.test(up)) put(up, 'Степень защиты оболочки');
        else {
          const names = w.split('/').map((t) => NAMES[t.toLowerCase().replace('_', ' ')]),
            list = names.every(Boolean) ? names : split(w);
          if (!list) return unknown.push(w);
          for (const t of list) {
            const [name, iec, level, old] = TYPE[t];
            types.push([t, level, far]);
            put(t, name, `IEC ${iec}${old ? ', старое обозначение' : ''}`);
          }
        }
      });
      if (ambient) parts.push(['Ta', , `Температура среды от ${ambient[0]} до ${ambient[1]} °C`]);

      /* Where it may stand. Without EPL and category the lowest level of protection decides */
      const about = [],
        dust = groups.some(([g]) => g.startsWith('III')),
        ownTypes = types.filter((t) => !t[2]),
        gas = groups.some(([g]) => g === 'I') ? 'M' : dust ? 'D' : 'G';
      const zone = (l) => ZONES[l[0]][FIRST.indexOf(l[1])],
        lowest = (list) => {
          const known = list.map((t) => t[1]).filter(Boolean);
          return known.length ? gas + known.sort().at(-1) : null;
        };
      const wall = levels.length === 2 && words.some((w) => /^[GD][abc]\/[GD][abc]$/i.test(w));
      const own = levels.length ? levels : ownTypes.length ? [lowest(ownTypes)].filter(Boolean) : [];
      if (wall) about.push(['Где ставить', 'на границе зон: ' + levels.map(zone).join(' и ')]);
      else if (own.length) about.push(['Где ставить', [...new Set(own.map(zone).filter(Boolean))].join('; ')]);
      else if (types.length && !ownTypes.length) about.push(['Где ставить', 'вне взрывоопасной зоны']);
      const outside = inner.length ? inner : types.length > ownTypes.length ? [lowest(types.filter((t) => t[2]))].filter(Boolean) : [];
      if (outside.length) about.push(['Цепи в скобках', [...new Set(outside.map(zone).filter(Boolean))].join('; ')]);
      if (groups.length)
        about.push([
          'Среда',
          [
            ...new Set(
              (groups.some((g) => !g[2]) ? groups.filter((g) => !g[2]) : groups).map(([g, h]) => GROUP[g][1] + (h ? ' и водород' : '')),
            ),
          ].join('; '),
        ]);
      if (heat.length) about.push(['Поверхность', heat.join('; ')]);
      return { parts, about, unknown };
    }
    const row = ([code, tag, text, more]) => app.entry({ code, tag, text, more: more || [] });
    app.readEx = read;
    /* The levels of one type stand in one row */
    const now = {};
    for (const [code, [name, iec, , old]] of Object.entries(TYPE)) if (!old) (now[name] ??= [iec]).push(code);
    $('exTypes').replaceChildren(
      ...Object.entries(now).map(([name, [iec, ...codes]]) => app.entry({ code: codes.join(' '), text: name, more: 'IEC ' + iec })),
    );
    $('exCode').value = 'Ex db eb IIC T4 Gb';
    page(
      'ex',
      { part: 'read' },
      () => {
        const { parts, about, unknown } = read($('exCode').value);
        $('exFacts').innerHTML = facts(about);
        $('exList').replaceChildren(...parts.map(row));
        $('exList').parentNode.classList.toggle('empty', !parts.length);
        $('exSay').textContent = unknown.length ? 'Не разобрано: ' + unknown.join(', ') : '';
      },
      $('exCode'),
    );
  }

  /* ---------- instrument tags, IEC 62424 and ISA-5.1 ---------- */
  {
    const OWN = 'Значение задаёт предприятие';
    /* mod: letters that can make the first one more exact, next: functions, end: limits after a function */
    const STD = {
      iec: {
        first: {
          A: 'Анализ',
          B: 'Пламя',
          D: 'Плотность',
          E: 'Напряжение',
          F: 'Расход',
          G: 'Расстояние, длина, положение',
          H: 'Ручное воздействие',
          I: 'Ток',
          J: 'Электрическая мощность',
          K: 'Время, программа по времени',
          L: 'Уровень',
          M: 'Влажность',
          N: 'Двигатель, электропривод',
          P: 'Давление',
          Q: 'Количество',
          R: 'Излучение',
          S: 'Скорость, обороты, частота',
          T: 'Температура',
          U: 'Управляющая функция по нескольким величинам',
          V: 'Вибрация',
          W: 'Вес, масса, сила',
          X: OWN,
          Y: 'Клапан',
        },
        next: {
          A: 'Сигнализация',
          B: 'Ограничение',
          C: 'Регулирование',
          D: 'Разность',
          F: 'Соотношение',
          H: 'Верхний предел, включено, открыто',
          I: 'Показание',
          L: 'Нижний предел, отключено, закрыто',
          O: 'Индикация состояния, да или нет',
          Q: 'Сумма, интеграл',
          R: 'Регистрация',
          S: 'Переключение, не для безопасности',
          X: OWN,
          Y: 'Вычисление',
          Z: 'Переключение для безопасности',
        },
      },
      isa: {
        first: {
          A: 'Анализ',
          B: 'Пламя, горение',
          C: OWN,
          D: OWN,
          E: 'Напряжение',
          F: 'Расход',
          G: OWN,
          H: 'Ручное воздействие',
          I: 'Ток',
          J: 'Мощность',
          K: 'Время, программа по времени',
          L: 'Уровень',
          M: OWN,
          N: OWN,
          O: OWN,
          P: 'Давление, вакуум',
          Q: 'Количество',
          R: 'Излучение',
          S: 'Скорость, частота',
          T: 'Температура',
          U: 'Несколько величин',
          V: 'Вибрация',
          W: 'Вес, сила',
          X: 'Прочее, поясняют на схеме',
          Y: 'Событие, состояние',
          Z: 'Положение, размер',
        },
        mod: {
          D: 'Разность',
          F: 'Соотношение',
          J: 'Обегание точек',
          K: 'Скорость изменения',
          M: 'Мгновенное значение',
          Q: 'Сумма, интеграл',
          S: 'Предохранительное устройство: PSV, PSE',
          Z: 'Система безопасности SIS',
        },
        next: {
          A: 'Сигнализация',
          B: OWN,
          C: 'Регулирование',
          E: 'Чувствительный элемент',
          G: 'Смотровое стекло',
          H: 'Верхний предел',
          I: 'Показание',
          K: 'Станция управления',
          L: 'Нижний предел, сразу после первой буквы лампа',
          M: 'Средний предел',
          N: OWN,
          O: 'Диафрагма, дроссель',
          P: 'Точка для проверки',
          R: 'Регистрация',
          S: 'Контакт, переключение',
          T: 'Датчик с передачей сигнала',
          U: 'Несколько функций',
          V: 'Клапан, заслонка',
          W: 'Гильза',
          X: 'Прочее, поясняют на схеме',
          Y: 'Реле, вычисление, преобразование',
          Z: 'Привод',
        },
      },
    };
    const NAME = { iec: 'IEC 62424', isa: 'ISA-5.1' },
      LIMIT = { HH: 'Верхний предел, вторая ступень', LL: 'Нижний предел, вторая ступень' };
    /* A letter after the first one makes it more exact: some always, some only when a function follows */
    const exact = (first, c, after) =>
      'DFQ'.includes(c) ||
      ('JKM'.includes(c) && after) ||
      (c === 'S' && /^[VE]$/.test(after)) ||
      (c === 'Z' && after && !'VZ'.includes(first));
    const row = (code, text, more = []) => app.entry({ code, text, more });
    const rows = (list) => Object.entries(list).map(([c, t]) => row(c, t));

    /* 10-PIRC-1, PIRC 304.C, FT101A: what stands before the letters, the letters, the number. A KKS code has two groups of letters and is not taken */
    function read(typed, std) {
      const m = latin(typed)
        .toUpperCase()
        .trim()
        .match(/^(\d[\d.]*[-_./ ]*)?([A-Z]{1,9})(?:[-_./ ]*(\d+(?:[-_./ ]?(?:\d+|[A-Z](?![A-Z])))*))?$/);
      if (!m) return null;
      const [, before, letters, number] = m,
        { first, mod, next } = STD[std],
        other = std === 'iec' ? 'isa' : 'iec',
        list = [];
      const put = (c, text, there) =>
        list.push(row(c, text || `На этом месте её нет в ${NAME[std]}`, text || !there ? [] : [`${NAME[other]}: ${there}`]));
      if (before) list.push(row(before.replace(/[-_./ ]+$/, ''), 'Установка или участок', ['по правилам предприятия']));
      put(letters[0], first[letters[0]], STD[other].first[letters[0]]);
      const tail = letters.slice(1).match(/HH|LL|./g) || [];
      tail.forEach((c, i) => {
        const after = tail.slice(i + 1).join('');
        if (LIMIT[c]) put(c, LIMIT[c]);
        else if (mod && !i && exact(letters[0], c, after)) put(c, mod[c].split(':')[0]);
        else if (mod && c === 'L') put(c, i ? 'Нижний предел' : 'Лампа');
        else put(c, next[c], STD[other].next[c]);
      });
      if (number) list.push(row(number, 'Номер', ['по правилам предприятия']));
      return list;
    }
    const now = { std: 'iec' };
    $('kpCode').value = 'PIRC-1';
    page(
      'kip',
      now,
      () => {
        const typed = $('kpCode').value,
          list = read(typed, now.std),
          { first, mod, next } = STD[now.std];
        $('kpList').replaceChildren(...(list || []));
        $('kpSay').textContent = list || !typed.trim() ? '' : 'Нужны буквы и номер, например PIRC-1. Коды KKS устроены иначе.';
        $('kpFirst').replaceChildren(...rows(first));
        $('kpMod').replaceChildren(...rows(mod || {}));
        $('kpNext').replaceChildren(...rows(next));
      },
      $('kpCode'),
    );
  }

  /* ---------- IP code, IEC 60529 ---------- */
  {
    const SOLID = [
      ['Защиты нет'],
      ['Предметы от 50 мм', 'от касания тыльной стороной руки'],
      ['Предметы от 12,5 мм', 'от касания пальцем'],
      ['Предметы от 2,5 мм', 'от касания инструментом'],
      ['Предметы от 1 мм', 'от касания проволокой'],
      ['Пыль проникает, но работе не мешает', 'от касания проволокой'],
      ['Пыль не проникает', 'от касания проволокой'],
    ];
    const WATER = [
      ['Защиты нет'],
      ['Капли, падающие вертикально'],
      ['Капли при наклоне корпуса до 15°'],
      ['Дождь под углом до 60° от вертикали'],
      ['Брызги со всех сторон'],
      ['Струи со всех сторон'],
      ['Сильные струи со всех сторон'],
      ['Временное погружение'],
      ['Длительное погружение', 'условия называет изготовитель, они тяжелее, чем для цифры 7'],
      ['Горячая струя под высоким давлением'],
    ];
    const MORE = {
      A: ['Не коснуться тыльной стороной руки'],
      B: ['Не коснуться пальцем'],
      C: ['Не коснуться инструментом'],
      D: ['Не коснуться проволокой'],
      H: ['Высоковольтный аппарат'],
      M: ['Испытан на воду в движении'],
      S: ['Испытан на воду неподвижным'],
      W: ['Для указанных погодных условий'],
    };
    const row = (tag, code, [text, more]) => app.entry({ code: String(code), tag, text, more: more || [] });
    $('ipSolid').replaceChildren(...SOLID.map((r, i) => row('', i, r)));
    $('ipWater').replaceChildren(...WATER.map((r, i) => row('', i, r)));
    $('ipMore').replaceChildren(...Object.entries(MORE).map(([c, r]) => row('', c, r)));

    /* IP65, 65, IPX7, IP2X, IP23CS, IP65/67. null: not a code of the standard */
    function read(typed) {
      const list = latin(typed).toUpperCase().replace(/\s/g, '').split('/').filter(Boolean);
      return list.map((t) => t.match(/^(?:IP)?([0-6X])([0-9X])([ABCD]?)(H?M?S?W?)$/)?.slice(1));
    }
    $('ipCode').value = 'IP65';
    page(
      'ip',
      {},
      () => {
        const typed = $('ipCode').value,
          codes = read(typed),
          good = codes.filter(Boolean),
          seen = new Set();
        const rows = good.flatMap(([a, b, c, d]) => [
          ['Первая цифра', a, a === 'X' ? ['Не указана'] : SOLID[a]],
          ['Вторая цифра', b, b === 'X' ? ['Не указана'] : WATER[b]],
          ...[...(c + d)].map((x) => ['Буква', x, MORE[x]]),
        ]);
        $('ipList').replaceChildren(
          ...rows.filter(([t, c]) => !(good.length > 1 && c === 'X') && !seen.has(t + c) && seen.add(t + c)).map((r) => row(...r)),
        );
        const water = good.map((c) => c[1]),
          dive = water.some((w) => w > 6);
        $('ipSay').textContent = /k\s*$/i.test(latin(typed))
          ? 'Буквы K в IEC 60529 нет, стойкость к горячей струе обозначают IP69.'
          : good.length < codes.length
            ? 'Такого кода в IEC 60529 нет.'
            : dive && !water.some((w) => w === '5' || w === '6')
              ? 'Защиту от струй 5 и 6 эта цифра не означает, её указывают отдельно: IP66/IP67.'
              : '';
      },
      $('ipCode'),
    );
  }
}
