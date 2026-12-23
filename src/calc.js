(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const INF = Infinity;
  const state = { src: 'step', goal: 'bal', type: 'auto', form: 'isa', unit: 's' };
  const UNITS = { s: { n: 'с', sec: 1 }, min: { n: 'мин', sec: 60 }, h: { n: 'ч', sec: 3600 } };
  const PRESETS = {
    // time in seconds
    flow: { name: 'расход жидкости', type: 'PI', Kp: 0.5, Ti: 8, Td: 0 },
    lpress: { name: 'давление жидкости', type: 'PI', Kp: 1, Ti: 15, Td: 0 },
    gpress: { name: 'давление газа', type: 'PI', Kp: 4, Ti: 120, Td: 0 },
    levelavg: { name: 'усредняющий уровень', type: 'PI', Kp: 1.5, Ti: 1200, Td: 0 },
    level: { name: 'точный уровень', type: 'PI', Kp: 4, Ti: 300, Td: 0 },
    temp: { name: 'температура', type: 'PID', Kp: 2, Ti: 240, Td: 50 },
    speed: { name: 'скорость двигателя', type: 'PI', Kp: 1.5, Ti: 0.3, Td: 0 },
  };
  const U = () => UNITS[state.unit];
  const FIELDS = [
    '#u0',
    '#u1',
    '#y0',
    '#y1',
    '#idT28',
    '#idT63',
    '#inK',
    '#inT',
    '#inL',
    '#lvU0',
    '#lvU1',
    '#lvY0',
    '#lvY1',
    '#lvT',
    '#lvL',
    '#lvJump',
    '#lvMax',
    '#inKu',
    '#inPu',
    '#rlD',
    '#rlA',
    '#inN',
    '#inUmax',
  ];
  const GOALS = {
    smooth: { name: 'Плавно', mult: 3, color: '--s3' },
    bal: { name: 'Сбалансированно', mult: 1.5, color: '--s1' },
    fast: { name: 'Быстро', mult: 0.7, color: '--s2' },
  };

  /* Level: how many times the gain exceeds the least one that keeps the tank within its margin */
  const LVL = { smooth: 1, bal: 2, fast: 4 };

  /* ---------- helpers ---------- */
  function fmt(x, d = 3) {
    if (x === INF) return '∞';
    if (x === null || x === undefined || !isFinite(x)) return '—';
    const a = Math.abs(x);
    let s;
    if (a === 0) s = '0';
    else if (a >= 1000) s = x.toFixed(0);
    else if (a >= 100) s = x.toFixed(1);
    else if (a >= 10) s = x.toFixed(2);
    else s = x.toPrecision(d);
    if (s.includes('.') && !s.includes('e')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('.', window.pidApp.dec);
  }
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 1800);
  }
  async function copyText(txt, okMsg) {
    try {
      await navigator.clipboard.writeText(txt);
      toast(okMsg);
    } catch (e) {
      toast('Не удалось скопировать: выделите текст вручную');
    }
  }
  /* The fields are text: a numeric field of the browser drops the comma when its language is English, 5,5 became 55 */
  const toNum = (s) => {
    const t = s.replace(/\s/g, '').replace(',', '.').replace('−', '-');
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
  };
  const num = (id) => toNum($(id).value);
  const put = (id, x) => {
    $(id).value = String(x).replace(/[.,]/, window.pidApp.dec);
  };

  function ultimate(K, T, L) {
    let lo = 1e-12,
      hi = Math.PI / L;
    for (let i = 0; i < 200; i++) {
      const w = (lo + hi) / 2;
      if (Math.atan(w * T) + w * L - Math.PI > 0) hi = w;
      else lo = w;
    }
    const w = (lo + hi) / 2;
    return { Ku: Math.sqrt(1 + (w * T) ** 2) / K, Pu: (2 * Math.PI) / w };
  }
  const s2i = (Kc, Ti, Td) => ({ Kp: Kc * (1 + Td / Ti), Ti: Ti + Td, Td: (Ti * Td) / (Ti + Td) });

  /* ---------- SIMC (main recommendation) ---------- */
  function simc(m, type, lam) {
    if (type === 'PI') return { Kp: m.T / (m.K * (lam + m.L)), Ti: Math.min(m.T, 4 * (lam + m.L)), Td: 0 };
    return s2i((m.T + m.L / 3) / (m.K * (lam + m.L)), Math.min(m.T + m.L / 3, 4 * (lam + m.L)), m.L / 3);
  }

  /* ---------- all methods (comparison) ---------- */
  const METHODS = [
    { id: 'simc', name: 'SIMC (Скогестад), λ = L', need: 'model', int: 1, PI: (m) => simc(m, 'PI', m.L), PID: (m) => simc(m, 'PID', m.L) },
    {
      id: 'amigo',
      name: 'AMIGO (Острём–Хэгглунд)',
      need: 'model',
      int: 1,
      PI: (m) => ({
        Kp: 0.15 / m.K + ((0.35 - (m.L * m.T) / (m.L + m.T) ** 2) * m.T) / (m.K * m.L),
        Ti: 0.35 * m.L + (13 * m.L * m.T * m.T) / (m.T * m.T + 12 * m.L * m.T + 7 * m.L * m.L),
        Td: 0,
      }),
      PID: (m) => ({
        Kp: (0.2 + (0.45 * m.T) / m.L) / m.K,
        Ti: ((0.4 * m.L + 0.8 * m.T) / (m.L + 0.1 * m.T)) * m.L,
        Td: (0.5 * m.L * m.T) / (0.3 * m.L + m.T),
      }),
    },
    {
      id: 'imc',
      name: 'IMC (Ривера–Морари)',
      need: 'model',
      PI: (m) => {
        const l = 1.7 * m.L;
        return { Kp: (2 * m.T + m.L) / (2 * m.K * l), Ti: m.T + m.L / 2, Td: 0 };
      },
      PID: (m) => {
        const l = m.L;
        return { Kp: (2 * m.T + m.L) / (2 * m.K * (l + m.L)), Ti: m.T + m.L / 2, Td: (m.T * m.L) / (2 * m.T + m.L) };
      },
    },
    { id: 'lambda', name: 'Лямбда-настройка, λ = T', need: 'model', PI: (m) => ({ Kp: m.T / (m.K * (m.T + m.L)), Ti: m.T, Td: 0 }) },
    {
      id: 'zn-s',
      name: 'Циглер–Никольс, кривая разгона',
      need: 'model',
      int: 1,
      PI: (m) => ({ Kp: (0.9 * m.T) / (m.K * m.L), Ti: m.L / 0.3, Td: 0 }),
      PID: (m) => ({ Kp: (1.2 * m.T) / (m.K * m.L), Ti: 2 * m.L, Td: 0.5 * m.L }),
    },
    {
      id: 'zn-u',
      name: 'Циглер–Никольс, по Ku и Pu',
      need: 'ult',
      PI: (m) => ({ Kp: 0.45 * m.Ku, Ti: m.Pu / 1.2, Td: 0 }),
      PID: (m) => ({ Kp: 0.6 * m.Ku, Ti: m.Pu / 2, Td: m.Pu / 8 }),
    },
    {
      id: 'tl',
      name: 'Тирес–Люйбен',
      need: 'ult',
      PI: (m) => ({ Kp: m.Ku / 3.2, Ti: 2.2 * m.Pu, Td: 0 }),
      PID: (m) => ({ Kp: m.Ku / 2.2, Ti: 2.2 * m.Pu, Td: m.Pu / 6.3 }),
    },
    { id: 'pessen', name: 'Пессен', need: 'ult', PID: (m) => ({ Kp: 0.7 * m.Ku, Ti: m.Pu / 2.5, Td: 0.15 * m.Pu }) },
    { id: 'so', name: 'ZN «небольшое перерегулирование»', need: 'ult', PID: (m) => ({ Kp: 0.33 * m.Ku, Ti: m.Pu / 2, Td: m.Pu / 3 }) },
    { id: 'no', name: 'ZN «без перерегулирования»', need: 'ult', PID: (m) => ({ Kp: 0.2 * m.Ku, Ti: m.Pu / 2, Td: m.Pu / 3 }) },
    {
      id: 'cc',
      name: 'Коэн–Кун',
      need: 'model',
      PI: (m) => {
        const r = m.L / m.T;
        return { Kp: (1 / m.K) * (1 / r) * (0.9 + r / 12), Ti: (m.L * (30 + 3 * r)) / (9 + 20 * r), Td: 0 };
      },
      PID: (m) => {
        const r = m.L / m.T;
        return { Kp: (1 / m.K) * (1 / r) * (4 / 3 + r / 4), Ti: (m.L * (32 + 6 * r)) / (13 + 8 * r), Td: (4 * m.L) / (11 + 2 * r) };
      },
    },
    {
      id: 'chr-s0',
      name: 'CHR: уставка, 0 %',
      need: 'model',
      PI: (m) => ({ Kp: 0.35 / m.a, Ti: 1.2 * m.T, Td: 0 }),
      PID: (m) => ({ Kp: 0.6 / m.a, Ti: m.T, Td: 0.5 * m.L }),
    },
    {
      id: 'chr-s20',
      name: 'CHR: уставка, 20 %',
      need: 'model',
      PI: (m) => ({ Kp: 0.6 / m.a, Ti: m.T, Td: 0 }),
      PID: (m) => ({ Kp: 0.95 / m.a, Ti: 1.4 * m.T, Td: 0.47 * m.L }),
    },
    {
      id: 'chr-d0',
      name: 'CHR: возмущение, 0 %',
      need: 'model',
      int: 1,
      PI: (m) => ({ Kp: 0.6 / m.a, Ti: 4 * m.L, Td: 0 }),
      PID: (m) => ({ Kp: 0.95 / m.a, Ti: 2.4 * m.L, Td: 0.42 * m.L }),
    },
    {
      id: 'chr-d20',
      name: 'CHR: возмущение, 20 %',
      need: 'model',
      int: 1,
      PI: (m) => ({ Kp: 0.7 / m.a, Ti: 2.3 * m.L, Td: 0 }),
      PID: (m) => ({ Kp: 1.2 / m.a, Ti: 2 * m.L, Td: 0.42 * m.L }),
    },
  ];

  /* ---------- analysis ---------- */
  /* About n points of a long record, for drawing */
  const thin = (a, n) => {
    const every = Math.max(1, Math.floor(a.length / n)),
      out = [];
    for (let i = 0; i < a.length; i += every) out.push(a[i]);
    return out;
  };
  function maxSens(m, p, N) {
    let Ms = 0;
    const w0 = m.int ? 1e-3 / (m.tau + (isFinite(p.Ti) ? p.Ti : 0)) : 1e-3 / (m.T + m.L),
      w1 = 200 / m.L,
      n = 2500;
    for (let i = 0; i < n; i++) {
      const w = w0 * Math.pow(w1 / w0, i / (n - 1));
      let cr = p.Kp,
        ci = 0;
      if (isFinite(p.Ti)) ci -= p.Kp / (w * p.Ti);
      if (p.Td > 0) {
        const tf = p.Td / N,
          den = 1 + w * w * tf * tf;
        cr += (p.Kp * w * w * p.Td * tf) / den;
        ci += (p.Kp * w * p.Td) / den;
      }
      const mag = (Math.hypot(cr, ci) * m.K) / Math.sqrt(1 + (w * m.T) ** 2);
      const ph = Math.atan2(ci, cr) - Math.atan(w * m.T) - w * m.L;
      Ms = Math.max(Ms, 1 / Math.hypot(1 + mag * Math.cos(ph), mag * Math.sin(ph)));
    }
    return Ms;
  }
  /* The loop is computed by the shared model (model.js). Here: how long, how finely and what is read from it.
     A usual object gets a unit setpoint step, then a load; a tank gets a load jump, in % of scale from the setpoint.
     fine < 1 = longer steps, enough for a curve whose numbers are not shown */
  function run(m, p, fine = 1) {
    const H = m.int ? m.H : 12 * (m.L + m.T),
      tDist = m.int ? 0.04 * H : H / 2,
      lim = m.umax || INF;
    const ts = Math.max(Math.min(m.int ? m.L / 40 : Math.min(m.T, m.L) / 60, p.Td > 0 ? p.Td / m.N / 2 : INF, H / 2000), H / 40000) / fine;
    const obj = m.int ? { kr: m.k, d: [tDist, m.d] } : { K: m.K, T: m.T, sp: [0, 1], d: [tDist, -0.5 / m.K] };
    const r = Sim.trial({ ...obj, L: m.L, Kp: p.Kp, Ti: p.Ti, Td: p.Td, N: m.N, umin: -lim, umax: lim, H, ts });
    const s = { T: thin(r.t, 700), Y: thin(r.pv, 700), U: thin(r.u, 700), H, tDist, unstable: r.unstable },
      { os, ts: set, dev } = r.metrics;
    if (!m.int) return { ...s, os, ts: !r.unstable && isFinite(set) ? set : null };
    let last = r.pv.length - 1;
    while (last > 0 && Math.abs(r.pv[last]) <= 0.1 * dev) last--;
    return { ...s, dev, back: !r.unstable && r.t[last] < 0.98 * H ? r.t[last] - tDist : null };
  }

  /* ---------- model from inputs ---------- */
  function readModel() {
    const N = Math.max(1, num('#inN') || 10),
      umaxv = num('#inUmax'),
      umax = umaxv > 0 ? umaxv : 0;
    if (state.src === 'none') return { none: true, preset: PRESETS[$('#loopSel').value], N, umax, hasModel: false };
    if (state.src === 'ult') {
      const Ku = num('#inKu'),
        Pu = num('#inPu');
      if (!(Ku > 0 && Pu > 0)) return { err: 'Введите положительные Ku и Pu.' };
      return { Ku, Pu, N, umax, hasModel: false };
    }
    if (state.src === 'lvl') {
      const du = num('#lvU1') - num('#lvU0'),
        dy = num('#lvY1') - num('#lvY0'),
        t = num('#lvT'),
        d = num('#lvJump'),
        D = num('#lvMax'),
        l = num('#lvL') || 0;
      if (!(du && dy && isFinite(du) && isFinite(dy)))
        return { err: 'Выход и уровень должны измениться: проверьте значения «было» и «стало».' };
      if (!(t > 0 && l >= 0)) return { err: 'Введите время изменения уровня больше нуля и задержку не меньше нуля.' };
      if (!(d > 0 && D > 0)) return { err: 'Введите скачок нагрузки и допустимое отклонение уровня больше нуля.' };
      /* An integrator is the limit of the usual model with a very large T: the same formulas serve both.
         tau = the slowest closed loop that keeps the level within D when the load jumps by d */
      const k = Math.abs(dy / t / du),
        tau = D / (k * d),
        L = Math.max(l, 0.01 * tau),
        T = 1e6 * Math.max(tau, L),
        u = ultimate(k * T, T, L);
      return {
        int: true,
        k,
        d,
        D,
        tau,
        H: 12 * Math.max(tau, 4 * L),
        L0: l,
        K: k * T,
        T,
        L,
        sign: Math.sign(dy / du),
        a: k * L,
        Ku: u.Ku,
        Pu: u.Pu,
        N,
        umax,
        hasModel: true,
      };
    }
    let K, T, L;
    if (state.src === 'step') {
      const y0 = num('#y0'),
        y1 = num('#y1'),
        du = num('#u1') - num('#u0'),
        dy = y1 - y0,
        t28 = num('#idT28'),
        t63 = num('#idT63');
      const ok = isFinite(dy) && dy !== 0;
      $('#lvl28').textContent = ok ? fmt(y0 + 0.283 * dy) : '—';
      $('#lvl63').textContent = ok ? fmt(y0 + 0.632 * dy) : '—';
      if (!(du !== 0 && ok)) return { err: 'Выход и PV должны измениться: проверьте значения «было» и «стало».' };
      if (!(t63 > t28 && t28 >= 0)) return { err: 'Время для 63 % должно быть больше, чем для 28 %.' };
      K = dy / du;
      T = 1.5 * (t63 - t28);
      L = t63 - T;
      if (L <= 0.01 * T) L = 0.01 * T;
    } else {
      K = num('#inK');
      T = num('#inT');
      L = num('#inL');
      if (!(K !== 0 && isFinite(K) && T > 0 && L > 0))
        return {
          err: 'Введите K (не ноль), а также положительные T и L. Если запаздывания почти нет, задайте небольшое L, например 0,05·T.',
        };
    }
    const sign = Math.sign(K);
    K = Math.abs(K);
    const u = ultimate(K, T, L);
    return { K, T, L, sign, a: (K * L) / T, Ku: u.Ku, Pu: u.Pu, N, umax, hasModel: true };
  }

  function resolveType(m) {
    if (state.type !== 'auto') return { type: state.type, why: '' };
    if (m.none) return { type: m.preset.type, why: `Для контура «${m.preset.name}» обычно используют ${m.preset.type}-регулятор.` };
    if (!m.hasModel) return { type: 'PI', why: 'Без модели безопаснее начать с PI-регулятора.' };
    if (m.int) return { type: 'PI', why: 'Выбран PI: для уровня производная обычно не нужна, она усиливает рябь поверхности.' };
    const th = m.L / m.T;
    if (th < 0.1) return { type: 'PI', why: `Выбран PI: запаздывание мало (L/T = ${fmt(th)}), производная почти ничего не даст.` };
    if (th <= 1) return { type: 'PID', why: `Выбран PID: заметное запаздывание (L/T = ${fmt(th)}), производная ускорит контур.` };
    return { type: 'PI', why: `Выбран PI: запаздывание велико (L/T = ${fmt(th)}), производная здесь не помогает.` };
  }

  function recommend(m, type, goal) {
    if (m.none) {
      const pr = m.preset,
        k = goal === 'smooth' ? 0.7 : goal === 'fast' ? 1.3 : 1,
        sec = U().sec;
      const Td = type === 'PID' ? (pr.Td || pr.Ti / 5) / sec : 0;
      return {
        p: { Kp: pr.Kp * k, Ti: pr.Ti / sec, Td },
        method: `типовые значения для контура «${pr.name}»${k !== 1 ? `, K<sub>p</sub> ${k < 1 ? 'уменьшен' : 'увеличен'} на 30 %` : ''}`,
      };
    }
    if (m.int) {
      const least = GOALS[goal].mult * m.L,
        want = m.tau / LVL[goal] - m.L,
        lam = Math.max(least, want);
      return {
        p: simc(m, type, lam),
        lam,
        method: `SIMC для интегрирующих объектов, λ = ${fmt(lam)} ${U().n}${least > want ? ': быстрее не даёт запаздывание' : ''}`,
      };
    }
    if (m.hasModel) {
      const lam = GOALS[goal].mult * m.L;
      return { p: simc(m, type, lam), method: `SIMC (Скогестад), желаемая скорость контура λ = ${fmt(GOALS[goal].mult, 2)}·L` };
    }
    // Ku/Pu only
    if (type === 'PI') {
      if (goal === 'fast') return { p: { Kp: 0.45 * m.Ku, Ti: m.Pu / 1.2, Td: 0 }, method: 'Циглер–Никольс по Ku и Pu' };
      return {
        p: { Kp: m.Ku / 3.2, Ti: 2.2 * m.Pu, Td: 0 },
        method: `Тирес–Люйбен${goal === 'bal' ? '' : ', K<sub>p</sub> уменьшен на 25 %'}`,
        scale: goal === 'smooth' ? 0.75 : 1,
      };
    }
    if (goal === 'smooth') return { p: { Kp: 0.2 * m.Ku, Ti: m.Pu / 2, Td: m.Pu / 3 }, method: 'Циглер–Никольс «без перерегулирования»' };
    if (goal === 'bal') return { p: { Kp: m.Ku / 2.2, Ti: 2.2 * m.Pu, Td: m.Pu / 6.3 }, method: 'Тирес–Люйбен' };
    return { p: { Kp: 0.6 * m.Ku, Ti: m.Pu / 2, Td: m.Pu / 8 }, method: 'Циглер–Никольс по Ku и Pu' };
  }

  /* ---------- object illustration ---------- */
  const LEFT = 40,
    RIGHT = 308,
    AXIS = 160; /* left and right ends and the time axis of the picture, viewBox 320 wide */
  function drawObj(m) {
    const svg = $('#objSvg'),
      cap = $('#objCap');
    $('#objBox').hidden = !!(m.none || m.err);
    if (m.none || m.err) return;
    const parts = [];
    const P = (d, c) => parts.push(`<path class="${c}" d="${d}"/>`);
    const T_ = (x, y, t, c, a) =>
      parts.push(`<text class="${c}" x="${x.toFixed(1)}" y="${y.toFixed(1)}"${a ? ` text-anchor="${a}"` : ''}>${t}</text>`);
    const pen = { parts, P, T_, un: U().n };
    cap.textContent = !m.hasModel ? drawSwing(m, pen) : m.int ? drawLevel(m, pen) : drawStep(m, pen);
    svg.innerHTML = parts.join('');
  }
  /* Each draws one kind of object and returns the caption */
  function drawSwing(m, { P, T_, un }) {
    // sustained oscillation with period Pu
    const Pu = m.Pu,
      tmax = 2.6 * Pu,
      mid = 100,
      A = 34;
    const x = (t) => LEFT + (t / tmax) * (RIGHT - LEFT);
    let d = '';
    for (let i = 0; i <= 160; i++) {
      const t = (tmax * i) / 160;
      d += `${(i ? 'L' : 'M') + x(t).toFixed(1)} ${(mid - A * Math.sin((2 * Math.PI * t) / Pu)).toFixed(1)}`;
    }
    P(`M${LEFT} ${AXIS}H${RIGHT}`, 'of-ax');
    P(`M${LEFT} ${mid}H${RIGHT}`, 'of-lvl');
    P(d, 'of-pv');
    const p1 = x(Pu / 4),
      p2 = x((Pu * 5) / 4),
      yb = mid - A - 10;
    P(`M${p1} ${mid - A}V${yb - 4}M${p2} ${mid - A}V${yb - 4}M${p1} ${yb}H${p2}`, 'of-br');
    T_((p1 + p2) / 2, yb - 6, `Pu = ${fmt(Pu)} ${un}`, 'of-ta', 'middle');
    T_(LEFT - 6, mid + 3, 'уст.', 'of-t', 'end');
    T_(LEFT - 6, mid - A + 4, 'PV', 'of-tb', 'end');
    T_(RIGHT, AXIS + 14, `время, ${un}`, 'of-t', 'end');
    T_((LEFT + RIGHT) / 2, AXIS - 6, `Kp = Ku = ${fmt(m.Ku)}: колебания не затухают`, 'of-t', 'middle');
    return 'Ku — наименьший коэффициент P-регулятора, при котором PV колеблется с постоянной амплитудой. Pu — период этих колебаний: время между соседними пиками.';
  }
  function drawLevel(m, { parts, P, T_, un }) {
    // the output step and the level that keeps going
    const u0 = num('#lvU0'),
      u1 = num('#lvU1'),
      y0 = num('#lvY0'),
      y1 = num('#lvY1'),
      t = num('#lvT'),
      L = m.L0,
      a = -0.2 * (L + t),
      z = 1.15 * (L + t);
    const x = (v) => LEFT + ((v - a) / (z - a)) * (RIGHT - LEFT),
      up = y1 > y0,
      hi = up ? 148 : 72,
      lo = up ? 72 : 148,
      uh = u1 > u0 ? 42 : 18,
      ul = u1 > u0 ? 18 : 42,
      f = (v) => hi + ((lo - hi) * Math.max(0, v - L)) / t;
    P(`M${LEFT} ${AXIS}H${RIGHT}`, 'of-ax');
    P(`M${x(0)} 10V${AXIS}`, 'of-dash');
    P(`M${LEFT} ${uh}H${x(0)}V${ul}H${RIGHT}`, 'of-u');
    T_(LEFT - 6, 34, 'выход', 'of-tu', 'end');
    T_(LEFT + 2, uh + (uh > ul ? -4 : 12), fmt(u0), 'of-t');
    T_(RIGHT, ul + (uh > ul ? -4 : 12), fmt(u1), 'of-t', 'end');
    P(`M${LEFT} ${hi}H${x(L)}L${x(z)} ${f(z)}`, 'of-pv');
    T_(LEFT - 6, 114, 'PV', 'of-tb', 'end');
    P(`M${x(L)} ${hi}H${x(L + t)}V${lo}`, 'of-lvl');
    parts.push(`<circle class="of-dot" cx="${x(L + t).toFixed(1)}" cy="${lo}" r="3.6"/>`);
    T_(x(L + t) - 6, lo + (up ? 0 : 6), fmt(y1), 'of-t', 'end');
    T_(LEFT + 2, hi + (up ? -6 : 14), fmt(y0), 'of-t');
    T_((x(L) + x(L + t)) / 2, AXIS + 13, `${fmt(t)} ${un}`, 'of-ta', 'middle');
    T_(RIGHT, AXIS + 13, 'время', 'of-t', 'end');
    return 'После ступеньки выхода уровень меняется с постоянной скоростью и сам не останавливается. Чем больше ступенька, тем быстрее.';
  }
  function drawStep(m, { parts, P, T_, un }) {
    const K = m.K,
      T = m.T,
      L = m.L;
    const fromStep = state.src === 'step';
    let u0 = 0,
      u1 = 1,
      y0 = 0,
      y1 = K * m.sign;
    if (fromStep) {
      u0 = num('#u0');
      u1 = num('#u1');
      y0 = num('#y0');
      y1 = num('#y1');
    }
    const H = L + 4 * T,
      tmin = -0.22 * H,
      tmax = H;
    const x = (t) => LEFT + ((t - tmin) / (tmax - tmin)) * (RIGHT - LEFT);
    const uHi = 18,
      uLo = 42,
      pvHi = 64,
      pvLo = 148;
    const yu = (v) => (u1 >= u0 ? (v === u1 ? uHi : uLo) : v === u1 ? uLo : uHi);
    const up = y1 >= y0;
    const ypv = (f) => (up ? pvLo - f * (pvLo - pvHi) : pvHi + f * (pvLo - pvHi)); // f: 0..1 of the way
    const frac = (t) => (t <= L ? 0 : 1 - Math.exp(-(t - L) / T));

    // axes and step marker
    P(`M${LEFT} ${AXIS}H${RIGHT}`, 'of-ax');
    P(`M${x(0)} 10V${AXIS}`, 'of-dash');
    T_(x(0), AXIS + 13, '0', 'of-t', 'middle');
    T_(RIGHT, AXIS + 13, `время, ${un}`, 'of-t', 'end');

    // output step
    P(`M${x(tmin)} ${yu(u0)}H${x(0)}V${yu(u1)}H${x(tmax)}`, 'of-u');
    T_(LEFT - 6, (uHi + uLo) / 2 + 4, 'выход', 'of-tu', 'end');
    if (fromStep) {
      T_(x(tmin) + 2, yu(u0) - 4, fmt(u0), 'of-t');
      T_(x(0) + 4, yu(u1) + (u1 >= u0 ? -4 : 11), fmt(u1), 'of-t');
    } else {
      T_(x(0) + 4, (uHi + uLo) / 2 + 4, 'ступенька Δu', 'of-t');
    }

    // PV levels
    const yStart = ypv(0),
      yEnd = ypv(1);
    P(`M${x(tmin)} ${yEnd}H${x(tmax)}`, 'of-lvl');
    T_(LEFT - 6, (pvHi + pvLo) / 2 + 4, 'PV', 'of-tb', 'end');
    T_(x(tmax), yEnd - 5, fromStep ? `стало ${fmt(y1)}` : 'Δy = K·Δu', 'of-t', 'end');
    T_(x(tmin) + 2, yStart + (up ? 12 : -5), fromStep ? `было ${fmt(y0)}` : '', 'of-t');

    // PV curve
    let d = '';
    for (let i = 0; i <= 140; i++) {
      const t = tmin + ((tmax - tmin) * i) / 140;
      d += `${(i ? 'L' : 'M') + x(t).toFixed(1)} ${ypv(frac(t)).toFixed(1)}`;
    }
    P(d, 'of-pv');

    // 28 % and 63 % marks
    const marks = fromStep
      ? [
          [0.283, num('#idT28'), '28 %', 't28'],
          [0.632, num('#idT63'), '63 %', 't63'],
        ]
      : [[0.632, L + T, '63 %', 'L+T']];
    marks.forEach(([f, t, lbl, tl]) => {
      const xx = x(t),
        yy = ypv(f);
      P(`M${x(tmin)} ${yy}H${xx}V${AXIS}`, 'of-lvl');
      parts.push(`<circle class="of-dot" cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="3.6"/>`);
      T_(x(tmin) + 2, yy + (up ? -3 : 10), lbl, 'of-t');
      parts.push(
        `<text class="of-ta" x="${xx.toFixed(1)}" y="${AXIS + 13}" text-anchor="middle">${
          fromStep ? `t<tspan dy="2" font-size="8">${tl.slice(1)}</tspan>` : tl
        }</text>`,
      );
    });

    // L and T brackets
    const yL = up ? yStart - 9 : yStart + 9,
      tick = up ? 4 : -4;
    if (x(L) - x(0) > 8) {
      P(`M${x(0)} ${yL + tick}V${yL}H${x(L)}V${yL + tick}`, 'of-br');
      T_((x(0) + x(L)) / 2, yL + (up ? -4 : 12), 'L', 'of-tb', 'middle');
    }
    const y63 = ypv(0.632),
      yT = up ? y63 - 9 : y63 + 9;
    P(`M${x(L)} ${yT + tick}V${yT}H${x(L + T)}V${yT + tick}`, 'of-br');
    T_((x(L) + x(L + T)) / 2, yT + (up ? -4 : 12), 'T', 'of-tb', 'middle');

    return fromStep
      ? `Ступенька выхода в момент 0. L — запаздывание до начала реакции PV, T — время от начала реакции до 63 % пути. Сейчас по вашим данным: L = ${fmt(
          L,
        )} ${un}, T = ${fmt(T)} ${un}.`
      : 'K — во сколько раз изменение PV больше ступеньки выхода. L — запаздывание до начала реакции, T — время от начала реакции до 63 % нового значения.';
  }

  /* ---------- render ---------- */
  let cur = null;
  function render() {
    const m = readModel();
    FIELDS.forEach((id) => $(id).setAttribute('aria-invalid', String($(id).value.trim() !== '' && isNaN(num(id)))));
    drawObj(m);
    // derived line for step test
    if (state.src === 'step')
      $('#idOut').innerHTML = m.err
        ? `<p class="hint">${m.err}</p>`
        : `<span class="dcap">Модель объекта</span><div class="dcells"><div><span>K</span><b>${fmt(
            m.sign * m.K,
          )}</b></div><div><span>T</span><b>${fmt(m.T)} ${U().n}</b></div><div><span>L</span><b>${fmt(m.L)} ${U().n}</b></div></div>`;
    if (state.src === 'lvl')
      $('#lvOut').innerHTML = m.err
        ? `<p class="hint">${m.err}</p>`
        : `<span class="dcap">Модель объекта</span><div class="dcells two"><div><span>k′</span><b>${fmt(m.sign * m.k)} 1/${
            U().n
          }</b></div><div><span>L</span><b>${fmt(m.L0)} ${U().n}</b></div></div><span class="dcap">1 % выхода двигает уровень на ${fmt(
            (m.k * 60) / U().sec,
          )} % в минуту</span>`;
    if (m.err) {
      $('#bignums').innerHTML = `<div><span>Нет результата</span><b>—</b><small>${m.err}</small></div>`;
      $('#verdict').innerHTML = '';
      $('#methodLine').textContent = '';
      $('#typeWhy').textContent = '';
      $('#typeNow').textContent = '';
      $('#tbl tbody').innerHTML = '';
      cur = null;
      drawChart();
      updBar();
      document.dispatchEvent(new Event('pid-result'));
      return;
    }
    const rt = resolveType(m);
    $('#typeWhy').textContent = rt.why;
    $('#typeNow').textContent = (state.type === 'auto' ? 'авто: ' : '') + rt.type;
    const rec = recommend(m, rt.type, state.goal);
    if (rec.scale) rec.p.Kp *= rec.scale;
    const curves = [];
    if (m.hasModel) {
      for (const g of ['smooth', 'bal', 'fast']) {
        const r = g === state.goal ? rec : recommend(m, rt.type, g);
        curves.push({ goal: g, s: run(m, r.p, g === state.goal ? 1 : 0.4) });
      }
    }
    const Ms = m.hasModel ? maxSens(m, rec.p, m.N) : null;
    cur = { m, type: rt.type, rec, curves, Ms };
    renderResult();
    if ($('#compare').open) renderTable();
    drawChart();
    save();
    document.dispatchEvent(new Event('pid-result'));
  }

  function forms(p) {
    const hasI = isFinite(p.Ti),
      u = U().n,
      toMin = U().sec / 60;
    return {
      isa: [
        ['K<sub>p</sub>', fmt(p.Kp), 'усиление'],
        ['T<sub>i</sub>', hasI ? `${fmt(p.Ti)} ${u}` : '∞', 'время интегрирования'],
        ['T<sub>d</sub>', `${fmt(p.Td)} ${u}`, 'время дифференцирования'],
      ],
      par: [
        ['K<sub>p</sub>', fmt(p.Kp), 'усиление'],
        ['K<sub>i</sub>', hasI ? fmt(p.Kp / p.Ti) : '0', `K<sub>p</sub>/T<sub>i</sub>, 1/${u}`],
        ['K<sub>d</sub>', fmt(p.Kp * p.Td), `K<sub>p</sub>·T<sub>d</sub>, ${u}`],
      ],
      pb: [
        ['PB', `${fmt(100 / p.Kp)} %`, 'зона пропорциональности'],
        ['T<sub>i</sub>', hasI ? `${fmt(p.Ti * toMin)} мин` : '∞', hasI ? `${fmt(1 / (p.Ti * toMin))} повт./мин` : ''],
        ['T<sub>d</sub>', `${fmt(p.Td * toMin)} мин`, 'время дифференцирования'],
      ],
    };
  }

  function renderResult() {
    const { m, type, rec, curves, Ms } = cur;
    let cells = forms(rec.p)[state.form];
    if (type === 'PI') cells = cells.slice(0, 2);
    $('#bignums').classList.toggle('two', cells.length === 2);
    $('#bignums').innerHTML = cells.map(([a, b, c]) => `<div><span>${a}</span><b>${b}</b><small>${c}</small></div>`).join('');
    let v = `<span class="pill na">${type}-регулятор</span>`;
    if (m.hasModel) {
      const s = curves.find((c) => c.goal === state.goal).s;
      let cls = 'good',
        txt = 'большой запас устойчивости';
      if (Ms > 1.45) {
        cls = 'warn';
        txt = 'нормальный запас устойчивости';
      }
      if (Ms > 2 || s.unstable) {
        cls = 'bad';
        txt = 'контур на грани устойчивости';
      }
      v += `<span class="pill ${cls}">${txt}, M<sub>s</sub> = ${fmt(Ms)}</span>`;
      if (m.int && !s.unstable) {
        const over = s.dev > m.D * 1.005;
        v += `<span>Уровень уйдёт на <b class="mono">${fmt(s.dev, 2)} %</b> при допуске ±${fmt(m.D)}\u00a0%</span>${
          s.back === null ? '' : `<span>Вернётся за ≈ <b class="mono">${fmt(s.back)} ${U().n}</b></span>`
        }${over ? '<span class="pill warn">в допуск не укладывается: мешает запаздывание</span>' : ''}`;
      } else if (!s.unstable)
        v += `<span>Перерегулирование ≈ <b class="mono">${fmt(s.os, 2)} %</b></span><span>Установление ${
          s.ts !== null ? '≈' : 'дольше'
        } <b class="mono">${fmt(s.ts ?? s.tDist)} ${U().n}</b></span>`;
    } else if (m.none) {
      v += '<span class="pill warn">ориентир: уточните шаговым тестом</span>';
    } else {
      v += '<span class="pill warn">без модели запас устойчивости не оценить</span>';
    }
    let act = '';
    if (m.int)
      act = `${
        m.sign > 0
          ? '<b>Объект прямого действия:</b> <span>при увеличении выхода уровень растёт, клапан стоит на притоке.</span> <span>Настройка в ПЛК: Siemens PID_Compact — «Инверсия регулирования» выключена; Rockwell PIDE — ControlAction = «E = SP − PV»'
          : '<b>Объект обратного действия:</b> <span>при увеличении выхода уровень падает, клапан стоит на сливе.</span> <span>Настройка в ПЛК: Siemens PID_Compact — «Инверсия регулирования» включена; Rockwell PIDE — ControlAction = «E = PV − SP».</span> <span>Если объект таким не кажется, проверьте значения «было» и «стало» или знак K'
      }.</span>`;
    else if (m.sign)
      act =
        m.sign > 0
          ? '<b>Объект прямого действия:</b> <span>при увеличении выхода PV растёт (K &gt; 0), как при нагреве.</span> <span>Настройка в ПЛК: Siemens PID_Compact — «Инверсия регулирования» выключена; Rockwell PIDE — ControlAction = «E = SP − PV».</span>'
          : '<b>Объект обратного действия:</b> <span>при увеличении выхода PV падает (K &lt; 0), как при охлаждении.</span> <span>Настройка в ПЛК: Siemens PID_Compact — «Инверсия регулирования» включена; Rockwell PIDE — ControlAction = «E = PV − SP».</span> <span>Если объект таким не кажется, проверьте значения «было» и «стало» или знак K.</span>';
    v += act ? `<div class="action">${act}</div>` : '';
    $('#verdict').innerHTML = v;
    $('#methodLine').innerHTML = `Как посчитано: ${rec.method}.${
      m.hasModel && !m.int && m.L / m.T < 0.05
        ? ' Запаздывание очень мало: реальные шум и такт опроса ограничат K<sub>p</sub>, начните с меньшего значения.'
        : ''
    }`;
    const f = forms(rec.p);
    const plain = (h) =>
      h
        .replace(/<[^>]+>/g, '')
        .replace(/&gt;/g, '>')
        .replace(/&lt;/g, '<')
        .replace(/&amp;/g, '&');
    $('#copyBtn').dataset.copy =
      `${type}-регулятор (${plain(rec.method)})\n` +
      `Стандартная форма: Kp = ${f.isa[0][1]}, Ti = ${f.isa[1][1]}${type === 'PID' ? `, Td = ${f.isa[2][1]}` : ''}\n` +
      `Параллельная форма: Kp = ${f.par[0][1]}, Ki = ${f.par[1][1]} 1/${U().n}${type === 'PID' ? `, Kd = ${f.par[2][1]} ${U().n}` : ''}\n` +
      `PB = ${f.pb[0][1]}, Ti = ${f.pb[1][1]}${type === 'PID' ? `, Td = ${f.pb[2][1]}` : ''}${act ? `\n${plain(act)}` : ''}`;
    updBar();
  }

  $('#compare').addEventListener('toggle', () => {
    if ($('#compare').open && cur) renderTable();
  });
  function renderTable() {
    const { m, type } = cur;
    const lm = Object.assign({}, m);
    $('#thOs').textContent = m.int ? 'Отклон.' : 'Перерег.';
    $('#thTs').innerHTML = m.int ? 'Возврат' : 't<sub>уст</sub>';
    $('#tblNote').textContent = m.int
      ? 'Отклонение уровня и время возврата посчитаны моделированием скачка нагрузки. Эти методы смотрят только на запаздывание L, поэтому для бака дают жёсткую настройку: клапан будет ходить сильно.'
      : 'Перерегулирование и время установления посчитаны моделированием по введённой модели.';
    $('#tbl tbody').innerHTML = METHODS.map((meth) => {
      const fn = meth[type];
      if (!fn) return `<tr><td>${meth.name}</td><td class="num note" colspan="6">нет варианта ${type}</td></tr>`;
      if (m.none || (meth.need === 'model' && !m.hasModel))
        return `<tr><td>${meth.name}</td><td class="num note" colspan="6">нужна модель объекта</td></tr>`;
      if (m.int && meth.need === 'model' && !meth.int)
        return `<tr><td>${meth.name}</td><td class="num note" colspan="6">не для уровня</td></tr>`;
      const p = fn(lm);
      let ms = '—',
        os = '—',
        ts = '—';
      if (m.hasModel) {
        const M = maxSens(m, p, m.N),
          s = run(m, p);
        const cls = s.unstable || M > 2 ? 'bad' : M > 1.45 ? 'warn' : 'good';
        ms = `<span class="pill ${cls}">${s.unstable ? 'неуст.' : fmt(M)}</span>`;
        if (m.int && !s.unstable) {
          os = `${fmt(s.dev, 2)} %`;
          ts = s.back === null ? `&gt; ${fmt(s.H)}` : fmt(s.back);
        } else if (!s.unstable) {
          os = `${fmt(s.os, 2)} %`;
          ts = s.ts !== null ? fmt(s.ts) : `&gt; ${fmt(s.tDist)}`;
        }
      }
      return `<tr><td>${meth.name}</td><td class="num">${fmt(p.Kp)}</td><td class="num">${fmt(p.Ti)}</td><td class="num">${
        p.Td > 0 ? fmt(p.Td) : '—'
      }</td><td class="num">${ms}</td><td class="num">${os}</td><td class="num">${ts}</td></tr>`;
    }).join('');
  }

  /* ---------- chart ---------- */
  function niceTicks(min, max, n) {
    const span = max - min || 1,
      step0 = span / n,
      mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const err = step0 / mag,
      step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function drawChart() {
    const cv = $('#chart'),
      ctx = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1,
      W = cv.clientWidth,
      Hh = cv.clientHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(Hh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement),
      col = (v) => cs.getPropertyValue(v).trim();
    ctx.clearRect(0, 0, W, Hh);
    ctx.font = `11px ${col('--f-mono')}`;
    const legend = $('#legend');
    if (!cur || !cur.m.hasModel) {
      ctx.fillStyle = col('--muted');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cur ? 'График строится по модели объекта.' : 'Нет данных', W / 2, Hh / 2 - 9);
      if (cur) ctx.fillText('Сделайте шаговый тест и выберите «Кривая разгона».', W / 2, Hh / 2 + 9);
      legend.innerHTML = '';
      $('#simNote').textContent = '';
      return;
    }
    const curves = cur.curves.filter((c) => !c.s.unstable);
    const any = cur.curves[0].s,
      Hz = any.H;
    const tank = cur.m.int;
    $('#simNote').textContent = tank ? `скачок нагрузки ${fmt(cur.m.d)} %` : 'ступенька уставки, затем возмущение';
    const padL = 44,
      padR = 12,
      padT = 10,
      gap = 26,
      padB = 22;
    const plotW = W - padL - padR,
      h1 = (Hh - padT - gap - padB) * 0.66,
      h2 = Hh - padT - gap - padB - h1;
    const y1top = padT,
      u1top = padT + h1 + gap;
    let ymin = 0,
      ymax = 1.2,
      umin = 0,
      umax = 1;
    curves.forEach((c) => {
      c.s.Y.forEach((v) => {
        ymin = Math.min(ymin, v);
        ymax = Math.max(ymax, v);
      });
      c.s.U.forEach((v) => {
        umin = Math.min(umin, v);
        umax = Math.max(umax, v);
      });
    });
    if (tank) {
      ymax = Math.min(4 * cur.m.D, Math.max(1.1 * cur.m.D, ...curves.flatMap((c) => c.s.Y)));
      ymin -= 0.05 * ymax;
    } else {
      ymax = Math.min(ymax, 3);
      ymin = Math.max(ymin, -1.5);
    }
    const us = umax - umin;
    umax += us * 0.05;
    umin -= us * 0.05;
    const X = (t) => padL + (t / Hz) * plotW;
    const Yy = (v) => y1top + (1 - (v - ymin) / (ymax - ymin)) * h1;
    const Yu = (v) => u1top + (1 - (v - umin) / (umax - umin)) * h2;
    ctx.strokeStyle = col('--line');
    ctx.fillStyle = col('--muted');
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    niceTicks(ymin, ymax, 5).forEach((v) => {
      const yy = Yy(v);
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(W - padR, yy);
      ctx.stroke();
      ctx.fillText(fmt(v, 2), padL - 6, yy);
    });
    niceTicks(umin, umax, 3).forEach((v) => {
      const yy = Yu(v);
      if (yy < u1top - 1 || yy > u1top + h2 + 1) return;
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(W - padR, yy);
      ctx.stroke();
      ctx.fillText(fmt(v, 2), padL - 6, yy);
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    niceTicks(0, Hz, Math.max(3, Math.floor(plotW / 80))).forEach((t) => {
      const xx = X(t);
      ctx.beginPath();
      ctx.moveTo(xx, u1top + h2);
      ctx.lineTo(xx, u1top + h2 + 4);
      ctx.stroke();
      ctx.fillText(fmt(t, 3), xx, u1top + h2 + 6);
    });
    ctx.textAlign = 'right';
    ctx.fillText(`время, ${U().n}`, W - padR, u1top + h2 - 14);
    ctx.textAlign = 'left';
    ctx.fillText(tank ? 'уровень, % от уставки' : 'PV (y)', tank ? X(any.tDist) + 6 : padL + 4, tank ? Yy(cur.m.D) + 4 : y1top + 2);
    ctx.fillText(tank ? 'выход, % от начального' : 'выход (u)', padL + 4, u1top + (tank ? -14 : 2));
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = col('--ink');
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(X(0), Yy(tank ? 0 : 1));
    ctx.lineTo(X(Hz), Yy(tank ? 0 : 1));
    ctx.stroke();
    if (tank) {
      ctx.strokeStyle = ctx.fillStyle = col('--bad');
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(padL, Yy(cur.m.D));
      ctx.lineTo(X(Hz), Yy(cur.m.D));
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText('допуск', W - padR, Yy(cur.m.D) + 4);
      ctx.textAlign = 'left';
    }
    ctx.strokeStyle = col('--amber');
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(X(any.tDist), y1top);
    ctx.lineTo(X(any.tDist), u1top + h2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = col('--amber');
    ctx.textAlign = 'left';
    ctx.fillText('возмущение', X(any.tDist) + 4, y1top + 2);
    const line = (arrT, arrV, fy, top, h) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, top, plotW, h);
      ctx.clip();
      ctx.beginPath();
      arrT.forEach((t, i) => {
        const xx = X(t),
          yy = fy(arrV[i]);
        i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
      });
      ctx.stroke();
      ctx.restore();
    };
    const order = curves.slice().sort((a, b) => (a.goal === state.goal) - (b.goal === state.goal));
    order.forEach((c) => {
      const chosen = c.goal === state.goal;
      ctx.strokeStyle = col(GOALS[c.goal].color);
      ctx.globalAlpha = chosen ? 1 : 0.45;
      ctx.lineWidth = chosen ? 2.8 : 1.4;
      line(c.s.T, c.s.Y, Yy, y1top, h1);
      ctx.lineWidth = chosen ? 2 : 1.1;
      line(c.s.T, c.s.U, Yu, u1top, h2);
      ctx.globalAlpha = 1;
    });
    legend.innerHTML = `${cur.curves
      .map(
        (c) =>
          `<span${c.goal === state.goal ? ' style="color:var(--ink);font-weight:600"' : ''}><span class="swatch" style="background:var(${
            GOALS[c.goal].color
          })"></span>${GOALS[c.goal].name}${c.goal === state.goal ? ' — ваш выбор' : ''}${c.s.unstable ? ' (неустойчиво)' : ''}</span>`,
      )
      .join('')}<span>пунктир — уставка</span>`;
  }

  /* ---------- events ---------- */
  function press(sel, attr, val) {
    $$(sel).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === val)));
  }
  function setSrc(src) {
    state.src = src;
    press('[data-src]', 'src', src);
    $('#srcStep').hidden = src !== 'step';
    $('#srcModel').hidden = src !== 'model';
    $('#srcUlt').hidden = src !== 'ult';
    $('#srcLvl').hidden = src !== 'lvl';
    $$('.goals .choice > span').forEach((e, i) => {
      e.dataset.base = e.dataset.base || e.textContent;
      e.textContent =
        src === 'lvl'
          ? [
              'бак сглаживает скачки, клапан ходит мягко',
              'рекомендуется в большинстве случаев',
              'уровень стоит точно, клапан ходит сильнее',
            ][i]
          : e.dataset.base;
    });
    $('#srcNone').hidden = src !== 'none';
    render();
  }
  $$('[data-src]').forEach((b) => b.addEventListener('click', () => setSrc(b.dataset.src)));
  $$('[data-goal]').forEach((b) =>
    b.addEventListener('click', () => {
      state.goal = b.dataset.goal;
      press('[data-goal]', 'goal', state.goal);
      render();
    }),
  );
  $$('[data-type]').forEach((b) =>
    b.addEventListener('click', () => {
      state.type = b.dataset.type;
      press('[data-type]', 'type', state.type);
      render();
    }),
  );
  $$('[data-form]').forEach((b) =>
    b.addEventListener('click', () => {
      state.form = b.dataset.form;
      press('[data-form]', 'form', state.form);
      if (cur) renderResult();
    }),
  );
  [...FIELDS, '#loopSel'].forEach((id) => {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  });
  FIELDS.forEach((id) =>
    $(id).addEventListener('keydown', (e) => {
      const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (!d || isNaN(num(id))) return;
      e.preventDefault();
      put(id, +(num(id) + d * e.target.dataset.step).toPrecision(9));
      render();
    }),
  );
  /* The decimal keypad of an iPhone has no minus */
  if (/iP(hone|ad|od)/.test(navigator.userAgent)) ['#y0', '#y1', '#inK'].forEach((id) => ($(id).inputMode = 'text'));
  const syncUnits = () =>
    $$('.usel').forEach((x) => {
      x.value = state.unit;
    });
  $$('.usel').forEach((x) =>
    x.addEventListener('change', () => {
      state.unit = x.value;
      syncUnits();
      render();
    }),
  );

  /* ---------- remember inputs ---------- */
  function save() {
    try {
      const v = {};
      [...FIELDS, '#loopSel'].forEach((id) => {
        v[id] = $(id).value;
      });
      localStorage.setItem('pid-tuner', JSON.stringify({ state, v }));
    } catch (e) {}
  }
  function restore() {
    try {
      const d = JSON.parse(localStorage.getItem('pid-tuner') || 'null');
      if (!d) return;
      Object.entries(d.v || {}).forEach(([id, val]) => {
        const el = $(id);
        if (el && val !== undefined) put(id, val);
      });
      /* Only what this version has a button for: a name from another version must not break the page */
      const known = (k) => d.state && [...$$(`[data-${k}]`)].some((b) => b.dataset[k] === d.state[k]);
      ['goal', 'type', 'form'].filter(known).forEach((k) => {
        state[k] = d.state[k];
        press(`[data-${k}]`, k, state[k]);
      });
      if (d.state && Object.hasOwn(UNITS, d.state.unit)) state.unit = d.state.unit;
      if (known('src')) state.src = d.state.src;
    } catch (e) {}
  }

  /* ---------- phone result bar ---------- */
  let resultVisible = true;
  function updBar() {
    const bar = $('#mbar');
    $('#toBox').hidden = !window.pidApp || !window.pidApp.canTry(cur);
    if (!cur || document.documentElement.dataset.view !== 'tune') {
      bar.hidden = true;
      return;
    }
    const f = forms(cur.rec.p)[state.form],
      n = cur.type === 'PI' ? 2 : 3;
    $('#mbarTxt').innerHTML = f
      .slice(0, n)
      .map((c) => `${c[0]} ${c[1]}`)
      .join(' · ');
    bar.hidden = resultVisible;
  }
  try {
    new IntersectionObserver((es) => {
      resultVisible = es[0].isIntersecting;
      updBar();
    }).observe($('#result'));
  } catch (e) {}
  $('#rlUse').addEventListener('click', () => {
    const d = num('#rlD'),
      a = num('#rlA');
    if (!(d > 0 && a > 0)) {
      toast('Введите положительные d и a');
      return;
    }
    put('#inKu', +((4 * d) / (Math.PI * a)).toFixed(4));
    render();
    toast('Ku подставлен');
  });
  $('#copyBtn').addEventListener('click', () => copyText($('#copyBtn').dataset.copy || '', 'Коэффициенты скопированы'));
  const cc = $('#copyCode');
  if (cc) cc.addEventListener('click', () => copyText($('#codeBlock').textContent, 'Код скопирован'));

  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(drawChart, 120);
  });
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawChart);
  } catch (e) {}
  new MutationObserver(drawChart).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui'] });

  /* ---------- photo recognition ---------- */
  const PHOTO_PROMPT = [
    'На изображении — фотография или снимок экрана тренда шагового теста объекта регулирования (SCADA, панель оператора, самописец или график).',
    'Оператор в ручном режиме скачком изменил выход регулятора (OP, CV, MV, выход, %), и технологическая переменная PV плавно перешла к новому значению.',
    'Определи по графику:',
    '- u_before и u_after — значение выхода до и после ступеньки (null, если кривой выхода не видно);',
    '- pv_before — установившееся значение PV до ступеньки, pv_after — новое установившееся значение PV;',
    '- t28 — сколько времени прошло ОТ МОМЕНТА СТУПЕНЬКИ выхода до момента, когда PV прошла 28,3 % пути от pv_before к pv_after;',
    '- t63 — то же для 63,2 % пути;',
    '- time_unit — единица, в которой ты указал t28 и t63: "s", "min" или "h". Если по оси подписано время суток, переведи разницу в секунды или минуты.',
    'Значения читай по подписям осей и сетке. Если кривых несколько, PV — та, что реагирует на ступеньку плавно и с задержкой.',
    'Если график не похож на шаговый тест или значения прочитать нельзя, верни ok: false и коротко объясни причину по-русски в reason.',
    'Ответь только JSON такого вида:',
    '{"ok": true, "reason": "", "u_before": 40, "u_after": 50, "pv_before": 30, "pv_after": 50, "t28": 5.3, "t63": 12, "time_unit": "s", "confidence": "high", "notes": "2–3 коротких предложения по-русски: какие кривые и шкалы ты использовал и что пришлось оценить на глаз"}',
    'confidence: "high", если значения хорошо читаются по шкалам; "medium", если часть пришлось оценивать; "low", если график плохо виден.',
  ].join('\n');

  let photoCtl = null;
  const photoStatus = (html) => {
    $('#photoStatus').innerHTML = html;
  };
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const numOrNull = (v) => {
    const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v);
    return isFinite(n) ? n : null;
  };

  function applyPhoto(r) {
    if (!r || typeof r !== 'object' || r.ok === false) {
      photoStatus(
        `<b>Не удалось распознать график.</b><span>${esc(
          (r && r.reason) || 'Попробуйте сфотографировать ровнее и крупнее, чтобы были видны подписи осей.',
        )}</span>`,
      );
      return;
    }
    const y0 = numOrNull(r.pv_before),
      y1 = numOrNull(r.pv_after),
      t28 = numOrNull(r.t28),
      t63 = numOrNull(r.t63);
    const u0 = numOrNull(r.u_before),
      u1 = numOrNull(r.u_after);
    if (y0 === null || y1 === null || y0 === y1 || t28 === null || t63 === null || !(t63 > t28 && t28 >= 0)) {
      photoStatus(
        '<b>Значения прочитались не полностью.</b><span>Проверьте, что на фото видна вся ступенька и установившиеся участки до и после неё.</span>',
      );
      return;
    }
    put('#y0', +y0.toFixed(4));
    put('#y1', +y1.toFixed(4));
    put('#idT28', +t28.toFixed(4));
    put('#idT63', +t63.toFixed(4));
    const outSeen = u0 !== null && u1 !== null && u0 !== u1;
    if (outSeen) {
      put('#u0', +u0.toFixed(4));
      put('#u1', +u1.toFixed(4));
    }
    if (UNITS[r.time_unit]) {
      state.unit = r.time_unit;
      syncUnits();
    }
    render();
    const conf = {
      high: ['good', 'читается уверенно'],
      medium: ['warn', 'часть значений оценена на глаз'],
      low: ['bad', 'график виден плохо'],
    }[r.confidence] || ['warn', 'точность не указана'];
    let html = `<span><span class="pill ${conf[0]}">${
      conf[1]
    }</span></span><b>Поля заполнены. Проверьте числа и поправьте, если нужно.</b>`;
    const items = [];
    if (!outSeen) items.push('Кривая выхода на фото не найдена: введите значения выхода «было» и «стало» вручную.');
    if (r.notes) items.push(esc(r.notes));
    if (items.length) html += `<ul><li>${items.join('</li><li>')}</li></ul>`;
    photoStatus(html);
  }

  const PHOTO_ERR = {
    rate_limited: 'Слишком много запросов. Попробуйте через минуту.',
    session_expired: 'Войдите в Claude заново и повторите.',
    image_rejected: 'Этот файл не подходит. Выберите фото в формате JPEG или PNG.',
    refused: 'Claude не стал анализировать это изображение. Попробуйте другое фото.',
    invalid_json: 'Не получилось разобрать ответ. Нажмите «Распознать по фото» ещё раз.',
    empty_completion: 'Ответ пустой. Попробуйте другое, более чёткое фото.',
  };
  const PHOTO_OFF = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable'];

  (async () => {
    const c = window.claude;
    if (!c || typeof c.use !== 'function') return;
    let sample = null;
    try {
      sample = await c.use('sample');
    } catch (e) {
      return;
    }
    if (!sample) return;
    const lim = await sample.limits().catch(() => null);
    if (!lim || !lim.images) return;
    const box = $('#photoBox'),
      inp = $('#photoIn');
    if (lim.images.mediaTypes && lim.images.mediaTypes.length) inp.accept = lim.images.mediaTypes.join(',');
    box.hidden = false;
    $('#photoBtn').addEventListener('click', () => inp.click());
    $('#photoStop').addEventListener('click', () => {
      if (photoCtl) photoCtl.abort();
    });
    inp.addEventListener('change', async () => {
      const file = inp.files && inp.files[0];
      inp.value = '';
      if (!file) return;
      if (lim.images.maxInputBytes && file.size > lim.images.maxInputBytes) {
        $('#photoRes').hidden = false;
        photoStatus('Файл слишком большой. Выберите фото поменьше.');
        return;
      }
      const img = $('#photoImg');
      if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
      img.dataset.url = URL.createObjectURL(file);
      img.src = img.dataset.url;
      $('#photoRes').hidden = false;
      photoStatus('<b>Анализирую график…</b><span class="hint">Обычно это занимает 10–60 секунд.</span>');
      $('#photoBtn').disabled = true;
      $('#photoStop').hidden = false;
      photoCtl = new AbortController();
      try {
        const r = await sample.json(PHOTO_PROMPT, { images: [file], signal: photoCtl.signal });
        applyPhoto(r);
      } catch (e) {
        const code = e && e.code;
        if (code === 'cancelled') photoStatus('Анализ остановлен.');
        else if (PHOTO_OFF.includes(code)) {
          photoStatus('Распознавание по фото сейчас недоступно. Введите значения вручную.');
          $('#photoBtn').hidden = true;
        } else photoStatus(PHOTO_ERR[code] || 'Не удалось связаться с Claude. Попробуйте ещё раз чуть позже.');
      } finally {
        $('#photoBtn').disabled = false;
        $('#photoStop').hidden = true;
        photoCtl = null;
      }
    });
  })();

  /* ---------- reference illustrations ---------- */
  let drawIn;
  (function gfx() {
    const sim = (o) => {
      const r = Sim.trial({ ts: Math.min(o.T ?? 10, o.L ?? 2) / 40, ...o }),
        f = (a) => thin(a, 360);
      return { t: f(r.t), y: f(r.pvm), u: f(r.u), sp: f(r.sp), pos: f(r.pos) };
    };

    // small chart: PV pane (+ optional OP pane)
    function chart(el, o) {
      const W = 300,
        top = 8,
        hasOp = !!(o.op && o.op.length),
        h1 = hasOp ? 96 : 132,
        opTop = top + h1 + 14,
        h2 = 34,
        AXY = (hasOp ? opTop + h2 : top + h1) + 2;
      const X0 = 26,
        X1 = 294,
        Hh = AXY + 14;
      const H = o.H;
      let lo = Infinity,
        hi = -Infinity;
      o.pv.forEach((s) =>
        s.y.forEach((v) => {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }),
      );
      if (o.sp)
        o.sp.y.forEach((v) => {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        });
      if (o.yMin !== undefined) lo = o.yMin;
      if (o.yMax !== undefined) hi = o.yMax;
      const pad = (hi - lo) * 0.08 || 0.1;
      lo -= pad;
      hi += pad;
      let ulo = Infinity,
        uhi = -Infinity;
      if (hasOp)
        o.op.forEach((s) =>
          s.y.forEach((v) => {
            ulo = Math.min(ulo, v);
            uhi = Math.max(uhi, v);
          }),
        );
      const up = (uhi - ulo) * 0.1 || 0.1;
      ulo -= up;
      uhi += up;
      const x = (t) => X0 + (t / H) * (X1 - X0);
      const y1 = (v) => top + (1 - (v - lo) / (hi - lo)) * h1;
      const y2 = (v) => opTop + (1 - (v - ulo) / (uhi - ulo)) * h2;
      const path = (t, ys, f) => {
        let d = '';
        for (let i = 0; i < t.length; i++)
          d += `${(i ? 'L' : 'M') + x(t[i]).toFixed(1)} ${Math.max(-5, Math.min(Hh + 5, f(ys[i]))).toFixed(1)}`;
        return d;
      };
      const parts = [];
      parts.push(`<path class="of-ax" d="M${X0} ${AXY}H${X1}"/>`);
      if (hasOp) parts.push(`<path class="of-ax" d="M${X0} ${opTop - 6}H${X1}"/>`);
      if (o.marks)
        o.marks.forEach((m) => {
          parts.push(`<path class="of-dash" d="M${x(m.t)} ${top}V${AXY}"/>`);
          parts.push(`<text class="of-t" x="${x(m.t) + 3}" y="${top + 9}">${m.label}</text>`);
        });
      if (o.sp) parts.push(`<path class="of-lvl" d="${path(o.sp.t, o.sp.y, y1)}"/>`);
      parts.push(`<g clip-path="url(#${el.dataset.g}c)">`);
      o.pv.forEach((s) => parts.push(`<path class="${s.cls || 'of-pv'}" d="${path(s.t, s.y, y1)}"/>`));
      if (hasOp) o.op.forEach((s) => parts.push(`<path class="${s.cls || 'of-u'}" d="${path(s.t, s.y, y2)}"/>`));
      parts.push('</g>');
      if (!o.ticks) parts.push(`<text class="of-tb" x="${X0 - 4}" y="${top + h1 / 2 + 4}" text-anchor="end">${o.pvLabel || 'PV'}</text>`);
      if (hasOp) parts.push(`<text class="of-tu" x="${X0 - 4}" y="${opTop + h2 / 2 + 4}" text-anchor="end">${o.opLabel || 'OP'}</text>`);
      if (o.ticks) {
        [0, 50, 100].forEach((v) => {
          parts.push(`<path class="of-ax" d="M${X0} ${y1(v).toFixed(1)}H${X1}"/>`);
          parts.push(`<text class="of-t" x="${X0 - 3}" y="${(y1(v) + 3).toFixed(1)}" text-anchor="end">${v}</text>`);
          if (v !== 50)
            parts.push(`<text class="of-t" x="${x(v).toFixed(1)}" y="${AXY + 12}" text-anchor="${v === 0 ? 'start' : 'end'}">${v}</text>`);
        });
        parts.push(`<text class="of-t" x="${X1}" y="${top + 9}" text-anchor="end">Q — расход, %</text>`);
      }
      parts.push(
        `<text class="of-t" x="${o.ticks ? x(50) : X1}" y="${AXY + 12}" text-anchor="${o.ticks ? 'middle' : 'end'}">${
          o.xLabel || 'время'
        }</text>`,
      );
      el.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${
        o.aria || el.closest('figure').querySelector('h4').textContent
      }"><defs><clipPath id="${el.dataset.g}c"><rect x="${X0}" y="0" width="${X1 - X0}" height="${Hh}"/></clipPath></defs>${parts.join(
        '',
      )}</svg>`;
    }

    const base = s2i((10 + 2 / 3) / 5, 10 + 2 / 3, 2 / 3); // SIMC PID, K=1 T=10 L=2, λ=3
    const PI = { Kp: 2, Ti: 10 };
    const G = {};

    // --- effect of coefficients
    const fam = (mods, aria) => {
      const runs = mods.map(([m, cls]) => {
        const r = sim({ H: 60, sp: [3, 1], ...base, ...m });
        return { r, cls };
      });
      return { H: 60, pv: runs.map(({ r, cls }) => ({ t: r.t, y: r.y, cls })), sp: { t: runs[0].r.t, y: runs[0].r.sp }, aria };
    };
    G.kp = () =>
      fam(
        [
          [{ Kp: base.Kp * 0.5 }, 'of-c3'],
          [{}, 'of-pv'],
          [{ Kp: base.Kp * 2 }, 'of-c2'],
        ],
        'Влияние Kp',
      );
    G.ti = () =>
      fam(
        [
          [{ Ti: base.Ti * 2 }, 'of-c3'],
          [{}, 'of-pv'],
          [{ Ti: base.Ti * 0.35 }, 'of-c2'],
        ],
        'Влияние Ti',
      );
    G.td = () =>
      fam(
        [
          [{ Td: 0 }, 'of-c3'],
          [{}, 'of-pv'],
          [{ Td: base.Td * 4 }, 'of-c2'],
        ],
        'Влияние Td',
      );

    // --- trend patterns (PV + OP)
    const pat = (o, H, extra) => {
      const r = sim({ H, sp: [4, 1], d: [H * 0.55, -0.4], ...o });
      return Object.assign({ H, pv: [{ t: r.t, y: r.y }], sp: { t: r.t, y: r.sp }, op: [{ t: r.t, y: r.u }] }, extra || {});
    };
    G.good = () => pat(base, 90, { marks: [{ t: 90 * 0.55, label: 'возмущение' }] });
    G.highkp = () => pat({ Kp: 6.2, Ti: 10 }, 200);
    G.strongi = () => pat({ Kp: 0.55, Ti: 1.1 }, 200);
    G.slow = () => pat({ Kp: 0.45, Ti: 28 }, 160);
    G.windup = () => {
      const H = 90,
        o = { Kp: 3, Ti: 5, umin: 0, umax: 1.5, H, sp: [4, 1], ts: 0.05 };
      const a = sim({ ...o, aw: false }),
        b = sim(o);
      return {
        H,
        pv: [
          { t: b.t, y: b.y, cls: 'of-faint' },
          { t: a.t, y: a.y },
        ],
        sp: { t: a.t, y: a.sp },
        op: [
          { t: b.t, y: b.u, cls: 'of-faint' },
          { t: a.t, y: a.u },
        ],
      };
    };
    G.stick = () => {
      const r = sim({ ...PI, st: 0.12, H: 300, start: 1, d: [5, 0.03], ts: 0.05 });
      return {
        H: 300,
        pv: [{ t: r.t, y: r.y }],
        sp: { t: r.t, y: r.sp },
        op: [
          { t: r.t, y: r.pos, cls: 'of-faint' },
          { t: r.t, y: r.u },
        ],
      };
    };
    G.noise = () => {
      const H = 60,
        o = { H, sp: [4, 1], noise: 0.018, ts: 0.02 };
      const a = sim({ ...o, ...base, Td: 2.5, N: 40 }),
        b = sim({ ...o, ...PI });
      return {
        H,
        pv: [{ t: a.t, y: a.y }],
        sp: { t: a.t, y: a.sp },
        op: [
          { t: b.t, y: b.u, cls: 'of-faint' },
          { t: a.t, y: a.u },
        ],
      };
    };

    // --- object types (open loop)
    const ol = (o, H) => {
      const r = sim({ man: [H * 0.08, 1], H, ...o });
      return { H, pv: [{ t: r.t, y: r.y }], op: [{ t: r.t, y: r.u }] };
    };
    G.fopdt = () => ol({ K: 1, T: 10, L: 2 }, 60);
    G.order2 = () => ol({ K: 1, T: 5, L: 1, pre: 5 }, 60);
    G.integ = () => ol({ kr: 0.04, L: 3, T: 1 }, 60);
    G.dead = () => ol({ K: 1, T: 3, L: 12 }, 60);

    // --- valve characteristics
    G.valve = () => {
      const t = [],
        lin = [],
        eq = [],
        qo = [];
      for (let i = 0; i <= 100; i++) {
        const v = i / 100;
        t.push(i);
        lin.push(v * 100);
        eq.push(Math.pow(50, v - 1) * 100);
        qo.push(Math.sqrt(v) * 100);
      }
      return {
        H: 100,
        yMin: 0,
        yMax: 100,
        pv: [
          { t, y: qo, cls: 'of-c2' },
          { t, y: lin, cls: 'of-pv' },
          { t, y: eq, cls: 'of-c3' },
        ],
        pvLabel: 'Q',
        xLabel: 'ход клапана, %',
        ticks: true,
        aria: 'Характеристики клапана',
      };
    };

    /* A picture is computed when its section opens for the first time */
    drawIn = (box) =>
      box.querySelectorAll('.gfx[data-g]:empty').forEach((el) => {
        try {
          chart(el, G[el.dataset.g]());
        } catch (e) {
          el.textContent = '';
        }
      });
    $('#ref').addEventListener(
      'toggle',
      (e) => {
        if (e.target.open) drawIn(e.target);
      },
      true,
    );
  })();

  /* ---------- links into collapsed reference sections ---------- */
  function openTarget(id, step = false) {
    const el = id && document.getElementById(id),
      view = el && el.closest('[data-view]');
    if (!el) return;
    if (view) window.pidApp.show(view.dataset.view, step);
    if (view && view.id === 'ref' && window.pidFind) window.pidFind.clear();
    let d = el.closest('details');
    while (d) {
      d.open = true;
      d = d.parentElement && d.parentElement.closest('details');
    }
    if (el.tagName === 'DETAILS') el.open = true;
    drawIn(el.closest('details') || el); /* before the scroll: the pictures take their height */
    requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href').slice(1);
    const el = id && document.getElementById(id);
    if (el && (el.tagName === 'DETAILS' || el.closest('details'))) {
      e.preventDefault();
      openTarget(id, true);
      try {
        history.replaceState(null, '', `#${id}`);
      } catch (err) {}
    }
  });
  if (location.hash && !location.hash.slice(1).match(/^(tune|box|ref)$/)) openTarget(location.hash.slice(1));

  /* ---------- links with the sandbox ---------- */
  window.pidTune = {
    goals: GOALS,
    shown(first) {
      if (!first) drawChart();
      updBar();
    } /* at the start the chart has just been drawn */,
    result() {
      return (
        cur && {
          m: cur.m,
          type: cur.type,
          p: cur.rec.p,
          lam: cur.rec.lam,
          goal: state.goal,
          unit: state.unit,
          src: state.src,
          loop: $('#loopSel').value,
          step: state.src === 'lvl' ? { u0: num('#lvU0'), y0: num('#lvY0') } : { u0: num('#u0'), y0: num('#y0') },
          other: (g) => {
            const r = recommend(cur.m, cur.type, g);
            if (r.scale) r.p.Kp *= r.scale;
            return r.p;
          },
        }
      );
    },
    setModel(K, T, L, unit) {
      put('#inK', K);
      put('#inT', T);
      put('#inL', L);
      state.unit = unit;
      syncUnits();
      setSrc('model');
    },
    /* Written as a step test of 10 % that moves the level by about 5 % */
    setLevel(k, L, unit) {
      const t = +(0.5 / k).toPrecision(2),
        v = { lvU0: 50, lvU1: 60, lvY0: 50, lvY1: +(50 + 10 * k * t).toPrecision(7), lvT: t, lvL: L };
      for (const id in v) put(`#${id}`, v[id]);
      state.unit = unit;
      syncUnits();
      setSrc('lvl');
    },
    setSrc,
    toast,
    fmt,
    copy: (s) => copyText(s, 'Код скопирован'),
    toNum,
  };
  $('#toBox').addEventListener('click', () => window.pidApp.tryOut(window.pidTune.result()));

  /* Folded on a phone, open on a wide screen */
  const wide = matchMedia('(min-width: 861px)'),
    fold = () =>
      ['#objBox', '#typeBox'].forEach((s) => {
        $(s).open = wide.matches;
      });
  fold();
  wide.addEventListener('change', fold);

  restore();
  syncUnits();
  setSrc(state.src);
})();
