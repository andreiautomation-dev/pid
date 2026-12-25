/* Error codes: a group and its table from ERRORS, a typed code leaves only the rows that fit */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-codes',
    app = window.pidApp,
    now = { set: 's7' };
  const hex = (n, digits) => n.toString(16).toUpperCase().padStart(digits, '0');

  /* Every code of a row on its own: a range and a list are taken apart */
  const TABLE = {};
  for (const set in ERRORS)
    TABLE[set] = ERRORS[set].map(([code, tag, text, check]) => ({
      code,
      tag,
      text,
      check,
      all: code.split(', ').flatMap((c) => {
        const [a, b] = c.split('–').map((x) => parseInt(x, 16));
        if (b) return Array.from({ length: b - a + 1 }, (_, i) => hex(a + i, 4));
        return set === 's7' && c.length < 4 ? hex(+c, 4) : c;
      }),
    }));

  /* What is typed as hexadecimal digits: 80C8, 16#80C8, W#16#80C8, the decimal −32568 and 32968.
     Of a double word (STATUS of RDREC: DE80_B000) the two middle bytes are the code */
  function digits(typed) {
    const s = app.clean(typed),
      h = s.replace(/^((D?W#)?16#|0X)/, '');
    if (s[0] === '-' && s.length < 6) return ''; /* not all typed yet */
    const decimal = s === h && /^(-\d+|\d{5}|\d{9,10})$/.test(s),
      long = decimal && (s.length > 6 || +s < -32768);
    const d = decimal ? hex(long ? s >>> 0 : s & 0xffff, long ? 8 : 4) : h;
    return d.length > 4 || /^(DE|DF|C0)/.test(d) ? d.slice(2, 6) : d;
  }
  /* The second digit of a common code is the number of a parameter, and that is never 0 */
  const fits = (code, d) =>
    d.length < 5 && [...d].every((c, i) => c === code[i] || ('xy'.includes(code[i]) && (i === 1 ? /[1-9A-F]/ : /[\dA-F]/).test(c)));
  function find(set, typed, d) {
    const rows = TABLE[set];
    if (!d) return rows;
    if (set === 's7') {
      const n = typed.trim(),
        same = rows.filter((r) => r.code === n);
      if (same.length) return same;
      const full = rows.filter((r) => r.all[0] === d.padStart(4, '0'));
      if (full.length) return full;
    }
    const left = rows.filter((r) => r.all.some((c) => fits(c, d)));
    /* WinCC shows a status as a decimal number: 128 is 16#80 */
    return left.length || set !== 'apl' ? left : rows.filter((r) => String(parseInt(r.code, 16)) === typed.trim());
  }

  /* The second digit: the number of the parameter, in the diagnostic buffer an odd one means that the event has come */
  function second(r, d) {
    if (r.code[1] !== 'x' || d.length < 2) return '';
    const n = parseInt(d[1], 16);
    if (now.set !== 'buf') return `Номер параметра: ${n}`;
    return n % 2 ? 'Событие пришло.' : 'Событие ушло.';
  }
  const row = (r, d) =>
    app.entry({
      code: r.code,
      sub: r.code.length < 4 && (now.set === 's7' ? '16#' + r.all[0] : String(parseInt(r.code, 16))),
      tag: r.tag,
      text: r.text,
      more: [r.check, second(r, d)],
    });
  function render() {
    const typed = $('ecCode').value,
      d = digits(typed),
      rows = find(now.set, typed, d),
      others = rows.length ? [] : Object.keys(TABLE).filter((set) => find(set, typed, d).length);
    app.choose('codes', now);
    $('ecSay').textContent = rows.length
      ? d && !app.clean(typed).includes(d)
        ? '16#' + d
        : ''
      : others.length
        ? 'В этой группе такого кода нет. Он есть здесь:'
        : 'Такого кода нет в таблицах.';
    $('ecElse').hidden = !others.length;
    $('ecElse').replaceChildren(
      ...others.map((set) => {
        const b = document.querySelector(`#codes [data-set="${set}"]`).cloneNode(true);
        b.removeAttribute('aria-pressed');
        b.addEventListener('click', () => pick(set));
        return b;
      }),
    );
    $('ecCard').hidden = !rows.length;
    $('ecList').replaceChildren(...rows.map((r) => row(r, d)));
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...now, code: typed }));
    } catch (e) {}
  }
  function pick(set) {
    now.set = set;
    render();
  }

  $('ecCode').addEventListener('input', render);
  app.choices('codes', now, render);
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('codes', now, d);
    $('ecCode').value = String(d.code ?? '');
  } catch (e) {}
  render();
}
