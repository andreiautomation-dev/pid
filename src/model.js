/* Simulation core. No DOM here: the tests load this block on its own.
   PV, SP, output and valve are in % of scale; time is in the selected unit (s or min). */
const Sim = (() => {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* Same noise sequence for A and B, so they are compared fairly */
  function noiseGen(seed = 20261222) {
    let a = seed;
    const rnd = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return (ampl) => (ampl > 0 ? clamp((Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())) / 3, -1, 1) * ampl : 0);
  }

  /* Entered triple (Kp,Ti,Td or Kp,Ki,Kd) to gains. Ti = 0 switches the integral off */
  function gains(c, form) {
    return form === 'par' ? { kp: c.p, ki: c.i, kd: c.d } : { kp: c.p, ki: c.i > 0 ? c.p / c.i : 0, kd: c.p * c.d };
  }

  /* ISA PID, derivative on PV with a first-order filter, integral after the output (as in the reference). of() gives its settings */
  function makePid(S, of, Ts, u0, y0) {
    let c,
      kp,
      ki,
      kd,
      iLo,
      iHi,
      I = u0,
      D = 0,
      yPrev = y0,
      p,
      i,
      d,
      form;
    /* Settings are read on every call, as a PLC block reads its inputs */
    const parts = (sp, y) => {
      c = of();
      if (c.p !== p || c.i !== i || c.d !== d || S.form !== form) {
        ({ p, i, d } = c);
        form = S.form;
        ({ kp, ki, kd } = gains(c, form));
      }
      iLo = c.imin === null ? -Infinity : c.imin;
      iHi = c.imax === null ? Infinity : c.imax;
      const Tf = c.n > 0 && kp > 0 ? kd / kp / c.n : 0;
      let e = sp - y;
      if (c.db > 0) e = Math.sign(e) * Math.max(0, Math.abs(e) - c.db);
      D = kd > 0 ? (Tf * D - kd * (y - yPrev)) / (Tf + Ts) : 0;
      yPrev = y;
      return e;
    };
    /* ff = feedforward, added to the output. stop = 1 or -1: the controller below is at its upper or lower limit */
    return {
      auto(sp, y, ff = 0, stop = 0) {
        const e = parts(sp, y),
          v = kp * e + I + D + ff,
          u = clamp(v, c.umin, c.umax),
          inc = ki * Ts * e;
        const pushing = (v > c.umax && inc > 0) || (v < c.umin && inc < 0) || stop * inc > 0;
        if (!(c.aw && pushing)) I = clamp(I + inc, iLo, iHi);
        return u;
      },
      /* Manual: the integral tracks the output, so the return to automatic is bumpless */
      manual(um, sp, y, ff = 0) {
        const e = parts(sp, y),
          u = clamp(um, c.umin, c.umax);
        if (ki > 0) I = clamp(u - kp * e - D - ff, iLo, iHi);
        else I = u - kp * e - D - ff;
        return u;
      },
    };
  }

  /* Valve: sticks until |command - stem| exceeds the stiction band, then travels to the command;
     backlash is free play between the stem and the plug */
  function makeValve(S, x0) {
    let stem = x0,
      plug = x0,
      moving = false;
    return (cmd, dt) => {
      const v = S.valve,
        gap = cmd - stem;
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

  /* Stream through the valve in % of the full one, at a constant pressure drop: straight, or equal percentage
     with rangeability 50 that shuts off completely. slope = how much stream 1 % of travel gives at this opening */
  const RNG = 50,
    eq = (S) => S.valve.ch === 'eq';
  const flow = (S, x) => (eq(S) ? (100 * (RNG ** (x / 100) - 1)) / (RNG - 1) : x);
  const open = (S, q) => (eq(S) ? (100 * Math.log(1 + (q * (RNG - 1)) / 100)) / Math.log(RNG) : q);
  const slope = (S, x) => (eq(S) ? (RNG ** (x / 100) * Math.log(RNG)) / (RNG - 1) : 1);

  /* A real process has a natural end: with the actuator closed PV settles at PROC.zero (no flow, no pressure, air temperature).
     Then the starting output follows from sp0 and K. Otherwise the object is linear around sp0 and u0 */
  const zeroOf = (S) => (S.obj.type === 'self' ? (PROC[S.proc]?.zero ?? null) : null);
  const startOut = (S) =>
    S.proc === 'drum' ? open(S, S.obj.ld0) : zeroOf(S) === null ? S.act.u0 : open(S, clamp((S.act.sp0 - zeroOf(S)) / S.obj.K, 0, 100));
  /* What the process gets from the valve. Where nothing is known about the full stream, K holds at the starting opening x0 */
  const stream = (S, x0) =>
    !eq(S) ? (x) => x : zeroOf(S) !== null ? (x) => flow(S, x) : (x) => x0 + (flow(S, x) - flow(S, x0)) / slope(S, x0);
  /* Change of PV from 1 % of travel at opening x, and the opening that holds a given PV (null = out of reach) */
  const gainAt = (S, x) => S.obj.K * (zeroOf(S) === null ? slope(S, x) / slope(S, startOut(S)) : slope(S, x));
  function openFor(S, pv) {
    const x0 = startOut(S),
      q = zeroOf(S) !== null ? (pv - zeroOf(S)) / S.obj.K : flow(S, x0) + ((pv - S.act.sp0) / S.obj.K) * slope(S, x0);
    return q >= 0 && q <= 100 ? open(S, q) : null;
  }
  const slower = (o) => Math.max(o.T, o.T2 ?? o.T),
    faster = (o) => Math.min(o.T, o.T2 ?? o.T);

  /* One closed loop: object, controller, valve and history. Every step reads S, so run() computes a whole
     chart at once and the live mode changes parameters on the fly.
     ov overrides the planned setpoint, load, mode and manual output; null means "as planned".
     live keeps a limited history and drops the oldest half when it is full.
     free = deviations from the working point: no ends of a scale. step() returns PV. */
  const EPS = 1e-9;
  /* The structure of the controller: a flow controller inside, a measured load added to the output */
  const hasFlow = (c) => c.sch === 'cas' || c.sch === 'both',
    hasLoad = (c) => c.sch === 'ff' || c.sch === 'both';
  const isTank = (S) => S.proc === 'level' || S.proc === 'tank';
  function makeLoop(S, which, { ov = {}, live = false, free = false } = {}) {
    const Ts = S.meas.ts,
      dur = S.act.dur,
      x0 = startOut(S),
      y0 = S.act.sp0;
    const ticks = Math.ceil(dur / Ts - EPS);
    const want = Math.max(1, Math.ceil(Ts / Math.min(dur / 2000, S.obj.type === 'self' ? faster(S.obj) / 40 : Infinity) - EPS));
    const n = Math.min(want, Math.max(1, Math.floor(200000 / ticks))),
      dt = Ts / n,
      N = ticks * n;
    const cap = live ? Math.min(600000, 8 * N + 8) : N + 1;
    const H = {};
    for (const k of ['t', 'sp', 'pv', 'pvm', 'u', 'pos', 'inp']) H[k] = new Float64Array(cap);
    let j = 0,
      base = 0,
      len = 0; /* H[k][i] holds step base + i */
    const multi = !!PROC[S.proc].multi;
    if (multi) for (const k of ['f', 'ld']) H[k] = new Float64Array(cap);
    const { t: ht, sp: hsp, pv: hpv, pvm: hpvm, u: hu, pos: hpos, inp: hinp, f: hf, ld: hld } = H;
    /* Share of the way to the target covered in one step; the last value of every place k is kept */
    const memo = [],
      pace = (T, k) => {
        if (memo[k] !== T) {
          memo[k] = T;
          memo[k + 1] = -Math.expm1(-dt / T);
        }
        return memo[k + 1];
      };

    const noise = noiseGen(),
      move = makeValve(S, x0),
      thru = multi ? (x) => flow(S, x) : stream(S, x0),
      v0 = thru(x0),
      z = zeroOf(S),
      q0 = flow(S, x0) / slope(S, x0);
    /* The sensor cannot show less than 0 or more than 100 %. Flow noise comes from the stream and fades with it */
    const ends = free ? (v) => v : (v) => clamp(v, 0, 100),
      sensor = () => ends(y + nz * (S.proc === 'flow' ? clamp(y / 10, 0, 1) : 1));
    let y = y0,
      first = y0,
      nz = noise(S.meas.noise),
      out = x0,
      travel = 0,
      iae = 0,
      err = 0,
      pos = x0;
    const pid = makePid(S, () => S[which], Ts, x0, sensor());
    /* The flow controller and what the measured flow and the load do to the process */
    const own = {
      get p() {
        return S[which].p2;
      },
      get i() {
        return S[which].i2;
      },
      get umin() {
        return S[which].umin;
      },
      get umax() {
        return S[which].umax;
      },
      get aw() {
        return S[which].aw;
      },
      d: 0,
      n: 0,
      db: 0,
      imin: null,
      imax: null,
    };
    const pid2 = multi && makePid(S, () => own, Ts, x0, v0),
      noise2 = noiseGen(20261225);
    let fq = v0 /* the flow */,
      nq = 0,
      stop = 0,
      was = null,
      mass = y0,
      swell = 0,
      shrink = 0;
    /* A new structure takes over without a bump, as after the manual mode: the upper controller follows the flow, the lower one the output */
    function twoLoops(sp, d, man, um) {
      const c = S[which],
        inside = hasFlow(c),
        ff = hasLoad(c) ? c.kf * d : 0,
        fm = clamp(fq + nq, 0, 100),
        y = sensor();
      if (man || c.sch !== was) {
        const u = pid2.manual(man ? um : out, fm, fm);
        pid.manual(inside ? fm : u, sp, y, ff);
        stop = 0;
        was = c.sch;
        return u;
      }
      if (!inside) {
        const u = pid.auto(sp, y, ff);
        pid2.manual(u, fm, fm);
        return u;
      }
      const u = pid2.auto(pid.auto(sp, y, ff, stop), fm);
      stop = u >= c.umax ? 1 : u <= c.umin ? -1 : 0;
      return u;
    }

    const planMan = (a, t) => a.mode === 'man' || (a.mode === 'win' && t >= a.t1 - EPS && t < a.t2 - EPS);
    const planOut = (a, t) => (a.mode === 'win' || t >= a.t0 - EPS ? a.um : x0);
    const input = (i) => (i < 0 ? v0 : hinp[Math.max(0, i - base)]);
    const now = { t: 0, sp: y0, d: 0, d2: 0, man: ov.man ?? planMan(S.act, 0), um: x0 };
    const events = [],
      win = { sp: null, dev: null, sup: null };

    /* Metric windows open at a setpoint or load change and close at the next event */
    function track(t, sp, d, d2, man, um) {
      const dSp = sp !== now.sp,
        dLoad = d !== now.d,
        dSup = d2 !== now.d2,
        dMode = man !== now.man;
      if (dSp || dLoad || dSup || dMode) {
        /* A second setpoint change before PV could react belongs to the same step */
        const same = dSp && !dLoad && !dSup && !dMode && win.sp && win.sp.end === null && t - win.sp.t0 < S.obj.L - EPS;
        for (const w of [win.sp, win.dev, win.sup]) if (w && w.end === null) w.end = t;
        if (dSp && !man) {
          const from = same ? win.sp.from : now.sp;
          win.sp = from === sp ? null : { from, to: sp, t0: t, top: -Infinity, last: t, end: null };
        }
        if (dLoad && !man) win.dev = { max: 0, end: null };
        if (dSup && !man) win.sup = { max: 0, end: null };
        if (dSp) events.push({ t, k: 'sp', v: sp });
        if (dLoad) events.push({ t, k: 'd', v: d });
        if (dSup) events.push({ t, k: 'd2', v: d2 });
        if (dMode) events.push({ t, k: man ? 'man' : 'auto' });
      }
      if (man && !dMode && um !== now.um) events.push({ t, k: 'um', v: um });
      now.t = t;
      now.sp = sp;
      now.d = d;
      now.d2 = d2;
      now.man = man;
      now.um = um;
      const w = win.sp;
      if (w && w.end === null) {
        w.top = Math.max(w.top, Math.sign(w.to - w.from) * (y - w.to));
        if (Math.abs(y - w.to) > 0.02 * Math.abs(w.to - w.from)) w.last = t;
      }
      for (const v of [win.dev, win.sup]) if (v && v.end === null) v.max = Math.max(v.max, Math.abs(y - sp));
    }

    function step() {
      if (len === cap) {
        const h = cap >> 1;
        for (const k in H) H[k].copyWithin(0, h);
        base += h;
        len -= h;
        while (events.length && events[0].t < base * dt) events.shift();
      }
      const a = S.act,
        o = S.obj,
        t = j * dt;
      const sp = ov.sp ?? (t >= a.tsp - EPS ? a.sp1 : a.sp0),
        d = ov.d ?? (t >= a.td - EPS ? a.d : 0),
        load = Math.max(0, o.ld0 + d),
        d2 = multi ? (ov.d2 ?? (t >= a.td2 - EPS ? a.d2 : 0)) : 0,
        man = ov.man ?? planMan(a, t);
      let um = now.um;
      if (j % n === 0) {
        if (j) nz = noise(S.meas.noise);
        if (multi) nq = noise2(S.meas.noise);
        /* Switched to manual by hand: the output stays where it was until a value is given */
        if (man) um = ov.um ?? (ov.man ? out : planOut(a, t));
        out = multi ? twoLoops(sp, load - o.ld0, man, um) : man ? pid.manual(um, sp, sensor()) : pid.auto(sp, sensor());
      }
      track(t, sp, d, d2, man, um);
      const p = move(out, dt);
      travel += Math.abs(p - pos);
      pos = p;
      iae += err * dt;
      err = Math.abs(sp - y);
      ht[len] = t;
      hsp[len] = sp;
      hpv[len] = y;
      hpvm[len] = sensor();
      hu[len] = out;
      hpos[len] = p;
      /* The load acts through the stream: nothing passes a closed valve. The outflow of a tank cannot turn back */
      const fl = thru(p);
      if (multi) {
        hf[len] = hinp[len] = fq;
        hld[len] = load;
        fq += pace(o.Tq, 4) * (fl * Math.sqrt(1 + d2 / 100) - fq);
      } else hinp[len] = fl + (z !== null ? d * (v0 > 0 ? Math.min(1, fl / v0) : 1) : isTank(S) ? Math.min(d, q0) : d);
      len++;
      /* Dead time falls between two samples: weight both */
      const q = o.L / dt,
        qn = Math.ceil(q - EPS),
        f = Math.max(0, qn - q),
        i = j - qn;
      const v = f ? (1 - f) * input(i) + f * input(i + 1) : input(i);
      if (S.proc === 'drum') {
        /* The water follows the difference of the flows. More steam makes the bubbles swell, more cold water makes them shrink */
        mass += o.kr * (v - load) * dt;
        swell += pace(o.Ts, 0) * (o.sw * (load - o.ld0) - swell);
        shrink += pace(o.Ts, 0) * (o.sh * (v - v0) - shrink);
        y = ends(mass + swell - shrink);
        mass = y - swell + shrink;
      } else if (o.type === 'self') {
        let to = z !== null ? z + o.K * Math.max(0, v) : y0 + o.K * (v - x0);
        if (multi) to = z + (to - z) * (o.ld0 / Math.max(5, load)); /* the same heat for more product */
        if (!free) to = Math.max(0, to);
        if (o.pre) to = first -= Math.expm1(-dt / o.pre) * (to - first); /* a second lag, before the main one */
        /* PV may fall slower than it rises */
        y += to < y ? pace(o.T2 ?? o.T, 2) * (to - y) : pace(o.T, 0) * (to - y);
      } else y = ends(y + o.kr * (v - x0) * dt);
      j++;
      return y;
    }

    /* PV without noise. open = the window still runs */
    function metrics() {
      const w = win.sp,
        r = { os: null, ts: null, dev: win.dev && win.dev.max, sup: win.sup && win.sup.max, open: false };
      if (w) {
        const end = w.end ?? now.t;
        r.os = Math.max(0, (w.top / Math.abs(w.to - w.from)) * 100);
        r.ts = w.last - w.t0 < 0.98 * (end - w.t0) ? w.last - w.t0 : Infinity;
        r.open = w.end === null;
      }
      return r;
    }
    /* History from time t0 on, without copying */
    function view(t0 = 0) {
      const from = Math.max(0, Math.min(len - 1, Math.floor(t0 / dt) - base)),
        r = { dt, travel, iae, events, metrics: metrics() };
      for (const k in H) r[k] = H[k].subarray(from, len);
      return r;
    }
    return { step, view, now, dt, N };
  }

  function run(S, which) {
    const loop = makeLoop(S, which);
    for (let i = 0; i <= loop.N; i++) loop.step();
    const r = loop.view();
    r.metrics.step = S.act.mode === 'man' ? stepTest(S, r.t, r.pv) : null;
    return r;
  }

  /* The same loop in deviations from the working point: the curves of the calculator and the pictures of the handbook.
     H = length, ts = controller sample. A tank has kr instead of K and T; pre = a second lag; st = stiction.
     sp, d = [time, value]; man = [time, output] without the controller; start = PV and setpoint at the beginning */
  function trial({
    H,
    ts,
    K = 1,
    T = 10,
    L = 2,
    kr = 0,
    pre = 0,
    Kp = 1,
    Ti = Infinity,
    Td = 0,
    N = 10,
    umin = -Infinity,
    umax = Infinity,
    aw = true,
    st = 0,
    noise = 0,
    start = 0,
    sp = [0, start],
    d = [0, 0],
    man = null,
  }) {
    const S = base({
      obj: { type: kr ? 'int' : 'self', K, T, L, kr, pre },
      valve: { st },
      meas: { noise, ts },
      A: ctl(Kp, isFinite(Ti) ? Ti : 0, Td, { umin, umax, n: N, aw }),
      act: {
        sp0: start,
        sp1: sp[1],
        tsp: sp[0],
        u0: start / K,
        d: d[1],
        td: d[0],
        dur: H,
        mode: man ? 'man' : 'auto',
        t0: man?.[0],
        um: man?.[1],
      },
    });
    const loop = makeLoop(S, 'A', { free: true });
    let i = 0;
    while (i <= loop.N && Math.abs(loop.step()) < 1e4) i++;
    return Object.assign(loop.view(), { unstable: i <= loop.N });
  }

  /* A manual run is a step test: gain and time to 63 %, or the slope of an integrating process */
  function stepTest(S, t, pv) {
    const { act: a, obj } = S;
    const end = t[t.length - 1],
      dt = t[1],
      to = a.d && a.td > a.t0 ? Math.min(a.td, end) : end;
    const at = (x) => Math.min(pv.length - 1, Math.round(x / dt));
    if (a.um === startOut(S) || a.t0 + obj.L + 2 * dt >= to || (a.d && a.td <= a.t0)) return null;
    const i = at(to),
      i0 = at(a.t0 + obj.L + dt),
      d = pv[i] - a.sp0;
    if (obj.type === 'int') return pv[i] === pv[i0] ? null : { slope: (pv[i] - pv[i0]) / (t[i] - t[i0]) };
    /* Only a settled curve gives a true gain */
    if (Math.abs(d) < 1e-6 || to - a.t0 - obj.L <= 5 * slower(obj)) return null;
    return { d, t63: t[pv.findIndex((v) => Math.abs(v - a.sp0) >= 0.632 * Math.abs(d))] - a.t0 };
  }

  return { run, trial, gains, makeLoop, zeroOf, startOut, flow, slope, gainAt, openFor, faster, hasFlow, hasLoad };
})();

/* ---------- scenarios ---------- */
const ctl = (p, i, d, more) => ({ p, i, d, umin: 0, umax: 100, imin: null, imax: null, n: 10, db: 0, aw: true, ...more });
const base = (o) => ({
  form: 'isa',
  unit: o.unit || 's',
  proc: o.proc || 'any',
  obj: { type: 'self', K: 2, T: 10, T2: null, L: 2, kr: 0.1, ...o.obj },
  A: o.A,
  B: o.B,
  valve: { ch: 'lin', rate: null, st: 0, bl: 0, ...o.valve },
  meas: { noise: 0, ts: 0.1, ...o.meas },
  act: { sp0: 40, sp1: 50, tsp: 5, u0: 30, d: -10, td: 70, mode: 'auto', um: 40, t0: 5, t1: 30, t2: 45, dur: 130, ...o.act },
});
/* What the process looks like: scale of PV, actuator and load. The loop itself runs in %.
   zero = PV in % with the actuator closed */
const PROC = {
  any: { hi: 100, u: '%', dg: 1, act: 'Клапан', load: 'сдвиг на входе объекта' },
  flow: { hi: 100, u: 'м³/ч', dg: 1, zero: 0, act: 'Клапан', load: 'например, напор перед клапаном' },
  press: { hi: 16, u: 'бар', dg: 2, zero: 0, act: 'Клапан', load: 'например, отбор пара' },
  level: { hi: 4, u: 'м', dg: 2, act: 'Клапан', load: 'например, расход из бака' },
  tank: { hi: 100, u: '%', dg: 1, act: 'Клапан', load: 'например, расход из бака' } /* a tank of unknown height */,
  temp: { hi: 200, u: '°C', dg: 1, zero: 10, act: 'Клапан', load: 'например, тепловая нагрузка' },
  draft: { hi: 100, u: 'Па', dg: 1, zero: 0, act: 'Дымосос', load: 'например, подача воздуха' },
  /* multi = the flow through the valve and the load are measured, so a cascade and a feedforward can be built */
  exch: {
    hi: 200,
    u: '°C',
    dg: 1,
    zero: 10,
    multi: 1,
    spd: 20,
    act: 'Клапан',
    load: 'расход продукта',
    sup: 'давление пара',
    flow: 'пар',
    use: 'продукт',
  },
  drum: {
    lo: -300,
    hi: 300,
    u: 'мм',
    dg: 0,
    multi: 1,
    spd: 20,
    act: 'Клапан',
    load: 'расход пара',
    sup: 'давление воды',
    flow: 'вода',
    use: 'пар',
  },
};
const SCN = [
  {
    id: 'flow',
    proc: 1,
    name: 'Расход',
    see: 'Быстрый и шумный контур: T = 2 с, L = 0,5 с, клапан проходит весь ход за 5 с. У B Kp в 2,5 раза больше: он быстрее, но раскачивает расход и сильнее гоняет клапан из-за шума.',
    make: () =>
      base({
        proc: 'flow',
        obj: { K: 1, T: 2, L: 0.5 },
        A: ctl(1, 2.5, 0),
        B: ctl(2.5, 2.5, 0),
        valve: { rate: 20 },
        meas: { noise: 0.5 },
        act: { sp0: 40, sp1: 60, u0: 40, um: 50, d: -10, td: 35, t1: 20, t2: 30, dur: 60 },
      }),
  },
  {
    id: 'press',
    proc: 1,
    name: 'Давление',
    see: 'Давление пара в коллекторе: ёмкость сглаживает, T = 40 с, L = 3 с, поэтому Kp большой. У B Kp вдвое больше, чем у A.',
    make: () =>
      base({
        proc: 'press',
        obj: { K: 1.2, T: 40, L: 3 },
        A: ctl(5.5, 24, 0),
        B: ctl(11, 24, 0),
        valve: { rate: 10 },
        meas: { noise: 0.1 },
        act: { sp0: 60, sp1: 65, u0: 50, um: 55, d: -10, td: 120, t1: 60, t2: 90, dur: 220 },
      }),
  },
  {
    id: 'tank',
    proc: 1,
    name: 'Уровень',
    see: 'Интегрирующий объект: при разнице притока и расхода в 10 % уровень уходит на 1 % шкалы в минуту. У B интеграл намного сильнее, и уровень качается.',
    make: () =>
      base({
        proc: 'level',
        unit: 'min',
        obj: { type: 'int', kr: 0.1, L: 0.2 },
        A: ctl(4, 10, 0),
        B: ctl(4, 1.2, 0),
        valve: { rate: 200 },
        meas: { noise: 0.2, ts: 0.05 },
        act: { sp0: 50, sp1: 60, u0: 50, um: 55, d: -20, td: 50, dur: 100 },
      }),
  },
  {
    id: 'temp',
    proc: 1,
    name: 'Температура',
    see: 'Медленный объект с заметным запаздыванием: T = 8 мин, L = 1,2 мин. A: PID, производная притормаживает перед уставкой. B: PI с тем же Kp, без производной.',
    make: () =>
      base({
        proc: 'temp',
        unit: 'min',
        obj: { K: 1, T: 8, L: 1.2 },
        A: ctl(3.6, 8.8, 0.4),
        B: ctl(3.6, 8.8, 0),
        valve: { rate: 200 },
        meas: { noise: 0.03, ts: 0.05 },
        act: { sp0: 50, sp1: 60, u0: 40, um: 50, d: -10, td: 45, dur: 90 },
      }),
  },
  {
    id: 'draft',
    proc: 1,
    name: 'Разрежение',
    see: 'Разрежение в топке держит дымосос: быстрый объект и сильный шум, а привод разгоняется не быстрее 5 % в секунду. B втрое сильнее A, но упирается в скорость привода и раскачивается.',
    make: () =>
      base({
        proc: 'draft',
        obj: { K: 1, T: 3, L: 0.6 },
        A: ctl(1, 3.5, 0),
        B: ctl(3, 3.5, 0),
        valve: { rate: 5 },
        meas: { noise: 0.7 },
        act: { sp0: 50, sp1: 60, u0: 50, um: 60, d: -10, td: 40, t1: 25, t2: 35, dur: 70 },
      }),
  },
  {
    id: 'exch',
    proc: 2,
    name: 'Теплообменник',
    see: 'Коэффициенты одинаковые, возмущений два: на 250 с вырос расход продукта, на 500 с упал перепад на клапане. A: расход продукта сразу прибавляет пар, а падение перепада гасит регулятор расхода. B ждёт, пока изменится температура.',
    make: () =>
      base({
        proc: 'exch',
        obj: { K: 1, T: 60, L: 8, Tq: 2, ld0: 50 },
        A: ctl(2.2, 65, 0, { sch: 'both', p2: 0.6, i2: 3, kf: 0.8 }),
        B: ctl(2.2, 65, 0, { sch: 'one', p2: 0.6, i2: 3, kf: 0.8 }),
        valve: { rate: 10 },
        meas: { noise: 0.1, ts: 0.5 },
        act: { sp0: 50, sp1: 55, tsp: 20, um: 50, d: 20, td: 250, d2: -40, td2: 500, t0: 20, t1: 100, t2: 200, dur: 750 },
      }),
  },
  {
    id: 'drum',
    proc: 2,
    name: 'Уровень в барабане',
    see: 'Расход пара вырос, давление упало, пузырей под водой стало больше, и уровень поднялся, хотя воды в котле убывает. Один импульс верит уровню и прикрывает воду, поэтому потом уровень проваливается намного глубже. Три импульса сразу ведут воду за паром и замечают упавший перепад на клапане.',
    make: () =>
      base({
        proc: 'drum',
        obj: { type: 'int', kr: 0.012, L: 2, Tq: 2, ld0: 50, sw: 0.6, sh: 0.25, Ts: 10 },
        A: ctl(2, 180, 0, { sch: 'both', p2: 0.6, i2: 3, kf: 1 }),
        B: ctl(2, 180, 0, { sch: 'one', p2: 0.6, i2: 3, kf: 1 }),
        valve: { rate: 5 },
        meas: { noise: 0.2, ts: 0.5 },
        act: { sp0: 50, sp1: 50, tsp: 0, um: 55, d: 20, td: 60, d2: -40, td2: 700, t0: 60, t1: 100, t2: 200, dur: 1200 },
      }),
  },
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
    id: 'eqv',
    name: 'Нелинейный клапан',
    see: 'Уставка идёт с 20 на 70 %, и клапан открывается с 61 до 91 %. Там он действует втрое сильнее. У A Kp подобран для малого открытия, и наверху контур раскачивается. B подобран по наибольшему усилению и спокоен везде. Клапан здесь равнопроцентный. Поставьте в настройках модели линейный: успокоится и A.',
    make: () =>
      base({
        proc: 'flow',
        obj: { K: 1, T: 2, L: 0.5 },
        A: ctl(2, 2, 0),
        B: ctl(0.7, 2, 0),
        valve: { ch: 'eq', rate: 20 },
        meas: { noise: 0.3 },
        act: { sp0: 20, sp1: 70, u0: 40, um: 70, d: -10, td: 35, t1: 20, t2: 30, dur: 60 },
      }),
  },
  {
    id: 'heat',
    name: 'Нагрев и остывание',
    see: 'Печь греется с T = 8 мин, а остывает с T = 24 мин. A греет резко и перегревает, а лишнее тепло уходит втрое медленнее. B подходит к уставке без перегрева и успокаивается раньше, хотя Kp у него меньше.',
    make: () =>
      base({
        proc: 'temp',
        unit: 'min',
        obj: { K: 1, T: 8, T2: 24, L: 1.2 },
        A: ctl(5, 5, 0),
        B: ctl(3, 9, 0),
        valve: { rate: 200 },
        meas: { noise: 0.03, ts: 0.05 },
        act: { sp0: 50, sp1: 60, u0: 40, um: 50, d: -10, td: 60, dur: 120 },
      }),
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
    name: 'Качания уровня',
    see: 'Уровень сам не останавливается: пока приток не равен расходу, он растёт или падает. Kp одинаковый, но у B интеграл в 10 раз сильнее, и уровень медленно качается.',
    make: () =>
      base({
        proc: 'level',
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
