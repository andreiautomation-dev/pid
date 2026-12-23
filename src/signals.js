/* Scaling: an analog input or output as current or voltage, as the code of the module and in engineering units */
{
  const $ = (id) => document.getElementById(id),
    KEY = 'pid-signals',
    { toNum } = window.pidTune,
    FULL = 27648;
  /* lo, hi: the rated range; zero: the code of lo; least, most: the last codes that are still measured, with their signals.
     The limits are from the tables "Representation of analog values" of the Siemens manuals */
  const SIG = {
    ma4: { u: 'мА', lo: 4, hi: 20, zero: 0, least: -4864, min: 1.185, max: 22.81, live: true, scl: '4-20 mA' },
    ma0: { u: 'мА', lo: 0, hi: 20, zero: 0, least: -4864, min: -3.52, max: 23.52, scl: '0-20 mA' },
    v10: { u: 'В', lo: 0, hi: 10, zero: 0, least: -32512, min: -11.759, max: 11.759, scl: '0-10 V' },
    v1: { u: 'В', lo: 1, hi: 5, zero: 0, least: -4864, min: 0.296, max: 5.704, live: true, scl: '1-5 V' },
    pm10: { u: 'В', lo: -10, hi: 10, zero: -FULL, least: -32512, min: -11.759, max: 11.759, scl: '+/-10 V' },
  };
  const MOST = 32511,
    OVER = 32767,
    UNDER = -32768;
  /* An output: the last code it still follows downwards and its signal there; max as rounded in the tables of the manuals */
  const OUT = {
    ma4: { least: -6912, min: 0, max: 22.81 },
    ma0: { least: 0, min: 0, max: 23.52 },
    v10: { least: 0, min: 0, max: 11.76 },
    v1: { least: -6912, min: 0, max: 5.704 },
    pm10: { least: -32512, min: -11.76, max: 11.76 },
  };
  /* by: the field the person typed in, its text is kept as it is. all: what is typed for the input and for the output */
  let dir = 'in',
    sig = 'ma4',
    by = 'sgX';
  const all = { out: { sig: 'ma4', by: 'sgY', v: { sgLo: '0', sgHi: '100', sgY: '50', unit: 'pct' } } };

  const show = (x, d) => String(+x.toFixed(d)).replace('.', window.pidApp.dec);
  const text = (x, d) => show(x, d).replace('-', '−');
  const fixed = (x, d) => (+x.toFixed(d) || 0).toFixed(d).replace('.', window.pidApp.dec).replace('-', '−');
  const get = (id) => toNum($(id).value);
  const own = () => $('sgUnit').value === 'own';
  const unit = () => (own() ? $('sgOwn').value.trim() : document.querySelector(`[data-unit="${$('sgUnit').value}"]`).textContent);

  const signalOf = (s, n) => s.lo + ((s.hi - s.lo) * (n - s.zero)) / (FULL - s.zero);
  const codeOf = (s, x) => (x > s.max ? OVER : x < s.min ? UNDER : Math.round(s.zero + ((FULL - s.zero) * (x - s.lo)) / (s.hi - s.lo)));

  /* The signal at the terminals of an output. null: beyond the last code it depends on the module */
  function driven(s, n) {
    const o = OUT[sig];
    return n > MOST || n < -MOST - 1 ? null : n < o.least ? o.min : signalOf(s, n);
  }

  /* What the module and the program see. null: the numbers do not give an answer yet */
  function solve() {
    const s = SIG[sig],
      lo = get('sgLo'),
      hi = get('sgHi'),
      v = get(by);
    if (isNaN(lo) || isNaN(hi) || lo === hi)
      return {
        bad: [isNaN(lo) && 'sgLo', (isNaN(hi) || lo === hi) && 'sgHi'],
        say: 'Минимум и максимум шкалы должны быть разными числами.',
      };
    if (isNaN(v)) return { bad: [by], say: 'Введите число.' };
    const value = (n) => lo + ((hi - lo) * (n - s.zero)) / (FULL - s.zero);
    let n, x;
    if (by === 'sgN') {
      if (v !== Math.round(v) || v > OVER || v < UNDER) return { bad: [by], say: 'Код INT: целое число от −32768 до 32767.' };
      n = v;
      x =
        dir === 'out'
          ? driven(s, n)
          : n > MOST || n < s.least
            ? null
            : signalOf(s, n); /* outside the limits the code says nothing about the signal */
    } else if (dir === 'out') {
      const o = OUT[sig];
      if (by === 'sgX' && (v < o.min || v > o.max))
        return { bad: [by], say: `Выход выдаёт от ${text(o.min, 2)} до ${text(o.max, 2)} ${s.u}.` };
      n = Math.round(s.zero + (FULL - s.zero) * (by === 'sgX' ? (v - s.lo) / (s.hi - s.lo) : (v - lo) / (hi - lo)));
      if (by === 'sgX') n = Math.min(n, MOST);
      if (n > OVER || n < UNDER) return { bad: [by], say: 'Код не помещается в INT: программа должна ограничить задание.' };
      x = by === 'sgX' ? v : driven(s, n);
    } else {
      x = by === 'sgX' ? v : s.lo + ((s.hi - s.lo) * (v - lo)) / (hi - lo);
      n = codeOf(s, x);
    }
    return {
      s,
      lo,
      hi,
      x,
      n,
      value,
      y: by === 'sgY' ? v : value(n),
      digits: Math.max(0, Math.ceil(-Math.log10(Math.abs(hi - lo) / FULL)) - 1),
    };
  }

  function judgeOut({ s, n }) {
    const o = OUT[sig],
      amps = s.u === 'мА';
    if (n > MOST || n < -MOST - 1)
      return [
        'bad',
        n > 0 ? 'Overflow' : 'Underflow',
        'Модуль задание не выполнит. S7-1500 и ET 200SP держат крайнее значение, SM 332 снимает выход до нуля, S7-1200 выдаёт Substitute value.',
      ];
    if (n > FULL)
      return [
        'warn',
        'Выше диапазона',
        amps
          ? `S7-1500, S7-1200 и SM 332 выдают до ${text(o.max, 2)} мА, ET 200SP не больше 21 мА.`
          : `Модуль выдаёт до ${text(o.max, 2)} В.`,
      ];
    if (n >= s.zero) return ['good', 'В диапазоне', `${text((100 * (n - s.zero)) / (FULL - s.zero), 1)} % шкалы`];
    if (sig === 'pm10') return ['warn', 'Ниже диапазона', 'Модуль выдаёт до −11,76 В.'];
    if (sig === 'ma4') return ['warn', 'Ниже диапазона', 'S7-1500, S7-1200 и SM 332 опускают ток до 0 мА, ET 200SP не ниже 3,6 мА.'];
    if (sig === 'v1') return ['warn', 'Ниже диапазона', 'Модуль опускает напряжение до 0 В.'];
    return ['warn', 'Ниже нуля', `Отрицательного сигнала у этого выхода нет: останется 0 ${s.u}.`];
  }

  function judge(r) {
    if (dir === 'out') return judgeOut(r);
    const { s, n, x } = r,
      ma4 = sig === 'ma4',
      screen = `Без проверки программа покажет ${text(r.value(n), r.digits)} ${unit()}`.trim() + '.';
    if (n > MOST)
      return [
        'bad',
        'Overflow',
        `Больше ${text(s.max, 3)} ${s.u}: код 32767, это уже не измерение. ${ma4 ? 'Тот же код бывает при обрыве: ET 200SP с диагностикой Wire break, S7-1200 всегда. ' : ''}${screen}`,
      ];
    if (n < s.least)
      return s.live
        ? [
            'bad',
            'Похоже на обрыв',
            `Меньше ${text(s.min, 3)} ${s.u}: обрыв провода или нет питания датчика. ${ma4 ? 'ET 200SP даёт код −32768, а с диагностикой Wire break 32767. S7-1200 всегда 32767. ' : ''}${screen}`,
          ]
        : ['bad', 'Underflow', `Меньше ${text(s.min, 3)} ${s.u}: проверьте полярность и выбранный диапазон модуля. ${screen}`];
    if (n > FULL) return ['warn', 'Выше диапазона', `Overrange: модуль ещё измеряет, но точность обещана только до ${s.hi} ${s.u}.`];
    if (n < s.zero) {
      if (ma4 && x <= 3.6)
        return [
          'warn',
          'Ниже диапазона',
          'Не больше 3,6 мА: модуль с порогом обрыва 3,6 мА уже сообщает Wire break, с порогом 1,185 мА ещё измеряет.',
        ];
      if (sig === 'v10')
        return ['warn', 'Ниже нуля', 'Вход 0–10 В такого не измеряет, модуль ±10 В даёт отрицательный код. Проверьте полярность.'];
      return ['warn', 'Ниже диапазона', `Underrange: модуль ещё измеряет, но точность обещана только от ${text(s.lo, 0)} ${s.u}.`];
    }
    return ['good', 'В диапазоне', `${text((100 * (n - s.zero)) / (FULL - s.zero), 1)} % шкалы`];
  }

  /* A REAL constant: a point and at least one decimal */
  const real = (x) => {
    const t = String(+x.toPrecision(7));
    return /[.e]/.test(t) ? t : t + '.0';
  };
  function program({ s, lo, hi }) {
    const turned = lo > hi; /* SCALE_X and NORM_X need MIN below MAX */
    if (dir === 'out')
      return `// AO ${s.scl} = ${real(lo)} ... ${real(hi)} ${unit()}
// #value, #norm: Real; #raw: Int
#norm := NORM_X(MIN := ${real(turned ? hi : lo)}, VALUE := #value, MAX := ${real(turned ? lo : hi)});
#norm := LIMIT(MN := 0.0, IN := #norm, MX := 1.0);
#raw := SCALE_X(MIN := ${s.zero}, VALUE := ${turned ? '1.0 - ' : ''}#norm, MAX := ${FULL});`;
    return `// AI ${s.scl} = ${real(lo)} ... ${real(hi)} ${unit()}
// #raw: Int; #norm, #value: Real; #fault: Bool
#norm := NORM_X(MIN := ${s.zero}, VALUE := #raw, MAX := ${FULL});
#value := SCALE_X(MIN := ${real(turned ? hi : lo)}, VALUE := ${turned ? '1.0 - ' : ''}#norm, MAX := ${real(turned ? lo : hi)});
// Overflow, underflow or wire break
#fault := #raw > ${MOST} OR #raw < ${s.least};`;
  }
  function formula({ s, lo, hi, digits }) {
    const from = s.zero ? (lo + hi) / 2 : lo,
      k = hi - from;
    if (dir === 'out') {
      const part = from ? `(значение ${from < 0 ? '+' : '−'} ${text(Math.abs(from), digits)})` : 'значение';
      return `${part} / ${k < 0 ? `(${text(k, digits)})` : text(k, digits)} · ${FULL}`;
    }
    return `${from ? `${text(from, digits)} ${k > 0 ? '+' : '−'} ` : k < 0 ? '−' : ''}${text(Math.abs(k), digits)} · код / ${FULL}`;
  }

  function table({ s, value, digits }) {
    const point = (n, name, sign = '') => [
      sign + fixed(signalOf(s, n), 3),
      text(sign ? (n > 0 ? OVER : UNDER) : n, 0),
      sign ? '' : fixed(value(n), digits),
      name,
    ];
    const rows = [
      point(MOST, 'Overflow', '>'),
      point(MOST, 'верхняя граница'),
      ...[1, 0.75, 0.5, 0.25, 0].map((p) => point(s.zero + p * (FULL - s.zero), `${100 * p} %`)),
      point(s.least, 'нижняя граница'),
      point(s.least, s.live ? 'Underflow (обрыв)' : 'Underflow', '<'),
    ];
    if (sig === 'v10') rows.splice(-2); /* an input of 0–10 V has no negative values */
    /* Beyond the scale an output depends on the module, and its values are the % of the scale themselves */
    const points = dir === 'out' ? rows.slice(2, 7).map(([x, n, y]) => [y, n, x]) : rows;
    $('sgTx').parentNode.lastElementChild.hidden = dir === 'out';
    fill($('sgRows'), points, 3);
  }
  /* The numbers of a column end at one line, and the column stands in the middle under its heading. A sign > or < hangs outside */
  function fill(body, rows, nums = 0) {
    const wide = (i) => Math.max(...rows.map((r) => r[i].replace(/^[<>]/, '').length));
    body.replaceChildren(
      ...rows.map((cells) => {
        const tr = document.createElement('tr');
        cells.forEach((c, i) => {
          const td = tr.insertCell();
          if (i >= nums) return (td.textContent = c);
          const box = td.appendChild(document.createElement('span'));
          box.style.width = wide(i) + 'ch';
          box.textContent = c;
        });
        return tr;
      }),
    );
  }
  /* The sensor limits of NAMUR NE 43, for 4–20 mA. Between them the standard says nothing */
  function namur({ s, x, n }) {
    const code = (ma) => text(codeOf(s, ma), 0);
    fill($('sgNe'), [
      [`≥ ${fixed(21, 1)}`, `≥ ${code(21)}`, 'отказ'],
      [`${fixed(3.8, 1)}…${fixed(20.5, 1)}`, `${code(3.8)}…${code(20.5)}`, 'измерение'],
      [`≤ ${fixed(3.6, 1)}`, `≤ ${code(3.6)}`, 'отказ'],
    ]);
    const ma = x ?? (n > 0 ? 24 : 0),
      now = ma >= 21 ? 0 : ma <= 3.6 ? 2 : ma >= 3.8 && ma <= 20.5 ? 1 : -1;
    $('sgNe').rows[now]?.setAttribute('aria-current', 'true');
  }

  function render() {
    const s = SIG[sig],
      r = solve();
    for (const b of document.querySelectorAll('[data-sig]')) b.setAttribute('aria-pressed', String(b.dataset.sig === sig));
    for (const b of document.querySelectorAll('[data-dir]')) b.setAttribute('aria-pressed', String(b.dataset.dir === dir));
    $('sgDead').hidden = !!s.live || dir === 'out';
    $('sgXn').textContent = $('sgTx').textContent = s.u;
    $('sgYn').textContent = $('sgTy').textContent = unit() || 'значение';
    $('sgOwn').hidden = !own();
    $('sgUnit').firstChild.textContent = own() ? '' : unit();
    $('sgUnit').setAttribute('aria-label', 'Единица: ' + unit());
    for (const b of document.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === $('sgUnit').value));
    for (const id of ['sgLo', 'sgHi', 'sgX', 'sgN', 'sgY']) {
      if (r.bad?.includes(id)) $(id).setAttribute('aria-invalid', 'true');
      else $(id).removeAttribute('aria-invalid');
    }
    [...$('sgFive').children].forEach((b, i) => {
      const x = s.lo + ((s.hi - s.lo) * i) / 4;
      b.textContent = text(x, 1);
      b.value = x;
      b.setAttribute('aria-pressed', String(Math.abs(r.x - x) < 0.0005 && !r.bad));
    });
    $('sgCodeBox').hidden = $('sgTabBox').hidden = !!r.bad && r.bad[0] !== by;
    $('sgNeBox').hidden = sig !== 'ma4' || dir === 'out' || !!r.bad;
    const others = ['sgX', 'sgN', 'sgY'].filter((id) => id !== by);
    if (r.bad) {
      for (const id of others) $(id).value = $(id).placeholder = '';
      $('sgPill').hidden = true;
      $('sgSay').textContent = r.say;
    } else {
      const now = { sgX: r.x === null ? '' : show(r.x, 3), sgN: show(r.n, 0), sgY: show(r.y, r.digits) };
      for (const id of others) $(id).value = now[id];
      $('sgX').placeholder = r.x !== null || dir === 'out' ? '' : r.n > 0 ? `> ${text(s.max, 3)}` : `< ${text(s.min, 3)}`;
      const [kind, name, say] = judge(r);
      $('sgPill').hidden = false;
      $('sgPill').className = 'pill ' + kind;
      $('sgPill').textContent = name;
      $('sgSay').textContent = say;
      $('sgCode').textContent = program(r);
      $('sgForm').textContent = formula(r);
      table(r);
      namur(r);
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...all, dir, [dir]: typed(), percent: true }));
    } catch (e) {}
  }
  function typed() {
    const v = { unit: $('sgUnit').value, own: $('sgOwn').value };
    for (const id of ['sgLo', 'sgHi', by]) v[id] = $(id).value;
    return { sig, by, v };
  }
  function restore(d) {
    if (!d || !Object.hasOwn(SIG, d.sig) || !['sgX', 'sgN', 'sgY'].includes(d.by)) return;
    ({ sig, by } = d);
    for (const id of ['sgLo', 'sgHi', by]) if (typeof d.v?.[id] === 'string') $(id).value = d.v[id].replace(/[.,]/, window.pidApp.dec);
    const was = d.v?.sgUnit; /* 1.8 had a field for any text */
    $('sgOwn').value = d.v?.own ?? was ?? '';
    const b = [...document.querySelectorAll('[data-unit]')].find((b) => b.dataset.unit === d.v?.unit || b.textContent === was);
    if (b || was) $('sgUnit').value = b?.dataset.unit || 'own';
  }

  /* An output is set in % and reads the other way round: from the value to the terminals */
  function turn(to) {
    dir = to;
    const out = dir === 'out';
    $('sgUnit').disabled = out;
    for (const [x, y] of [
      [$('sgX').parentNode, $('sgY').parentNode],
      [$('sgTx'), $('sgTy')],
    ]) {
      const code = x.parentNode.children[1];
      code.before(out ? y : x);
      code.after(out ? x : y);
    }
    restore(all[dir]);
    render();
  }
  for (const b of document.querySelectorAll('[data-dir]'))
    b.addEventListener('click', () => {
      if (b.dataset.dir === dir) return;
      all[dir] = typed();
      turn(b.dataset.dir);
    });
  /* Another signal or scale: the reading in engineering units stays, or the signal where only the scale has changed */
  for (const b of document.querySelectorAll('[data-sig]'))
    b.addEventListener('click', () => {
      if (by === 'sgX' && !solve().bad) by = 'sgY';
      sig = b.dataset.sig;
      render();
    });
  for (const id of ['sgLo', 'sgHi', 'sgOwn']) $(id).addEventListener('input', render);
  const groups = [...document.querySelectorAll('.u-grid')]; /* by the alphabet of the page's language */
  groups.sort((a, b) => a.firstElementChild.textContent.localeCompare(b.firstElementChild.textContent, document.documentElement.lang));
  groups[0].parentNode.append(...groups);
  $('sgUnit').addEventListener('click', () => $('sgUnits').showModal());
  $('sgUnits').addEventListener('click', (e) => {
    const b = e.target.closest('[data-unit]');
    if (!b && e.target !== $('sgUnits') && !e.target.closest('#sgUnitsX')) return; /* the backdrop is the dialog itself */
    $('sgUnits').close();
    if (!b) return;
    $('sgUnit').value = b.dataset.unit;
    render();
    if (own()) $('sgOwn').focus();
  });
  for (const id of ['sgX', 'sgN', 'sgY'])
    $(id).addEventListener('input', () => {
      by = id;
      render();
    });
  $('sgFive').addEventListener('click', (e) => {
    if (!e.target.value) return;
    by = 'sgX';
    $(by).value = show(+e.target.value, 1);
    render();
  });
  for (const id of ['sgLo', 'sgHi', 'sgX', 'sgN', 'sgY']) {
    $(id).addEventListener('keydown', (e) => {
      const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (!d || isNaN(get(id))) return;
      e.preventDefault();
      $(id).value = show(get(id) + d * e.target.dataset.step, 6);
      e.target.dispatchEvent(new Event('input'));
    });
    /* The decimal keypad of an iPhone has no minus */
    if (/iP(hone|ad|od)/.test(navigator.userAgent)) $(id).inputMode = 'text';
  }
  $('sgCopy').addEventListener('click', () => window.pidTune.copy($('sgCode').textContent));

  $('sgX').value = '12';
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    all.in = typed();
    if (d?.in) all.in = d.in;
    if (d?.out?.v?.unit === 'pct') all.out = d.out;
    if (d?.sig) all.in = d; /* before 1.10 there was only the input */
    if (d?.dir === 'out') dir = 'out';
    /* Before 1.11 the input began with an example of 0–10 bar: where it is left as it was, 0–100 % takes its place */
    const { v } = all.in;
    if (d && !d.percent && v?.sgLo === '0' && v.sgHi === '10' && ['bar', 'бар'].includes(v.unit ?? v.sgUnit))
      all.in = { sig: all.in.sig, by: 'sgX', v: { sgLo: '0', sgHi: '100', unit: 'pct', sgX: '12' } };
  } catch (e) {}
  turn(dir);
}
