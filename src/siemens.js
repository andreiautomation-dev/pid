/* The section "Куда вводить в Siemens": the last result of the calculator, or coefficients of another controller, in the notation of the blocks */
{
  const box = document.getElementById('siemens'),
    note = document.getElementById('siNote'),
    code = document.getElementById('siCode'),
    KEY = 'pid-siemens',
    app = window.pidApp,
    now = { from: 'calc', kind: 'isa', time: 's', scale: 'pct', act: 'up' },
    /* The same controller in the three notations */
    START = { oK: '2', oTi: '40', oTd: '0', oKp: '2', oKi: '0.05', oKd: '0', oPb: '50', oPi: '40', oPd: '0', oLo: '0', oHi: '100' };
  /* A REAL as TIA Portal shows it: a point and at least one decimal */
  const round = (x) => (now.from === 'own' ? +x.toPrecision(6) : Number(window.pidTune.fmt(x).replace(',', '.')));
  const real = (x) => {
    const s = String(round(x));
    return /[.e]/.test(s) ? s : s + '.0';
  };
  /* Seconds as a TIME literal: 11.34 → T#11s_340ms */
  const time = (sec) => {
    let ms = Math.round(round(sec) * 1000);
    const out = [];
    for (const [unit, size] of [
      ['d', 864e5],
      ['h', 36e5],
      ['m', 6e4],
      ['s', 1e3],
      ['ms', 1],
    ]) {
      const n = Math.floor(ms / size);
      ms -= n * size;
      if (n) out.push(n + unit);
    }
    return 'T#' + (out.join('_') || '0ms');
  };

  /* C = Kp · (1 + 1/(Ti·s) + Td·s) in % per unit of PV; without an integral Ti is infinite */
  function own() {
    const field = (id, good) => {
      const e = document.getElementById(id),
        x = window.pidTune.toNum(e.value);
      if (good(x)) e.removeAttribute('aria-invalid');
      else e.setAttribute('aria-invalid', 'true');
      return good(x) ? x : NaN;
    };
    const [a, b, c] = { isa: ['oK', 'oTi', 'oTd'], par: ['oKp', 'oKi', 'oKd'], pb: ['oPb', 'oPi', 'oPd'] }[now.kind],
      gain = field(a, (x) => x > 0),
      i = field(b, (x) => x >= 0),
      d = field(c, (x) => x >= 0),
      lo = field('oLo', isFinite),
      span = field('oHi', (x) => x > lo) - lo,
      par = now.kind === 'par',
      Kp = now.kind === 'pb' ? 100 / gain : gain,
      perUnit = now.kind !== 'pb' && now.scale === 'unit' ? 1 : 100 / span,
      p = { Kp: Kp * perUnit, Ti: i ? (par ? gain / i : i) : Infinity, Td: par ? d / gain : d };
    if (isNaN(p.Kp + i + p.Td + span)) return null;
    /* N = 5: the filter that PID_Compact and PIDConL have by default */
    return { p, unit: now.time, m: { N: 5, sign: now.act === 'up' ? 1 : -1 }, share: (p.Kp * span) / 100 };
  }

  function values(r) {
    const sec = { s: 1, min: 60, h: 3600 }[r.unit],
      { Kp, Td } = r.p,
      N = r.m.N,
      d = Td > 0,
      back = r.m.sign < 0,
      ti = isFinite(r.p.Ti) ? r.p.Ti * sec : 0,
      td = Td * sec,
      bool = (x) => (x ? 'TRUE' : 'FALSE'),
      onlyD = (x) => (d ? x : '—');
    /* CONT_C: TI and TD not below CYCLE, TM_LAG not below CYCLE/2 */
    const least = Math.min(ti || Infinity, ...(d ? [td, (2 * td) / N] : [])),
      cycle = [100, 50, 20, 10, 5, 2].find((c) => least * 1000 >= c) || 1;
    return {
      gain: real(Kp),
      signed: real(back ? -Kp : Kp),
      part: real(r.share ?? Kp),
      share: real((back ? -1 : 1) * (r.share ?? Kp)),
      ti: real(ti),
      td: real(td),
      ratio: onlyD(real(1 / N)),
      dgain: onlyD(real(Math.min(N, 10))),
      lag: onlyD(real(td / N)),
      tiT: ti ? time(ti) : '—',
      tdT: onlyD(time(td)),
      lagT: onlyD(time(td / N)),
      cycle: time(cycle / 1000),
      dw: onlyD('0.0'),
      fb: onlyD('1'),
      isel: bool(ti),
      dsel: bool(d),
      inv: bool(back),
      neg: back ? '1' : '0',
    };
  }

  const program = (v) => `// PID_Compact, PID_3Step: write only while the controller is inactive
IF "PID_Loop".State = 0 THEN
    "PID_Loop".Retain.CtrlParams.Gain := ${v.gain};
    "PID_Loop".Retain.CtrlParams.Ti := ${v.ti};
    "PID_Loop".Retain.CtrlParams.Td := ${v.td};${
      v.ratio === '—'
        ? ''
        : `
    "PID_Loop".Retain.CtrlParams.TdFiltRatio := ${v.ratio};
    "PID_Loop".Retain.CtrlParams.DWeighting := ${v.dw};`
    }
END_IF;

// CONT_C: call in a cyclic interrupt OB, CYCLE = period of the OB
"CONT_C_DB"(MAN_ON := #manual,
            MAN := #manualValue,
            SP_INT := #setpoint,
            PV_IN := #processValue,
            GAIN := ${v.signed},
            I_SEL := ${v.isel},${
              v.tiT === '—'
                ? ''
                : `
            TI := ${v.tiT},`
            }${
              v.tdT === '—'
                ? ''
                : `
            TD := ${v.tdT},
            TM_LAG := ${v.lagT},`
            }
            D_SEL := ${v.dsel},
            CYCLE := ${v.cycle},
            LMN => #output);`;

  function fill() {
    if (!box.open) return;
    const mine = now.from === 'own',
      r = mine ? own() : window.pidTune.result(),
      v = r && values(r);
    for (const e of box.querySelectorAll('[data-v]')) e.textContent = v ? v[e.dataset.v] : '—';
    app.choose('siemens', now);
    document.getElementById('oScale').hidden = now.kind === 'pb';
    note.hidden = mine;
    note.textContent = v
      ? (r.example
          ? 'Пока это числа примера. Введите свои данные во вкладке «Настройка».'
          : `Числа из вашего расчёта во вкладке «Настройка»: ${r.type}-регулятор.`) +
        (r.m.int || r.m.none ? ' Kp здесь в % на %: для PV в °C, бар или м³/ч пересчитайте его по второй формуле.' : '')
      : 'Расчёта сейчас нет, поэтому вместо чисел прочерки. Введите данные во вкладке «Настройка».';
    code.parentElement.hidden = !v;
    if (v) code.textContent = program(v);
  }
  function change() {
    fill();
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ ...now, v: Object.fromEntries(Object.keys(START).map((id) => [id, document.getElementById(id).value])) }),
      );
    } catch (e) {}
  }
  app.choices('siemens', now, change);
  for (const id in START) document.getElementById(id).value = START[id].replace('.', app.dec);
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    app.chosen('siemens', now, d);
    for (const id in START) if (typeof d.v[id] === 'string') document.getElementById(id).value = d.v[id];
  } catch (e) {}
  for (const id in START) document.getElementById(id).addEventListener('input', change);
  app.minus(...['oLo', 'oHi'].map((id) => document.getElementById(id)));
  /* The link next to a result leads to the numbers of this result */
  document.querySelector('.res-btns a').addEventListener('click', () => {
    now.from = 'calc';
    change();
  });
  box.addEventListener('toggle', fill);
  fill(); /* a link may have opened it already */
  document.addEventListener('pid-result', fill);
  document.getElementById('siCopy').addEventListener('click', () => window.pidTune.copy(code.textContent));
}
