// The step-by-step core against the first version, and the live mode against the whole-chart run
const fs = require('fs');
const load = (f) => {
  const s = fs.readFileSync(f, 'utf8'),
    m = s.match(/<script id="model">([\s\S]*?)<\/script>/);
  return new Function((m ? m[1] : s) + ';return {Sim,SCN}')();
};
const neu = load(process.argv[2]),
  old = process.argv[3] && load(process.argv[3]);
let bad = 0,
  compared = 0;
const ok = (n, c, x = '') => {
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + ' ' + x);
};
const diff = (a, b) => {
  let m = a.length === b.length ? 0 : Infinity;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
};
const same = (a, b) =>
  ['os', 'ts', 'dev'].every(
    (k) => a[k] === b[k] || Math.abs(a[k] - b[k]) < (k === 'os' ? 0.05 : 1e-6),
  ); /* the last sample now counts in the overshoot */
const variants = (S) => {
  const c = (f) => {
    const x = JSON.parse(JSON.stringify(S));
    f(x);
    return x;
  };
  return {
    план: S,
    ручной: c((x) => {
      x.act.mode = 'man';
    }),
    'ручной на время': c((x) => {
      x.act.mode = 'win';
    }),
    'всё сразу': c((x) => {
      x.valve = { rate: 4, st: 1, bl: 2 };
      x.meas.noise = 0.7;
      x.A.d = 1;
      x.A.db = 0.3;
      x.B.imax = 70;
      x.obj.L = 1.234;
    }),
    'клапан и T вниз': c((x) => {
      x.valve.ch = 'eq';
      x.obj.T2 = x.obj.T * 3;
    }),
  };
};
for (const sc of neu.SCN)
  for (const [name, S] of Object.entries(variants(sc.make())))
    for (const w of 'AB') {
      if (S.valve.ch !== 'eq') S.act.u0 = neu.Sim.startOut(S); /* the first version took it as given */
      const r = neu.Sim.run(S, w);
      /* The first version had no natural limits: compare where it stays inside the scale */
      if (old && sc.proc !== 2 && S.valve.ch !== 'eq' && S.obj.T2 == null && old.Sim.run(S, w).pvm.every((v) => v >= 0 && v <= 100)) {
        compared++;
        const o = old.Sim.run(S, w);
        const e = Math.max(
          diff(r.pv, o.pv),
          diff(r.pvm, o.pvm),
          diff(r.u, o.u),
          diff(r.pos, o.pos),
          Math.abs(r.iae - o.iae),
          Math.abs(r.travel - o.travel),
        );
        if (e > 1e-6 || !same(r.metrics, o.metrics))
          ok(`старая версия: ${sc.id} ${name} ${w}`, false, e + JSON.stringify([r.metrics, o.metrics]));
      }
      const L = neu.Sim.makeLoop(S, w, { live: true, ov: { sp: null, d: null, man: null, um: null } });
      for (let i = 0; i <= L.N; i++) L.step();
      const v = L.view();
      if (diff(v.pv, r.pv) > 0 || diff(v.u, r.u) > 0 || !same(v.metrics, r.metrics)) ok(`живой режим: ${sc.id} ${name} ${w}`, false);
    }
ok(neu.SCN.length + ' сценариев × 5 режимов × A и B просчитаны', !old || compared > 60, 'со старой версией сравнено ' + compared);
// Natural limits: a closed or fully open actuator, any load, every scenario
{
  const { Sim, SCN } = neu;
  let n = 0;
  for (const sc of SCN)
    for (const um of [0, 3, 100])
      for (const d of [-100, -20, 0, 20, 100])
        for (const kick of [false, true])
          for (const ch of ['lin', 'eq']) {
            const S = sc.make();
            S.valve.ch = ch;
            const ov = { sp: null, d, man: true, um },
              L = Sim.makeLoop(S, 'A', { live: true, ov }),
              z = Sim.zeroOf(S);
            S.act.mode = 'auto';
            if (kick) {
              ov.man = null;
              for (let i = 0; i < L.N / 2; i++) L.step();
              ov.man = true;
            }
            for (let i = 0; i < L.N * 3; i++) L.step();
            const v = L.view(),
              pv = v.pv.at(-1),
              T = (x) => `${sc.id} ${ch} выход ${um} возмущение ${d}: PV ${pv.toFixed(2)} ${x}`;
            n++;
            if (![...v.pvm].every((x) => x >= 0 && x <= 100)) ok(T('датчик вне шкалы'), false);
            if (![...v.pv].every((x) => x >= -1e-9 && Number.isFinite(x))) ok(T('ниже нуля'), false);
            if (um === 0 && z !== null && Math.abs(pv - z) > 0.05) ok(T('закрытый клапан, ждали ' + z), false);
            /* A drum without steam flow has no outflow: the level may stay above */
            if (um === 0 && S.obj.type === 'int' && d <= 50 && (S.proc !== 'drum' || d >= 0) && pv > S.act.sp0)
              ok(T('уровень вырос при закрытом клапане'), false);
            if (S.proc === 'flow' && um === 0 && v.pvm.at(-1) > 0.001) ok(T('шум без потока'), false);
          }
  ok('пределы: ' + n + ' прогонов с закрытым и открытым клапаном', true);
  for (const id of ['flow', 'press', 'temp', 'draft']) {
    const S = SCN.find((x) => x.id === id).make();
    ok('начальный выход сходится с K: ' + id, Math.abs(Sim.startOut(S) - S.act.u0) < 1e-9, Sim.startOut(S));
  }
  const S = SCN.find((x) => x.id === 'tank').make(),
    ov = { sp: null, d: 0, man: true, um: 0 },
    L = Sim.makeLoop(S, 'A', { live: true, ov });
  for (let i = 0; i < L.N; i++) L.step();
  ok('бак опустел и стоит на нуле', L.view().pv.at(-1) === 0);
  ov.um = 100;
  for (let i = 0; i < L.N * 1.5; i++) L.step();
  ok('полный бак стоит на 100 %', L.view().pv.at(-1) === 100);
  ov.man = false;
  for (let i = 0; i < L.N; i++) L.step();
  ok('из полного бака автомат возвращает уровень', Math.abs(L.view().pv.at(-1) - 60) < 1, L.view().pv.at(-1).toFixed(2));
}
// Valve characteristic
{
  const { Sim, SCN } = neu,
    S = SCN.find((x) => x.id === 'eqv').make(),
    near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
  ok(
    'закрыт 0, открыт 100, растёт',
    Sim.flow(S, 0) === 0 && near(Sim.flow(S, 100), 100) && [...Array(100).keys()].every((x) => Sim.flow(S, x + 1) > Sim.flow(S, x)),
    Sim.flow(S, 50).toFixed(2) + ' % при 50 %',
  );
  ok(
    'наклон равен численному',
    [5, 40, 90].every((x) => near(Sim.slope(S, x), (Sim.flow(S, x + 1e-4) - Sim.flow(S, x - 1e-4)) / 2e-4, 1e-5)),
  );
  for (const id of ['flow', 'press', 'temp', 'calm'])
    for (const ch of ['lin', 'eq']) {
      const Z = SCN.find((x) => x.id === id).make();
      Z.valve = { ch, rate: null, st: 0, bl: 0 };
      Z.meas.noise = 0;
      Z.act.d = 0;
      Z.act.mode = 'man';
      Z.act.dur = 40 * Z.obj.T;
      const x0 = Sim.startOut(Z),
        k = Sim.gainAt(Z, x0);
      Z.act.um = Sim.openFor(Z, Z.act.sp1);
      const end = Sim.run(Z, 'A').pv.at(-1);
      Z.act.um = x0 + 0.01;
      const g = (Sim.run(Z, 'A').pv.at(-1) - Z.act.sp0) / 0.01;
      ok(
        `открытие и усиление верны: ${id} ${ch}`,
        near(end, Z.act.sp1, 1e-3) && near(g / k, 1, 1e-3),
        `${end.toFixed(3)} из ${Z.act.sp1}, ${g.toFixed(3)} и ${k.toFixed(3)}`,
      );
    }
}
// Long live run: history is trimmed, results must equal an untrimmed run with the same step
{
  const S = neu.SCN.find((x) => x.id === 'stick').make(),
    T = JSON.parse(JSON.stringify(S));
  const L = neu.Sim.makeLoop(S, 'A', { live: true });
  const n = L.N * 30;
  for (let i = 0; i <= n; i++) L.step();
  const v = L.view(L.now.t - S.act.dur);
  T.act.dur = S.act.dur * 30;
  T.meas.ts = L.dt * Math.round(S.meas.ts / L.dt);
  ok('после 30 экранов окно полное', v.t.length >= L.N && v.t.length <= L.N + 2, v.t.length + ' точек, t = ' + L.now.t.toFixed(1));
  ok('нет NaN', v.pv.every(Number.isFinite) && v.u.every(Number.isFinite));
  ok('автоколебания продолжаются', Math.max(...v.pv) - Math.min(...v.pv) > 2);
}
// Cascade and feedforward
{
  const make = (id, sch) => {
    const S = neu.SCN.find((x) => x.id === id).make();
    S.meas.noise = 0;
    S.A.sch = sch;
    return S;
  };
  const M = {};
  for (const id of ['exch', 'drum']) for (const sch of ['one', 'cas', 'ff', 'both']) M[id + sch] = neu.Sim.run(make(id, sch), 'A').metrics;
  const less = (a, b, k, part) => M[a][k] < M[b][k] * part;
  const all = (k) =>
    Object.entries(M)
      .map(([n, m]) => `${n} ${m[k].toFixed(1)}`)
      .join(', ');
  ok(
    'упреждение уменьшает отклонение от нагрузки',
    less('exchff', 'exchone', 'dev', 0.7) && less('drumff', 'drumone', 'dev', 0.7),
    all('dev'),
  );
  ok(
    'каскад уменьшает отклонение от перепада',
    less('exchcas', 'exchone', 'sup', 0.4) && less('drumcas', 'drumone', 'sup', 0.4),
    all('sup'),
  );
  ok('без каскада перепад виден только по PV', Math.abs(M.drumff.sup - M.drumone.sup) < 1);
  /* More steam: the level rises first and falls without water */
  {
    const S = make('drum', 'one');
    S.act.mode = 'man';
    S.act.um = 50;
    S.act.t0 = 0;
    S.act.d2 = 0;
    const r = neu.Sim.run(S, 'A'),
      at = (t) => r.pv[r.t.findIndex((x) => x >= t - 1e-9)];
    ok(
      'уровень сначала вспухает, потом падает',
      at(80) > 55 && at(80) < 62 && at(260) < 30,
      [60, 80, 260].map((t) => at(t).toFixed(1)).join(' '),
    );
    S.act.d = 0;
    S.act.um = 60;
    S.act.t0 = 60;
    const w = neu.Sim.run(S, 'A'),
      wat = (t) => w.pv[w.t.findIndex((x) => x >= t - 1e-9)];
    ok('холодная вода сначала опускает уровень', wat(70) < 50 && wat(200) > 55, [60, 70, 200].map((t) => wat(t).toFixed(1)).join(' '));
  }
  /* The structure is changed at work, with a load on: no bump of the output */
  for (const id of ['exch', 'drum']) {
    const S = make(id, 'one'),
      ov = { sp: 50, d: 15, d2: -20, man: null, um: null },
      L = neu.Sim.makeLoop(S, 'A', { live: true, ov });
    const go = (t) => {
      const end = L.now.t + t;
      while (L.now.t < end - 1e-9) L.step();
      return L.view().u.at(-1);
    };
    let u = go(1500),
      jump = 0;
    for (const sch of ['both', 'one', 'ff', 'cas', 'ff', 'both', 'cas', 'one']) {
      S.A.sch = sch;
      for (let i = 0; i < 20; i++) {
        const v = go(0.5);
        jump = Math.max(jump, Math.abs(v - u));
        u = v;
      }
    }
    ok('смена схемы без скачка выхода: ' + id, jump < 0.5, jump.toFixed(3) + ' %');
    ov.man = true;
    ov.um = 30;
    go(5);
    ov.man = false;
    S.A.sch = 'both';
    u = 30;
    ok('возврат из ручного в каскад без скачка: ' + id, Math.abs(go(0.5) - u) < 2, go(0).toFixed(2));
  }
  /* The valve cannot give enough: the output leaves its limit as soon as the pressure is back */
  {
    const S = make('drum', 'both'),
      ov = { sp: 50, d: 30, d2: -60, man: null, um: null },
      L = neu.Sim.makeLoop(S, 'A', { live: true, ov });
    const go = (t) => {
      const end = L.now.t + t;
      while (L.now.t < end - 1e-9) L.step();
      return L.view();
    };
    const full = go(100).u.at(-1);
    ov.d2 = 0;
    const v = go(600);
    ok(
      'после упора клапана уровень возвращается без заброса',
      full === 100 && Math.max(...v.pv) < 60 && Math.abs(v.pv.at(-1) - 50) < 1,
      Math.max(...v.pv).toFixed(1),
    );
  }
}
// Overrides
{
  const S = neu.SCN.find((x) => x.id === 'calm').make(),
    ov = { sp: null, d: null, man: null, um: null },
    L = neu.Sim.makeLoop(S, 'A', { live: true, ov });
  const go = (t) => {
    while (L.now.t < t - 1e-9) L.step();
  };
  go(40);
  ov.sp = 60;
  go(41);
  ov.sp = 65;
  go(68);
  const m = L.view().metrics;
  ok('две смены уставки подряд считаются одной', m.os > 3 && m.os < 6 && m.ts < 14, JSON.stringify(m));
  ok('план уставки отменён', L.now.sp === 65);
  const u = L.view().u.at(-1);
  ov.man = true;
  go(72);
  ok('ручной держит выход', Math.abs(L.view().u.at(-1) - u) < 1e-9);
  ov.um = 20;
  go(73);
  ok('выход в ручном задаётся', L.view().u.at(-1) === 20);
  const before = 20;
  ov.man = false;
  go(73.15);
  ok('возврат в автомат без скачка', Math.abs(L.view().u.at(-1) - before) < 1.5, L.view().u.at(-1));
}
console.log(bad ? 'НЕ ПРОЙДЕНО ' + bad : 'ВСЁ ПРОЙДЕНО');
process.exit(bad ? 1 : 0);
