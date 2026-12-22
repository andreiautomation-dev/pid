/* Simulation core. No DOM here: the tests load this block on its own.
   PV, SP, output and valve are in % of scale; time is in the selected unit (s or min). */
const Sim = (() => {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* Same noise sequence for A and B, so they are compared fairly */
  function noiseGen(ampl) {
    let a = 20261222;
    const rnd = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return () => (ampl > 0 ? clamp((Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())) / 3, -1, 1) * ampl : 0);
  }

  /* Entered triple (Kp,Ti,Td or Kp,Ki,Kd) to gains. Ti = 0 switches the integral off */
  function gains(c, form) {
    return form === 'par' ? { kp: c.p, ki: c.i, kd: c.d } : { kp: c.p, ki: c.i > 0 ? c.p / c.i : 0, kd: c.p * c.d };
  }

  /* ISA PID, derivative on PV with a first-order filter, integral after the output (as in the reference) */
  function makePid(c, form, Ts, u0, y0) {
    const { kp, ki, kd } = gains(c, form);
    const Tf = c.n > 0 && kp > 0 ? kd / kp / c.n : 0;
    const iLo = c.imin === null ? -Infinity : c.imin,
      iHi = c.imax === null ? Infinity : c.imax;
    let I = u0,
      D = 0,
      yPrev = y0;
    const parts = (sp, y) => {
      let e = sp - y;
      e = Math.sign(e) * Math.max(0, Math.abs(e) - c.db);
      if (kd > 0) D = (Tf * D - kd * (y - yPrev)) / (Tf + Ts);
      yPrev = y;
      return e;
    };
    return {
      auto(sp, y) {
        const e = parts(sp, y),
          v = kp * e + I + D,
          u = clamp(v, c.umin, c.umax),
          inc = ki * Ts * e;
        const pushing = (v > c.umax && inc > 0) || (v < c.umin && inc < 0);
        if (!(c.aw && pushing)) I = clamp(I + inc, iLo, iHi);
        return u;
      },
      /* Manual: the integral tracks the output, so the return to automatic is bumpless */
      manual(um, sp, y) {
        const e = parts(sp, y),
          u = clamp(um, c.umin, c.umax);
        if (ki > 0) I = clamp(u - kp * e - D, iLo, iHi);
        else I = u - kp * e - D;
        return u;
      },
    };
  }

  /* Valve: sticks until |command - stem| exceeds the stiction band, then travels to the command;
     backlash is free play between the stem and the plug */
  function makeValve(v, x0) {
    let stem = x0,
      plug = x0,
      moving = false;
    return (cmd, dt) => {
      const gap = cmd - stem;
      if (!moving && Math.abs(gap) > v.st) moving = true;
      if (moving) {
        const dmax = v.rate === null ? Infinity : v.rate * dt;
        if (Math.abs(gap) <= dmax) {
          stem = cmd;
          moving = false;
        } else stem += Math.sign(gap) * dmax;
      }
      plug = clamp(plug, stem - v.bl / 2, stem + v.bl / 2);
      return plug;
    };
  }

  function run(S, which) {
    const { obj, valve, meas, act } = S,
      c = S[which],
      Ts = meas.ts;
    const ticks = Math.ceil(act.dur / Ts - 1e-9);
    const want = Math.max(1, Math.ceil(Ts / Math.min(act.dur / 2000, obj.type === 'self' ? obj.T / 40 : Infinity) - 1e-9));
    const n = Math.min(want, Math.max(1, Math.floor(200000 / ticks)));
    const dt = Ts / n,
      N = ticks * n;
    const t = new Float64Array(N + 1),
      pv = new Float64Array(N + 1),
      pvm = new Float64Array(N + 1),
      u = new Float64Array(N + 1),
      pos = new Float64Array(N + 1);
    const load = new Float64Array(N + 1);
    const decay = obj.type === 'self' ? 1 - Math.exp(-dt / obj.T) : 0;
    const q = obj.L / dt,
      q0 = Math.ceil(q - 1e-9),
      frac = Math.max(0, q0 - q);
    const noise = noiseGen(meas.noise),
      move = makeValve(valve, act.u0);
    const inManual = (time) => act.mode === 'man' || (act.mode === 'win' && time >= act.t1 - 1e-9 && time < act.t2 - 1e-9);
    const manOut = (time) => (act.mode === 'win' || time >= act.t0 - 1e-9 ? act.um : act.u0);
    const input = (i) => (i < 0 ? act.u0 : pos[i] + load[i]);
    let y = act.sp0,
      nz = noise(),
      pid = makePid(c, S.form, Ts, act.u0, y + nz),
      out = act.u0,
      travel = 0,
      iae = 0;
    for (let j = 0; j <= N; j++) {
      const time = j * dt,
        sp = time >= act.tsp - 1e-9 ? act.sp1 : act.sp0;
      if (j % n === 0) {
        if (j) nz = noise();
        out = inManual(time) ? pid.manual(manOut(time), sp, y + nz) : pid.auto(sp, y + nz);
      }
      const before = j ? pos[j - 1] : act.u0;
      pos[j] = move(out, dt);
      travel += Math.abs(pos[j] - before);
      load[j] = time >= act.td - 1e-9 ? act.d : 0;
      t[j] = time;
      pv[j] = y;
      pvm[j] = y + nz;
      u[j] = out;
      if (j < N) iae += Math.abs(sp - y) * dt;
      /* Dead time falls between two samples: weight both */
      const i = j - q0,
        v = (1 - frac) * input(i) + frac * input(i + 1);
      y += obj.type === 'self' ? decay * (act.sp0 + obj.K * (v - act.u0) - y) : obj.kr * (v - act.u0) * dt;
    }
    return { t, pv, pvm, u, pos, travel, iae, dt, metrics: metrics(S, t, pv) };
  }

  /* Metrics use PV without noise. Each window ends at the next event */
  function metrics(S, t, pv) {
    const a = S.act,
      end = t[t.length - 1],
      r = { os: null, ts: null, dev: null, step: null };
    const ev = [end];
    if (a.d) ev.push(a.td);
    if (a.mode === 'win') ev.push(a.t1, a.t2);
    if (a.sp1 !== a.sp0) ev.push(a.tsp);
    const next = (x) => Math.min(...ev.filter((e) => e > x + 1e-9), end);
    /* Manual run is a step test: gain and time to 63 %, or the slope of an integrating process */
    if (a.mode === 'man') {
      const to = a.d && a.td > a.t0 ? Math.min(a.td, end) : end,
        dt = t[1],
        at = (x) => Math.min(pv.length - 1, Math.round(x / dt));
      if (a.um === a.u0 || a.t0 + S.obj.L + 2 * dt >= to || (a.d && a.td <= a.t0)) return r;
      const i = at(to),
        i0 = at(a.t0 + S.obj.L + dt),
        d = pv[i] - a.sp0;
      if (S.obj.type === 'int') {
        if (pv[i] !== pv[i0]) r.step = { slope: (pv[i] - pv[i0]) / (t[i] - t[i0]) };
        return r;
      }
      /* Only a settled curve gives a true gain */
      if (Math.abs(d) > 1e-6 && to - a.t0 - S.obj.L > 5 * S.obj.T)
        r.step = { d, t63: t[pv.findIndex((v) => Math.abs(v - a.sp0) >= 0.632 * Math.abs(d))] - a.t0 };
      return r;
    }
    const auto = (x) => !(a.mode === 'win' && x >= a.t1 - 1e-9 && x < a.t2 - 1e-9);
    const dSp = a.sp1 - a.sp0;
    if (dSp && a.tsp < end && auto(a.tsp)) {
      const to = next(a.tsp),
        s = Math.sign(dSp);
      let top = -Infinity,
        last = a.tsp;
      for (let j = 0; j < t.length && t[j] < to - 1e-9; j++) {
        if (t[j] < a.tsp) continue;
        top = Math.max(top, s * (pv[j] - a.sp1));
        if (Math.abs(pv[j] - a.sp1) > 0.02 * Math.abs(dSp)) last = t[j];
      }
      r.os = Math.max(0, (top / Math.abs(dSp)) * 100);
      r.ts = last - a.tsp < 0.98 * (to - a.tsp) ? last - a.tsp : Infinity;
    }
    if (a.d && a.td < end && auto(a.td)) {
      const to = next(a.td);
      let m = 0;
      for (let j = 0; j < t.length && t[j] <= to; j++) if (t[j] >= a.td) m = Math.max(m, Math.abs(pv[j] - (t[j] >= a.tsp ? a.sp1 : a.sp0)));
      r.dev = m;
    }
    return r;
  }

  return { run, gains };
})();

/* ---------- scenarios ---------- */
const ctl = (p, i, d, more) => ({ p, i, d, umin: 0, umax: 100, imin: null, imax: null, n: 10, db: 0, aw: true, ...more });
const base = (o) => ({
  form: 'isa',
  unit: o.unit || 's',
  obj: { type: 'self', K: 2, T: 10, L: 2, kr: 0.1, ...o.obj },
  A: o.A,
  B: o.B,
  valve: { rate: null, st: 0, bl: 0, ...o.valve },
  meas: { noise: 0, ts: 0.1, ...o.meas },
  act: { sp0: 40, sp1: 50, tsp: 5, u0: 30, d: -10, td: 70, mode: 'auto', um: 40, t0: 5, t1: 30, t2: 45, dur: 130, ...o.act },
});
const SCN = [
  {
    id: 'calm',
    name: 'Спокойный и резкий',
    see: 'У B Kp вдвое больше, чем у A. PV от B поднимается быстрее, но контур дольше раскачивается: и после смены уставки, и после возмущения.',
    make: () => base({ A: ctl(1.25, 10, 0), B: ctl(2.5, 10, 0) }),
  },
  {
    id: 'windup',
    name: 'Насыщение интегратора',
    see: 'Коэффициенты одинаковые, выход у обоих упирается в 100 %. У A защита включена, и выход уходит с упора вовремя. У B интеграл накопил лишнее и держит клапан открытым, пока PV проходит мимо уставки.',
    make: () =>
      base({
        obj: { K: 1, T: 20, L: 2 },
        A: ctl(3, 12, 0),
        B: ctl(3, 12, 0, { aw: false }),
        act: { sp0: 20, sp1: 85, u0: 20, d: 0, dur: 150, um: 30, t1: 60, t2: 80 },
      }),
  },
  {
    id: 'stick',
    name: 'Залипший клапан',
    see: 'Клапан трогается рывком на 3 %. Колеблются оба контура: у B настройка мягче, но качания остались, только стали медленнее. Поставьте залипание 0 %, и они исчезнут.',
    make: () => base({ A: ctl(1.25, 10, 0), B: ctl(0.6, 15, 0), valve: { st: 3 }, act: { d: 0, dur: 240, t1: 100, t2: 130 } }),
  },
  {
    id: 'dead',
    name: 'Большое запаздывание',
    see: 'Запаздывание 12 с больше инерции 10 с. A настроен под этот объект. B настроен для L = 4 с: там он хорош, а здесь раскачивает контур.',
    make: () =>
      base({
        obj: { K: 1, T: 10, L: 12 },
        A: ctl(0.42, 10, 0),
        B: ctl(1.25, 10, 0),
        meas: { ts: 0.05 },
        act: { u0: 40, um: 50, d: 0, dur: 240, t1: 120, t2: 150 },
      }),
  },
  {
    id: 'level',
    name: 'Уровень',
    see: 'Уровень сам не останавливается: пока приток не равен расходу, он растёт или падает. Kp одинаковый, но у B интеграл в 10 раз сильнее, и уровень медленно качается.',
    make: () =>
      base({
        unit: 'min',
        obj: { type: 'int', kr: 0.1, L: 0.5 },
        A: ctl(3, 15, 0),
        B: ctl(3, 1.5, 0),
        meas: { ts: 0.05 },
        act: { u0: 50, um: 55 },
      }),
  },
  {
    id: 'noise',
    name: 'Шум и D',
    see: 'PV шумит на ±0,5 %. Регуляторы отличаются только производной: у B Td = 2 с. Отклонение после возмущения у B немного меньше, зато клапан ходит без остановки: сравните общий ход клапана.',
    make: () => base({ A: ctl(1.25, 10, 0), B: ctl(1.25, 10, 2), meas: { noise: 0.5 } }),
  },
];
