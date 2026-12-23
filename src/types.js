/* Data types: one pattern of 16 or 32 bits, read as every type at once. The formats are from "Programming with STEP 7", 26.3.2 */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-types';
  const sign = (n) => String(n).replace('-', '−');
  const hex = (n, digits) => n.toString(16).toUpperCase().padStart(digits, '0');

  /* ---------- REAL: IEEE 754, 32 bits ---------- */
  const box = new DataView(new ArrayBuffer(4));
  const realOf = (n) => {
    box.setUint32(0, n);
    return box.getFloat32(0);
  };
  const bitsOf = (x) => {
    box.setFloat32(0, x);
    return box.getUint32(0);
  };
  /* The shortest decimal number that gives the same bits */
  function showReal(n) {
    const x = realOf(n);
    if (!isFinite(x)) return null;
    let d = 1;
    while (Math.fround(+x.toPrecision(d)) !== x) d++;
    const s = +x.toPrecision(d),
      a = Math.abs(s);
    return (Object.is(x, -0) ? '-0' : a && (a >= 1e7 || a < 1e-4) ? s.toExponential() : String(s)).replace('.', window.pidApp.dec);
  }
  function readReal(t) {
    const x = /^[+-]?(\d+[.,]?\d*|[.,]\d+)(E[+-]?\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN,
      n = bitsOf(x),
      e = (n >>> 23) & 255; /* 255: infinity or no number, 0: zero or too small to be exact */
    return e === 255 || (e === 0 && x !== 0) ? NaN : n;
  }

  /* ---------- whole numbers ---------- */
  const whole = (lo, hi, name) => ({
    read: (t) => (/^[+-]?\d+$/.test(t) && +t >= lo && +t <= hi ? +t : NaN),
    say: `${name}: целое число от ${sign(lo)} до ${hi}.`,
  });

  /* ---------- BCD: a sign and 3 or 7 digits. The CPU looks only at the highest bit of the sign ---------- */
  const digitsOf = (n, count) => {
    const s = hex(n, count).slice(-count);
    return /[A-F]/.test(s) ? null : +s;
  };
  const showBcd = (count) => (n) => {
    const v = digitsOf(n, count);
    return v === null ? null : n >>> (4 * count + 3) ? '-' + v : String(v);
  };
  const toBcd = (v, count) => (isNaN(v) ? NaN : parseInt((v < 0 ? 'F' : '0') + String(Math.abs(v)).padStart(count, '0'), 16));

  const HEX = (digits) => ({
    read: (t) => {
      const s = t.replace(/^(D?W?#?16#|0X)/, '');
      return new RegExp(`^[0-9A-F]{1,${digits}}$`).test(s) ? parseInt(s, 16) : NaN;
    },
    show: (n) => hex(n, digits).replace(/(.{4})(?=.)/, '$1 '),
    say: `HEX: до ${digits} цифр 0–9 и A–F.`,
  });
  /* 16 bits in a line, by the digits of HEX */
  const BIN = (count) => ({
    read: (t) => (new RegExp(`^(2#)?[01]{1,${count}}$`).test(t) ? parseInt(t.replace('2#', ''), 2) : NaN),
    show: (n) =>
      n
        .toString(2)
        .padStart(count, '0')
        .replace(/(.{4})(?=.)/g, '$1 ')
        .replace(/^(.{19}) /, '$1\n'),
    say: `BIN: до ${count} цифр 0 и 1.`,
  });
  const BCD = (count) => {
    const type = whole(1 - 10 ** count, 10 ** count - 1, 'BCD');
    return { ...type, read: (t) => toBcd(type.read(t), count), show: showBcd(count) };
  };
  const WORD = whole(0, 65535, 'Слово');
  /* read: the text → the bits or NaN. show: the bits → the text, null: these bits are no such number */
  const FIELDS = {
    16: {
      wH: HEX(4),
      wI: { ...whole(-32768, 32767, 'INT'), show: (n) => String((n << 16) >> 16) },
      wU: { ...whole(0, 65535, 'UINT'), show: String },
      wB: BCD(3),
      wN: BIN(16),
    },
    32: {
      dR: { read: readReal, show: showReal, say: 'REAL: 0 или число по модулю от 1,175495e-38 до 3,402823e+38.' },
      dH: HEX(8),
      dI: { ...whole(-(2 ** 31), 2 ** 31 - 1, 'DINT'), show: (n) => String(n | 0) },
      dU: { ...whole(0, 2 ** 32 - 1, 'UDINT'), show: String },
      dA: { ...WORD, read: (t) => WORD.read(t) * 65536 + (now[32] % 65536), show: (n) => String(n >>> 16) },
      dL: { ...WORD, read: (t) => WORD.read(t) + (now[32] >>> 16) * 65536, show: (n) => String(n % 65536) },
      dB: BCD(7),
      dN: BIN(32),
    },
  };
  /* The end of the range of an analog input and the example of the manual, 10.0 */
  const now = { 16: 27648, 32: 0x41200000 };
  let size = 32;

  const bits = $('tyBits');
  for (let i = 31; i >= 0; i--) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', 'Бит ' + i);
    b.innerHTML = `<small>${i}</small><span></span>`;
    b.addEventListener('click', () => set((now[size] ^ (1 << i)) >>> 0));
    bits.append(b);
  }

  function set(n, by) {
    now[size] = n;
    render(by);
  }
  /* by: the field that is being typed in, its text stays */
  function render(by, bad) {
    for (const b of document.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', String(+b.dataset.size === size));
    for (const e of document.querySelectorAll('[data-of]')) e.hidden = +e.dataset.of !== size;
    const n = now[size];
    for (const [id, f] of Object.entries(FIELDS[size])) {
      $(id).removeAttribute('aria-invalid');
      if (id === by) continue;
      const t = bad ? '' : f.show(n);
      $(id).value = t ?? '';
      $(id).placeholder = t === null ? '—' : '';
    }
    if (bad) $(by).setAttribute('aria-invalid', 'true');
    [...bits.children].forEach((b, k) => {
      const i = 31 - k,
        on = (n >>> i) & 1;
      b.hidden = i >= size;
      b.disabled = !!bad;
      b.setAttribute('aria-pressed', String(!!on));
      b.lastChild.textContent = on;
    });
    $('tyBytes').disabled = $('tyWords').disabled = !!bad;
    $('tyWords').hidden = size === 16;
    $('tySay').textContent = bad || (size === 16 || isFinite(realOf(n)) ? '' : `REAL: ${n << 9 ? 'не число, NaN' : 'бесконечность'}.`);
    try {
      localStorage.setItem(KEY, JSON.stringify({ size, bits: now }));
    } catch (e) {}
  }
  const clean = (t) => t.replace(/[\s_]/g, '').replace('−', '-').toUpperCase();

  for (const s of [16, 32])
    for (const [id, f] of Object.entries(FIELDS[s])) {
      $(id).addEventListener('input', () => {
        const n = f.read(clean($(id).value));
        if (isNaN(n)) render(id, f.say);
        else set(n < 0 ? n + 2 ** s : n, id);
      });
      $(id).addEventListener('change', () => $(id).hasAttribute('aria-invalid') || render());
      /* The decimal keypad of an iPhone has no minus */
      if (/iP(hone|ad|od)/.test(navigator.userAgent)) $(id).inputMode = 'text';
    }
  for (const b of document.querySelectorAll('[data-size]'))
    b.addEventListener('click', () => {
      size = +b.dataset.size;
      render();
    });
  $('tyBytes').addEventListener('click', () => {
    const n = now[size];
    set((((n & 0xff00ff) << 8) | ((n >>> 8) & 0xff00ff)) >>> 0);
  });
  $('tyWords').addEventListener('click', () => set(((now[32] << 16) | (now[32] >>> 16)) >>> 0));

  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    for (const s of [16, 32]) if (d?.bits?.[s] >= 0 && d.bits[s] < 2 ** s) now[s] = Math.floor(d.bits[s]);
    if (d?.size === 16) size = 16;
  } catch (e) {}
  render();
}
