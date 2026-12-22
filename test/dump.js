// Runs the page model for the acceptance scenarios and dumps PV for check_model.py
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const m = src.match(/<script id="model">([\s\S]*?)<\/script>/);
const { Sim, SCN } = new Function((m ? m[1] : src) + ';return {Sim,SCN}')();
const get = (id) => SCN.find((s) => s.id === id).make();
const cases = {
  'Спокойный контур': get('calm'),
  'Большое запаздывание': get('dead'),
  Уровень: get('level'),
  'Насыщение (дополнительно)': get('windup'),
  'D без шума (дополнительно)': get('noise'),
};
cases['D без шума (дополнительно)'].meas.noise = 0;
const nl = (S, f) => {
  S.valve.rate = null;
  S.meas.noise = 0;
  f?.(S);
  return S;
};
const extra = {
  'Равнопроцентный клапан': nl(get('eqv')),
  'Нагрев и остывание': nl(get('heat')),
  'Уровень, равнопроцентный': nl(get('level'), (S) => {
    S.valve.ch = 'eq';
  }),
  'Общий объект, всё вместе': nl(get('calm'), (S) => {
    S.valve.ch = 'eq';
    S.obj.T2 = 25;
  }),
};
const out = [];
for (const [name, S] of [...Object.entries(cases), ...Object.entries(extra)])
  for (const w of ['A', 'B']) {
    const r = Sim.run(S, w);
    out.push({ name, w, S, nl: name in extra, t: [...r.t], pv: [...r.pv], u: [...r.u] });
  }
fs.writeFileSync(process.argv[3], JSON.stringify(out));
