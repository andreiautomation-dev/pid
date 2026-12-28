/* Networks: the diagnostic bytes of a PROFIBUS slave in words, the rules of PROFINET names, the watchdog against MRP, Modbus, ports of a CPU.
   The bytes are from "ET 200M Operating Instructions", 9.1.3; the names of the bits are those of STEP 7 */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-nets',
    app = window.pidApp,
    { toNum } = window.pidTune,
    { bytesOf, hex } = app,
    now = { part: 'dp', area: '4' },
    START = { ntDp: '', ntName: '', ntUpd: '2', ntMiss: '3', mbNum: '40001', mbAddr: '0', mbR1: '16#41C8', mbR2: '0' };

  /* ---------- PROFIBUS ---------- */
  /* Station status 1 to 3, [bit, name, meaning, what to do, own]: "own" are the bits that are seen while all is well */
  const STATION = [
    [0, 'StationNonExistent', 'Slave не отвечает на шине.', 'Проверьте адрес, разъём, питание, повторитель.'],
    [1, 'StationNotReady', 'Slave не готов к обмену.', 'Подождите, пока он запустится.'],
    [2, 'SlaveConfigCheckFault', 'Конфигурация в проекте не совпала со slave.', 'Сверьте тип станции и модули.'],
    [3, 'ExtDiagMessage', 'Есть подробная диагностика.', 'Смотрите байты с 6.'],
    [4, 'ServiceNotSupported', 'Slave не поддерживает эту функцию.', 'Проверьте проект: SYNC, FREEZE.'],
    [5, 'InvalidSlaveResponse', 'Мастер не понял ответ slave.', 'Проверьте шину.'],
    [6, 'ParameterFault', 'Slave не принял параметры.', 'Сверьте тип станции и параметры.'],
    [7, 'MasterLock', 'Параметры slave загрузил другой мастер.', 'Его адрес в байте 3. Если байты читает программатор, бит всегда 1.'],
    [8, 'ParameterRequest', 'Slave ждёт новых параметров.'],
    [9, 'StaticDiag', 'Slave запускается, данные пока не передаёт.'],
    [10, 'StatusFromSlave', 'Байты прочитаны из slave.', '', 'own'],
    [11, 'WatchdogOn', 'Контроль связи включён.', '', 'own'],
    [12, 'FreezeMode', 'Принята команда FREEZE: входы заморожены.', '', 'own'],
    [13, 'SyncMode', 'Принята команда SYNC: выходы меняются по команде.', '', 'own'],
    [15, 'SlaveDeactivated', 'Slave отключён, мастер его не опрашивает.'],
    [23, 'ExtDataOverflow', 'Сообщений больше, чем помещается в диагностику.'],
  ];
  const TYPE = { 0x801d: 'IM 153, IM 153-1', 0x801e: 'IM 153-2', 0x8071: 'IM 153-2 FO' };
  /* Error types of a channel, tables 9-8 and 9-9 */
  const FAULT = {
    1: ['короткое замыкание', 'Проверьте провода датчика или выхода.'],
    2: ['напряжение питания ниже допуска', 'Проверьте питание.'],
    3: ['напряжение питания выше допуска', 'Проверьте питание.'],
    4: ['перегрузка выхода', 'Сверьте нагрузку с модулем.'],
    5: ['перегрев выхода', 'Сверьте нагрузку с модулем.'],
    6: ['обрыв провода', 'Проверьте провода датчика или нагрузки.'],
    7: ['значение выше диапазона', 'Сверьте датчик и диапазон модуля.'],
    8: ['значение ниже диапазона', 'Сверьте датчик и диапазон модуля.'],
    9: ['неисправность', 'Проверьте питание нагрузки и датчика, экран. Если они в порядке, замените модуль.'],
    16: ['ошибка параметров', 'Проверьте параметры модуля и калибровку.'],
    17: ['нет напряжения датчика или нагрузки', 'Проверьте внешнее питание модуля.'],
    18: ['перегорел предохранитель', 'Замените предохранитель.'],
    19: ['ошибка связи PROFIsafe', 'Проверьте путь связи с F-CPU.'],
    20: ['ошибка заземления', 'Проверьте провод M и разность потенциалов.'],
    21: ['ошибка опорного канала', 'Замените модуль с опорным каналом.'],
    22: ['потеряно hardware interrupt', 'Прерывания приходят чаще, чем обрабатываются.'],
    23: ['предупреждение: близко к пределу', 'Например, скорость или ток нагрузки.'],
    24: ['отключение', 'Устраните причину и квитируйте.'],
    25: ['безопасное отключение', 'Устраните причину отключения.'],
    26: ['внешняя ошибка', 'Проверьте датчик, исполнительный механизм и провода.'],
    27: ['неясная ошибка'],
  };
  /* Data record 0 of a diagnostic interrupt, figure 9-9: bits of its four bytes */
  const RECORD = {
    0: 'модуль неисправен',
    1: 'внутренняя ошибка',
    2: 'внешняя ошибка',
    3: 'ошибка канала',
    4: 'нет внешнего питания',
    5: 'нет фронтштекера',
    6: 'модуль не параметрирован',
    7: 'неверные параметры',
    16: 'нет или не тот модуль диапазона, модуль памяти',
    17: 'нарушена связь',
    18: 'модуль в STOP',
    19: 'сработал контроль цикла',
    20: 'нет внутреннего питания',
    21: 'разряжена батарея',
    22: 'отказ буферного питания',
    24: 'отказ стойки',
    25: 'отказ процессора',
    26: 'ошибка EPROM',
    27: 'ошибка RAM',
    28: 'ошибка АЦП или ЦАП',
    29: 'перегорел предохранитель',
    30: 'потеряно hardware interrupt',
  };
  const REDUNDANT = [
    'отключён',
    'включён',
    'неисправен',
    'в обмене данными',
    'master state CLEAR',
    'скорость шины найдена',
    'идёт удержание выходов',
  ];
  const MODULE = ['', 'неисправен', 'не тот модуль', 'модуля нет'];
  const INTERRUPT = { 1: 'Diagnostic interrupt', 2: 'Hardware interrupt', 3: 'Модуль вынут', 4: 'Модуль вставлен' };
  const SIDE = { 1: 'вход', 2: 'выход', 3: 'вход и выход' };

  const bits = (bytes, names) =>
    bytes.flatMap((b, i) => [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => (b >> k) & 1 && names[8 * i + k]).map((k) => names[8 * i + k]));

  const stationRow = ([bit, tag, text, more, own]) => ({ code: `${bit >> 3}.${bit % 8}`, tag, text, more, bad: !own });
  function decode(b) {
    const out = STATION.filter(([bit]) => (b[bit >> 3] >> (bit % 8)) & 1).map(stationRow);
    const add = (from, to, text, more, bad = true) => out.push({ code: from === to ? `${from}` : `${from}–${to}`, text, more, bad });
    if (b.length > 3) add(3, 3, b[3] === 255 ? 'Ни один мастер slave не параметрировал.' : `Адрес мастера: ${b[3]}`, '', b[3] === 255);
    if (b.length > 5) {
      const id = 256 * b[4] + b[5];
      add(4, 5, `Тип slave: ${hex(b[4])}${hex(b[5])}${TYPE[id] ? ', ' + TYPE[id] : ''}`, '', false);
    }
    /* Blocks: the two high bits of the first byte tell the kind, the others the length */
    for (let i = 6; i < b.length;) {
      const kind = b[i] >> 6,
        size = kind === 2 ? 3 : kind === 3 ? 1 : b[i] & 63,
        end = i + size - 1,
        x = b.slice(i, end + 1);
      if (!size || end >= b.length) {
        add(i, b.length - 1, 'Блок не полный: байтов меньше, чем указано в его начале.');
        break;
      }
      if (kind === 1) {
        const slots = x.slice(1).flatMap((v, j) => [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => (v >> k) & 1).map((k) => 8 * j + k + 1));
        if (slots.length) add(i, end, `Ошибка в слотах: ${slots.join(', ')}`, 'Модуль вынут, не тот, недоступен или сообщает об ошибке.');
        else add(i, end, 'По модулям ошибок нет.', '', false);
      } else if (kind === 2) {
        const [name, more] = FAULT[x[2] & 31] || [`код ошибки ${x[2] & 31}`];
        add(i, end, `Слот ${(x[0] & 63) + 1}, канал ${x[1] & 63}${SIDE[x[1] >> 6] ? ', ' + SIDE[x[1] >> 6] : ''}: ${name}`, more);
      } else if (kind === 0 && x[1] === 0x82) {
        const states = x.slice(4).flatMap((v, j) => [0, 1, 2, 3].map((k) => [4 * j + k + 1, (v >> (2 * k)) & 3]));
        const wrong = states.filter(([, s]) => s);
        if (wrong.length)
          add(i, end, wrong.map(([slot, s]) => `Слот ${slot}: ${MODULE[s]}`).join('. '), 'Данные этих модулей недействительны.');
        else add(i, end, 'Состояние модулей: все исправны.', '', false);
      } else if (kind === 0 && (x[1] === 0x9e || x[1] === 0x9f) && size > 7) {
        const im = (v) => bits([v], REDUNDANT).join(', ') || 'нет данных';
        const from = x[7] & 1 ? 'левый' : 'правый';
        add(i, end, `IM 153-2 (${from}): ${im(x[5])}`, `Второй IM 153-2: ${im(x[6])}`, !!((x[5] | x[6]) & 4));
      } else if (kind === 0 && INTERRUPT[x[1]] && size > 3) {
        const gone = x[1] === 1 && (x[3] & 3) === 2,
          cause = x[1] === 1 ? bits(x.slice(4, 8), RECORD).join(', ') : '';
        add(i, end, `${INTERRUPT[x[1]]}, слот ${x[2]}${gone ? ': ошибка ушла' : ''}`, cause && 'Причина: ' + cause, x[1] === 1 && !gone);
      } else if (kind < 3) add(i, end, `Данные изготовителя: ${x.slice(1).map(hex).join(' ')}`, 'Смотрите документацию устройства.', false);
      i = end + 1;
    }
    return out;
  }
  function slave() {
    const typed = $('ntDp').value,
      b = bytesOf(typed),
      wrong = typed.trim() && (!b || b.length < 6);
    if (wrong) $('ntDp').setAttribute('aria-invalid', 'true');
    else $('ntDp').removeAttribute('aria-invalid');
    const rows = b?.length ? decode(b) : STATION.map(stationRow);
    app.pill(
      'ntDp',
      !typed.trim()
        ? undefined
        : !b
          ? ['bad', 'Не HEX', 'Нужны цифры 0–9 и буквы A–F.']
          : b.length < 6
            ? ['warn', 'Мало байтов', `Введено ${b.length}, нужно не меньше 6.`]
            : rows.some((r) => r.bad)
              ? ['bad', 'Есть ошибка', '']
              : ['good', 'Ошибок нет', ''],
    );
    $('ntDpList').replaceChildren(...rows.map(app.entry));
  }

  /* ---------- PROFINET ---------- */
  /* What breaks the rules of a name (IEC 61158-6-10 as the help of STEP 7 gives them) */
  function faultsOf(name) {
    const out = [],
      parts = name.split('.');
    if (/\p{Lu}/u.test(name)) out.push('заглавные буквы');
    if (/\p{Script=Cyrillic}/u.test(name)) out.push('русские буквы');
    if (/_/.test(name)) out.push('подчёркивание');
    if (/\s/.test(name)) out.push('пробел');
    if (/[^\w\p{Script=Cyrillic}.\s-]/u.test(name)) out.push('другие символы');
    if (/^\d/.test(name)) out.push('начинается с цифры');
    if (/(^|\.)-|-(\.|$)/.test(name)) out.push('дефис с краю');
    if (parts.some((p) => !p)) out.push('пусто между точками');
    if (name.length > 240) out.push(`длина ${name.length}`);
    if (parts.some((p) => p.length > 63)) out.push('часть длиннее 63');
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) out.push('похоже на IP-адрес');
    if (/^port-\d{3}(-\d{5})?/.test(name)) out.push('начало port-');
    return out;
  }
  function name() {
    const n = $('ntName').value.trim(),
      wrong = faultsOf(n);
    app.pill('ntName', !n ? undefined : wrong.length ? ['bad', 'Не подходит', wrong.join(', ')] : ['good', 'Подходит', '']);
  }
  /* A ring needs up to 200 ms to close, and a watchdog is at most 1.92 s */
  function watchdog() {
    const upd = toNum($('ntUpd').value),
      miss = toNum($('ntMiss').value),
      okUpd = upd > 0 && upd <= 512,
      okMiss = Number.isInteger(miss) && miss > 0 && miss < 256,
      t = +(upd * miss).toFixed(3);
    for (const [id, good] of [
      ['ntUpd', okUpd],
      ['ntMiss', okMiss],
    ])
      if (good) $(id).removeAttribute('aria-invalid');
      else $(id).setAttribute('aria-invalid', 'true');
    $('ntWd').textContent = okUpd && okMiss ? String(t).replace('.', app.dec) : '—';
    const need = okUpd ? Math.floor(200 / upd + 1e-9) + 1 : NaN;
    $('ntMrp').textContent = need < 256 ? String(need) : '—';
    app.pill(
      'ntWd',
      !okUpd || !okMiss
        ? undefined
        : t > 1920
          ? ['bad', 'Много', 'Watchdog не может быть больше 1920 мс.']
          : t > 200
            ? ['good', 'Для MRP хватает', 'Обрыв кольца не прервёт обмен.']
            : ['warn', 'Для MRP мало', need < 256 ? 'В кольце нужно больше 200 мс.' : 'Увеличьте время обновления: циклов не больше 255.'],
    );
  }

  /* ---------- Modbus: "MODBUS Application Protocol Specification V1.1b3", the numbers and modes are those of MB_CLIENT ---------- */
  /* Areas by the first digit of a number. A number counts from 1 up to "last", the address in a request from 0 */
  const AREA = {
    0: { last: 9999, modes: ['101', '105', '115'], read: 'функция 01, до 2000 битов', write: 'функция 05 один бит, 15 до 1968 битов' },
    1: { last: 9999, modes: ['102'], read: 'функция 02, до 2000 битов', write: 'нет' },
    3: { last: 9999, modes: ['104'], read: 'функция 04, до 125 регистров', write: 'нет' },
    4: {
      last: 65535,
      modes: ['103', '106', '116'],
      read: 'функция 03, до 125 регистров',
      write: 'функция 06 один регистр, 16 до 123 регистров',
    },
  };
  /* 40001 and 400001 are both the first holding register */
  function placeOf(typed) {
    const n = /^\d{1,6}$/.test(typed) ? +typed : 0;
    if (n > 400000 && n <= 465535) return ['4', n - 400001];
    return n % 10000 && AREA[Math.floor(n / 10000)] ? [String(Math.floor(n / 10000)), (n % 10000) - 1] : null;
  }
  const numberOf = (area, addr) =>
    addr < 9999 ? area + String(addr + 1).padStart(4, '0') : addr < AREA[area].last ? String(400001 + addr) : '';
  /* 16 bits: decimal, as INT with a minus, hexadecimal with 16# or 0x or by its letters; NaN where it is nothing of these */
  function word(typed) {
    const s = app.clean(typed),
      n = /^-?\d+$/.test(s) ? +s : /^(W?#?16#|0X)?[\dA-F]+$/.test(s) ? parseInt(s.replace(/^(W?#?16#|0X)/, ''), 16) : NaN;
    return n >= -32768 && n <= 65535 ? n & 0xffff : NaN;
  }
  const mark = (id, good) => (good ? $(id).removeAttribute('aria-invalid') : $(id).setAttribute('aria-invalid', 'true'));
  function register(e) {
    const byNumber = e?.target?.id === 'mbNum',
      place = byNumber && placeOf($('mbNum').value.trim());
    if (place) now.area = place[0];
    if (byNumber) $('mbAddr').value = place ? place[1] : '';
    const addr = app.clean($('mbAddr').value).startsWith('-') ? NaN : word($('mbAddr').value),
      good = !isNaN(addr),
      { modes, read, write } = AREA[now.area],
      number = good ? numberOf(now.area, addr) : '';
    if (!byNumber) $('mbNum').value = number;
    mark('mbNum', !byNumber || place);
    mark('mbAddr', byNumber || good);
    const client = (at, modes) =>
      `MB_DATA_ADDR ${at}, MB_MODE ${modes[0]} чтение` + (modes[1] ? `, ${modes.slice(1).join(', ')} запись` : '');
    const rows = [
      ['Чтение', read],
      ['Запись', write],
      ['Адрес, HEX', good && '16#' + addr.toString(16).toUpperCase().padStart(4, '0')],
      ['MB_CLIENT', number && client(+number, modes[1] ? ['0', '1'] : ['0'])],
      [number ? 'или' : 'MB_CLIENT', good && client(addr, modes)],
    ];
    $('mbFacts').replaceChildren(
      ...rows
        .filter(([, text]) => text)
        .flatMap(([name, text]) => [
          Object.assign(document.createElement('dt'), { textContent: name }),
          Object.assign(document.createElement('dd'), { textContent: text }),
        ]),
    );
  }
  /* The bytes of the two registers in the four orders of the devices, what S7 needs to do with them */
  const ORDER = [
    ['AB CD', [0, 1, 2, 3], 'Порядок S7, менять ничего не нужно.'],
    ['CD AB', [2, 3, 0, 1], 'Поменять регистры местами: ROL для DWORD на 16.'],
    ['BA DC', [1, 0, 3, 2], 'Поменять байты в каждом регистре: SWAP для WORD.'],
    ['DC BA', [3, 2, 1, 0], 'Поменять все байты: SWAP для DWORD.'],
  ];
  function real() {
    const r = ['mbR1', 'mbR2'].map((id) => word($(id).value));
    r.forEach((n, i) => mark(['mbR1', 'mbR2'][i], !isNaN(n)));
    const b = r.flatMap((n) => [n >> 8, n & 255]);
    $('mbReal').replaceChildren(
      ...ORDER.map(([code, order, more]) => {
        const n = order.reduce((sum, i) => sum * 256 + b[i], 0);
        return app.entry({ code, text: r.some(isNaN) ? '—' : (app.showReal(n) ?? 'не число'), more });
      }),
    );
  }
  const FUNC = [
    ['01', 'Read Coils', 'Чтение выходных битов, до 2000.'],
    ['02', 'Read Discrete Inputs', 'Чтение входных битов, до 2000.'],
    ['03', 'Read Holding Registers', 'Чтение holding registers, до 125.'],
    ['04', 'Read Input Registers', 'Чтение input registers, до 125.'],
    ['05', 'Write Single Coil', 'Запись одного бита: 16#FF00 включить, 16#0000 выключить.'],
    ['06', 'Write Single Register', 'Запись одного регистра.'],
    ['15', 'Write Multiple Coils', 'Запись нескольких битов, до 1968.', '16#0F'],
    ['16', 'Write Multiple Registers', 'Запись нескольких регистров, до 123.', '16#10'],
    ['23', 'Read/Write Multiple Registers', 'Запись до 121 регистра и чтение до 125 одним запросом.', '16#17'],
  ];
  $('mbFunc').replaceChildren(...FUNC.map(([code, tag, text, sub]) => app.entry({ code, tag, text, sub })));
  const EXC = [
    ['01', 'Illegal function', 'Устройство не знает эту функцию.', 'Например, запись там, где есть только чтение, или 04 вместо 03.'],
    [
      '02',
      'Illegal data address',
      'Нет такого адреса.',
      'Проверьте сдвиг на 1 и длину: последний регистр запроса тоже должен существовать.',
    ],
    ['03', 'Illegal data value', 'Запрос составлен неверно, например неверная длина.', 'Значение для записи этот код не оценивает.'],
    ['04', 'Server device failure', 'Отказ устройства при выполнении запроса.'],
    ['05', 'Acknowledge', 'Запрос принят, выполнение займёт много времени.'],
    ['06', 'Server device busy', 'Устройство занято, повторите запрос позже.'],
    ['08', 'Memory parity error', 'Ошибка чётности в памяти устройства.'],
    ['0A', 'Gateway path unavailable', 'Шлюз не нашёл путь к устройству.', 'Чаще всего он неверно настроен или перегружен.'],
    ['0B', 'Gateway target device failed to respond', 'Устройство за шлюзом не ответило.', 'Чаще всего его нет в сети.'],
  ];
  $('mbExc').replaceChildren(...EXC.map(([code, tag, text, more]) => app.entry({ code, tag, text, more })));

  /* ---------- ports of an S7-1500 CPU: "Communication", table 6-3 ---------- */
  const PORTS = [
    ['102', 'TCP', 'TIA Portal и HMI по протоколу S7', 'Включён всегда.'],
    ['102', 'TCP', 'PUT и GET', 'Выключен, включается в свойствах CPU.'],
    ['443', 'TCP', 'Web server, HTTPS', 'Выключен, включается в свойствах CPU.'],
    ['80', 'TCP', 'Web server, HTTP', 'Выключен, включается в свойствах CPU.'],
    ['502', 'TCP', 'Modbus TCP', 'Выключен, открывают MB_SERVER и MB_CLIENT.'],
    ['4840', 'TCP', 'OPC UA', 'Выключен, включается в свойствах CPU.'],
    ['2000–5000', 'TCP, UDP', 'TSEND, TRCV и другие, рекомендованный диапазон', 'Открывает программа или проект.'],
    ['34964', 'UDP', 'PROFINET, поиск и соединение', 'Включён всегда, с версии V4.2 только вместе с PROFINET IO.'],
    ['49152–65535', 'TCP, UDP', 'Порты, которые CPU выбирает сам', 'Для соединений, где свой порт не задан.'],
    ['161', 'UDP', 'SNMP', 'С версии V3.0 выключен, раньше включён.'],
    ['123', 'UDP', 'NTP, порт сервера', 'Выключен, включается в свойствах CPU.'],
    ['53', 'UDP', 'DNS, порт сервера', 'Выключен, включается в свойствах CPU.'],
    ['67, 68', 'UDP', 'DHCP, порты сервера и CPU', 'Выключен, включается в свойствах CPU.'],
    ['25, 465, 587', 'TCP', 'Почта, порты сервера: открытый, TLS, STARTTLS', 'Открывает TMAIL_C.'],
    ['6514, 514', 'TCP, UDP', 'Syslog, порты сервера: TLS и открытый', 'Выключен, включается в свойствах CPU.'],
  ];
  $('ntPorts').replaceChildren(...PORTS.map(([code, tag, text, more]) => app.entry({ code, tag, text, more })));

  function render(e) {
    register(e);
    real();
    app.choose('nets', now);
    slave();
    name();
    watchdog();
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...now, v: Object.fromEntries(Object.keys(START).map((id) => [id, $(id).value])) }));
    } catch (e) {}
  }
  $('nets').addEventListener('input', render);
  app.choices('nets', now, render);
  for (const id in START) $(id).value = START[id];
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('nets', now, d);
    for (const id in START) if (typeof d.v[id] === 'string') $(id).value = d.v[id];
  } catch (e) {}
  render();
}
