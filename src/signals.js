/* Scaling: an analog input as current or voltage, as the code of the module and in engineering units */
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
  /* by: the field the person typed in, its text is kept as it is */
  let sig = 'ma4',
    by = 'sgX';

  const show = (x, d) => String(+x.toFixed(d)).replace('.', window.pidApp.dec);
  const text = (x, d) => show(x, d).replace('-', '−');
  const get = (id) => toNum($(id).value);
  const own = () => $('sgUnit').value === 'own';
  const unit = () => (own() ? $('sgOwn').value.trim() : $('sgUnit').selectedOptions[0].text);

  const signalOf = (s, n) => s.lo + ((s.hi - s.lo) * (n - s.zero)) / (FULL - s.zero);
  const codeOf = (s, x) => (x > s.max ? OVER : x < s.min ? UNDER : Math.round(s.zero + ((FULL - s.zero) * (x - s.lo)) / (s.hi - s.lo)));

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
      x = n > MOST || n < s.least ? null : signalOf(s, n); /* outside the limits the code says nothing about the signal */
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

  function judge(r) {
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
    const turned = lo > hi; /* SCALE_X needs MIN below MAX */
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
    return `${from ? `${text(from, digits)} ${k > 0 ? '+' : '−'} ` : k < 0 ? '−' : ''}${text(Math.abs(k), digits)} · код / ${FULL}`;
  }

  function table({ s, value, digits }) {
    const rows = [
      [`> ${text(s.max, 3)}`, OVER, '', 'Overflow'],
      [text(s.max, 3), MOST, text(value(MOST), digits), 'верхняя граница'],
      ...[1, 0.75, 0.5, 0.25, 0].map((p) => {
        const n = s.zero + p * (FULL - s.zero);
        return [text(signalOf(s, n), 3), n, text(value(n), digits), `${100 * p} %`];
      }),
      [text(s.min, 3), s.least, text(value(s.least), digits), 'нижняя граница'],
      [`< ${text(s.min, 3)}`, UNDER, '', s.live ? 'Underflow, обрыв' : 'Underflow'],
    ];
    if (sig === 'v10') rows.splice(-2); /* an input of 0–10 V has no negative values */
    $('sgRows').replaceChildren(
      ...rows.map((cells) => {
        const tr = document.createElement('tr');
        cells.forEach((c, i) => {
          const td = tr.insertCell();
          if (i < 3) td.className = 'num';
          td.textContent = typeof c === 'number' ? text(c, 0) : c;
        });
        return tr;
      }),
    );
  }

  function render() {
    const s = SIG[sig],
      r = solve();
    for (const b of document.querySelectorAll('[data-sig]')) b.setAttribute('aria-pressed', String(b.dataset.sig === sig));
    $('sgDead').hidden = !!s.live;
    $('sgXn').textContent = $('sgTx').textContent = s.u;
    $('sgYn').textContent = $('sgTy').textContent = unit() || 'значение';
    $('sgOwn').hidden = !own();
    for (const id of ['sgLo', 'sgHi', 'sgX', 'sgN', 'sgY']) {
      if (r.bad?.includes(id)) $(id).setAttribute('aria-invalid', 'true');
      else $(id).removeAttribute('aria-invalid');
    }
    $('sgCodeBox').hidden = $('sgTabBox').hidden = !!r.bad && r.bad[0] !== by;
    const others = ['sgX', 'sgN', 'sgY'].filter((id) => id !== by);
    if (r.bad) {
      for (const id of others) $(id).value = $(id).placeholder = '';
      $('sgPill').hidden = true;
      $('sgSay').textContent = r.say;
    } else {
      const now = { sgX: r.x === null ? '' : show(r.x, 3), sgN: show(r.n, 0), sgY: show(r.y, r.digits) };
      for (const id of others) $(id).value = now[id];
      $('sgX').placeholder = r.x === null ? (r.n > 0 ? `> ${text(s.max, 3)}` : `< ${text(s.min, 3)}`) : '';
      const [kind, name, say] = judge(r);
      $('sgPill').hidden = false;
      $('sgPill').className = 'pill ' + kind;
      $('sgPill').textContent = name;
      $('sgSay').textContent = say;
      $('sgCode').textContent = program(r);
      $('sgForm').textContent = formula(r);
      table(r);
    }
    try {
      const v = { unit: $('sgUnit').value, own: $('sgOwn').value };
      for (const id of ['sgLo', 'sgHi', by]) v[id] = $(id).value;
      localStorage.setItem(KEY, JSON.stringify({ sig, by, v }));
    } catch (e) {}
  }

  /* Another signal or scale: the reading in engineering units stays, or the signal where only the scale has changed */
  for (const b of document.querySelectorAll('[data-sig]'))
    b.addEventListener('click', () => {
      if (by === 'sgX' && !solve().bad) by = 'sgY';
      sig = b.dataset.sig;
      render();
    });
  for (const id of ['sgLo', 'sgHi', 'sgUnit', 'sgOwn']) $(id).addEventListener('input', render);
  $('sgUnit').addEventListener('change', () => own() && $('sgOwn').focus());
  for (const id of ['sgX', 'sgN', 'sgY'])
    $(id).addEventListener('input', () => {
      by = id;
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
    if (d && Object.hasOwn(SIG, d.sig) && ['sgX', 'sgN', 'sgY'].includes(d.by)) {
      ({ sig, by } = d);
      for (const id of ['sgLo', 'sgHi', by]) if (typeof d.v?.[id] === 'string') $(id).value = d.v[id].replace(/[.,]/, window.pidApp.dec);
      const was = d.v?.sgUnit; /* 1.8 had a field for any text */
      $('sgOwn').value = d.v?.own ?? was ?? '';
      const o = [...$('sgUnit').options].find((o) => o.value === d.v?.unit || o.text === was);
      if (o || was) $('sgUnit').value = o?.value || 'own';
    }
  } catch (e) {}
  render();
}
