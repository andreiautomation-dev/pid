/* Error codes: a group and its table from ERRORS, what is typed (a code, a sum of bits or a word) leaves only the rows that fit */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-codes',
    app = window.pidApp,
    now = { part: 'net', set: 's7' },
    button = (set) => document.querySelector(`#codes [data-set="${set}"]`),
    partOf = (set) => button(set).closest('[data-for]').dataset.for.split('=')[1],
    last = {}; /* the group that was open in each part */
  const hex = (n, digits) => n.toString(16).toUpperCase().padStart(digits, '0');
  /* The groups where a row is one bit and a value is a sum of them, with the digits of a value */
  const BITS = { pide: 8, pidw: 8, diag: 2 },
    PREFIX = /^((D?W|B)?#?16#|0X)/;

  /* Every code of a row on its own: a range and a list are taken apart */
  const TABLE = {};
  for (const set in ERRORS)
    TABLE[set] = ERRORS[set].map(([code, tag, text, check]) => ({
      code,
      tag,
      text,
      check,
      bit: parseInt(code.replace('_', ''), 16),
      words: norm([code, tag, text, check].join(' ')),
      all: code.split(', ').flatMap((c) => {
        const [a, b] = c.split('–').map((x) => parseInt(x, 16));
        if (b) return Array.from({ length: b - a + 1 }, (_, i) => hex(a + i, 4));
        return set === 's7' && c.length < 4 ? hex(+c, 4) : c;
      }),
    }));
  function norm(s) {
    return s.toLowerCase().replaceAll('ё', 'е');
  }

  /* What is typed as hexadecimal digits: 80C8, 16#80C8, W#16#80C8, 16#02:80C8, the decimal −32568 and 32968.
     Of a double word (STATUS of RDREC: DE80_B000) the two middle bytes are the code */
  function digits(typed) {
    const s = app.clean(typed).replace(/^.*:/, ''),
      h = s.replace(PREFIX, '');
    if (/^[FAN]\d{5}$/.test(s)) return s; /* a drive */
    if (s[0] === '-' && s.length < 6) return ''; /* not all typed yet */
    const decimal = s === h && /^(-\d+|\d{5}|\d{9,10})$/.test(s),
      long = decimal && (s.length > 6 || +s < -32768);
    const d = decimal ? hex(long ? s >>> 0 : s & 0xffff, long ? 8 : 4) : h;
    return d.length > 4 || /^(DE|DF|C0)/.test(d) ? d.slice(2, 6) : d;
  }
  /* A sum of bits. A panel may show it as a decimal number: 2048 is one bit, 16#2048 would be three */
  function sum(typed) {
    const s = app.clean(typed),
      h = s.replace(PREFIX, ''),
      ones = (n) => n.toString(2).replaceAll('0', '').length;
    if (!/^[\dA-F]{1,8}$/.test(h)) return null;
    const n = parseInt(h, 16);
    return s === h && !typed.includes('_') && /^\d+$/.test(h) && ones(+h) < ones(n) ? +h : n;
  }
  /* The second digit of a common code is the number of a parameter, and that is never 0 */
  const fits = (code, d) =>
    d.length < 5 && [...d].every((c, i) => c === code[i] || ('xy'.includes(code[i]) && (i === 1 ? /[1-9A-F]/ : /[\dA-F]/).test(c)));
  const FIND = {
    s7(rows, typed, d) {
      const same = rows.filter((r) => r.code === typed.trim());
      return same.length ? same : rows.filter((r) => r.all[0] === d.padStart(4, '0'));
    },
    /* F07011, 07011 and 7011 */
    g120(rows, typed) {
      const [, letter, n] =
        app
          .clean(typed)
          .replace('\u0424', 'F') /* the Russian F */
          .match(/^([FAN]?)(\d{0,5})$/) || [];
      return rows.filter((r) => n != null && r.all.some((c) => c.startsWith(letter) && [n, '0' + n].some((x) => c.startsWith(x, 1))));
    },
    /* 16#4D, 4DH and the decimal 77 or 77D */
    fmod(rows, typed) {
      const s = app
          .clean(typed)
          .replace(PREFIX, '')
          .replace(/^0+(?=.)/, ''),
        same = (c) => rows.filter((r) => r.all.some((x) => x.replace(/^0/, '') === c)),
        full = same(s.replace(/H$/, ''));
      return full.length || !/^\d+D?$/.test(s) ? full : same(hex(parseInt(s), 1));
    },
  };
  function find(set, typed) {
    const rows = TABLE[set],
      d = digits(typed);
    if (!d) return rows;
    let left;
    if (set in BITS) {
      const n = sum(typed);
      left = rows.filter((r) => (n ? r.bit & n : r.bit === n));
    } else {
      left = FIND[set]?.(rows, typed, d) || [];
      if (!left.length && set !== 'g120')
        left = rows.filter((r) => r.all.some((c) => fits(c, set === 'fmod' ? d.replace(/^0+(?=.)/, '') : d)));
      /* WinCC shows a status as a decimal number: 128 is 16#80 */
      if (!left.length && set === 'apl') left = rows.filter((r) => String(r.bit) === typed.trim());
    }
    if (left.length || !/\p{L}{3}|\p{L}{2} /u.test(typed)) return left;
    const words = norm(typed).split(/\s+/);
    return rows.filter((r) => words.every((w) => r.words.includes(w)));
  }

  /* The second digit: the number of the parameter, in the diagnostic buffer an odd one means that the event has come */
  function second(r, d) {
    if (r.code[1] !== 'x' || d.length < 2) return '';
    const n = parseInt(d[1], 16);
    if (now.set !== 'buf') return `Номер параметра: ${n}`;
    return n % 2 ? 'Событие пришло.' : 'Событие ушло.';
  }
  const decimal = (r) => /^[\dA-F, ]+$/.test(r.code) && r.all.map((c) => parseInt(c, 16)).join(', ');
  const SUB = {
    s7: (r) => r.code.length < 4 && '16#' + r.all[0],
    apl: decimal,
    fmod: (r) => r.bit > 9 && decimal(r),
    diag: (r) => '16#' + r.code,
  };
  const row = (r, d) =>
    app.entry({
      code: now.set !== 'diag' ? r.code : r.bit ? `Бит ${Math.log2(r.bit)}` : 'DIAG = 0',
      sub: SUB[now.set]?.(r),
      tag: r.tag,
      text: r.text,
      more: [r.check, second(r, d)],
    });
  /* What the reader has to know about the number: how it was read, which bits no document describes */
  function say(typed, d) {
    if (!d || now.set === 'g120' || now.set === 'fmod') return '';
    const shown = app.clean(typed);
    if (!(now.set in BITS)) return shown.includes(d) || !/^[\dA-F]+$/.test(d) ? '' : '16#' + d;
    const n = sum(typed),
      full = (n) => '16#' + hex(n, BITS[now.set]).replace(/^(.{4})(.{4})$/, '$1_$2'),
      rest = (n & ~TABLE[now.set].reduce((all, r) => all | r.bit, 0)) >>> 0;
    return [n != null && !shown.includes(hex(n, 1)) && full(n), rest && `Нет в документах: ${full(rest)}`].filter(Boolean).join('. ');
  }
  function render() {
    const typed = $('ecCode').value,
      d = digits(typed),
      n = sum(typed),
      rows = find(now.set, typed),
      zero = !rows.length && now.set in BITS && n === 0,
      others =
        rows.length || zero
          ? []
          : Object.keys(TABLE).filter(
              (set) => !(set in BITS && n != null) && (set !== 'g120' || !/^\D?\d{1,4}$/.test(typed.trim())) && find(set, typed).length,
            );
    app.choose('codes', now);
    $('ecSay').textContent = zero
      ? now.set === 'pide'
        ? 'Ошибок нет.'
        : 'Предупреждений нет.'
      : rows.length
        ? say(typed, d)
        : others.length
          ? 'В этой группе этого нет. Есть здесь:'
          : 'В таблицах этого нет.';
    $('ecElse').hidden = !others.length;
    $('ecElse').replaceChildren(
      ...others.map((set) => {
        const b = button(set).cloneNode(true);
        b.removeAttribute('aria-pressed');
        b.addEventListener('click', () => pick(set));
        return b;
      }),
    );
    $('ecCard').hidden = !rows.length;
    $('ecList').classList.toggle('long', BITS[now.set] === 8);
    $('ecList').replaceChildren(...rows.map((r) => row(r, d)));
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...now, code: typed }));
    } catch (e) {}
  }
  function pick(set) {
    now.set = set;
    now.part = partOf(set);
    last[now.part] = set;
    render();
  }

  $('ecCode').addEventListener('input', render);
  app.choices('codes', now, (k) =>
    pick(k === 'set' ? now.set : last[now.part] || document.querySelector(`#codes [data-for="part=${now.part}"] [data-set]`).dataset.set),
  );
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('codes', now, d);
    $('ecCode').value = String(d.code ?? '');
  } catch (e) {}
  pick(now.set);
}
