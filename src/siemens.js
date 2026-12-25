/* The section "Куда вводить в Siemens": the last result of the calculator in the notation of the blocks */
{
  const box = document.getElementById('siemens'),
    note = document.getElementById('siNote'),
    code = document.getElementById('siCode');
  /* A REAL as TIA Portal shows it: a point and at least one decimal */
  const round = (x) => Number(window.pidTune.fmt(x).replace(',', '.'));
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
    const least = d ? Math.min(ti, td, (2 * td) / N) : ti,
      cycle = [100, 50, 20, 10, 5, 2].find((c) => least * 1000 >= c) || 1;
    return {
      gain: real(Kp),
      signed: real(back ? -Kp : Kp),
      ti: real(ti),
      td: real(td),
      ratio: onlyD(real(1 / N)),
      dgain: onlyD(real(Math.min(N, 10))),
      lag: onlyD(real(td / N)),
      tiT: time(ti),
      tdT: onlyD(time(td)),
      lagT: onlyD(time(td / N)),
      cycle: time(cycle / 1000),
      dw: onlyD('0.0'),
      fb: onlyD('1'),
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
            TI := ${v.tiT},${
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
    const r = window.pidTune.result(),
      v = r && values(r);
    for (const e of box.querySelectorAll('[data-v]')) e.textContent = v ? v[e.dataset.v] : '—';
    note.textContent = v
      ? (r.example
          ? 'Пока это числа примера. Введите свои данные во вкладке «Настройка».'
          : `Числа из вашего расчёта во вкладке «Настройка»: ${r.type}-регулятор.`) +
        (r.m.int || r.m.none ? ' Kp здесь в % на %: для PV в °C, бар или м³/ч пересчитайте его по второй формуле.' : '')
      : 'Расчёта сейчас нет, поэтому вместо чисел прочерки. Введите данные во вкладке «Настройка».';
    code.parentElement.hidden = !v;
    if (v) code.textContent = program(v);
  }
  box.addEventListener('toggle', fill);
  fill(); /* a link may have opened it already */
  document.addEventListener('pid-result', fill);
  document.getElementById('siCopy').addEventListener('click', () => window.pidTune.copy(code.textContent));
}
