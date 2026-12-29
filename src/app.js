/* A menu of tiles and the sections behind it. This block switches them and carries an object and its settings between the calculator and the sandbox */
window.pidApp = (() => {
  const VIEWS =
      'home tune box ref signal proto types wiring tools codes nets dict diag train exam meas scan src book kip cores prox ex ip cmd'.split(' '),
    root = document.documentElement;
  const nice = (x) => {
    const m = 10 ** Math.floor(Math.log10(x)),
      e = x / m;
    return +([1, 2, 5].filter((v) => v <= e + 1e-9).pop() * m).toPrecision(6);
  };
  const round = (x, d = 5) => +x.toPrecision(d);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const top = (y = 0) => window.scrollTo({ top: y, behavior: 'instant' });
  /* One dot of the screen in CSS pixels: the tiles of the menu are cut to whole dots, so both columns come out equal */
  const dot = () => root.style.setProperty('--dot', 1 / devicePixelRatio + 'px');
  addEventListener('resize', dot);
  dot();
  const scroll = {};
  /* The tabs in the bar make one section of several views, the first of them is the view that its tile opens */
  const tabsOf = (v) => document.querySelector(`.tabs:has([data-tab=${v}])`);
  let view = null,
    depth = 0 /* steps in the history above the menu */,
    then = null /* the tab to open after a return in the history */,
    source = null; /* source = the sandbox state the calculator was opened from */

  function put(how, id, d) {
    try {
      history[how]({ depth: d }, '', '#' + id);
      depth = d;
    } catch (e) {}
  }
  /* step: the Back button returns from here to the former place */
  function show(v, step = true) {
    if (!VIEWS.includes(v) || v === view) return;
    if (view) scroll[view] = window.scrollY;
    view = v;
    root.dataset.view = v;
    document.querySelectorAll('main [data-view]').forEach((e) => {
      e.hidden = e.dataset.view !== v;
    });
    document.getElementById('pages').hidden = v === 'box';
    const tabs = tabsOf(v),
      main = tabs?.firstElementChild.dataset.tab || v;
    document.querySelectorAll('.tabs').forEach((e) => {
      e.hidden = e !== tabs;
    });
    document.getElementById('where').textContent = main === 'tune' ? 'ПИД' : document.querySelector(`#${main} h2`).textContent;
    document.querySelectorAll('nav a').forEach((e) => {
      if (e.dataset.tab === v) e.setAttribute('aria-current', 'page');
      else e.removeAttribute('aria-current');
    });
    window.pidBox?.sleep(v !== 'box');
    if (v === 'tune') window.pidTune?.shown();
    else document.getElementById('mbar').hidden = true;
    top(scroll[v]);
    if (step) put('pushState', v, depth + 1);
  }
  /* The menu lies at the bottom of the history. The tabs of one section replace each other, so one Back leads to the menu from any of them */
  function go(v) {
    const d = v === 'home' ? 0 : tabsOf(v)?.contains(tabsOf(view)) ? 1 : depth + 1;
    if (d < depth) {
      then = v;
      history.go(d - depth);
    } else {
      show(v, false);
      put(d > depth ? 'pushState' : 'replaceState', v, d);
    }
  }
  const viewOf = (id) => (VIEWS.includes(id) ? id : (id && document.getElementById(id)?.closest('[data-view]')?.id) || 'home');
  /* Each view keeps its own place; a reload is left to the browser */
  history.scrollRestoration = 'manual';
  addEventListener('pagehide', () => (history.scrollRestoration = 'auto'));
  addEventListener('popstate', (e) => {
    depth = e.state?.depth || 0;
    if (then) put('replaceState', then, depth);
    then = null;
    show(viewOf(location.hash.slice(1)), false);
  });
  /* Fonts come after the first screen: a canvas does not repaint its text by itself */
  document.fonts?.addEventListener?.('loadingdone', () => {
    if (view === 'tune') window.pidTune?.shown();
    window.pidBox?.redraw();
  });
  /* The scanner is an app of its own. On Android its tile opens it, and where it is not installed Chrome comes to #scan */
  const scan = document.querySelector('.tile[data-tab=scan]');
  if (/Android/.test(navigator.userAgent) && !window.claude) {
    const none = encodeURIComponent(location.href.split('#')[0] + '#scan');
    scan.href = `intent://open#Intent;scheme=naladchik-scanner;package=ee.naladchik.scanner;S.browser_fallback_url=${none};end`;
    delete scan.dataset.tab;
  }
  document.querySelectorAll('[data-tab]').forEach((e) =>
    e.addEventListener('click', (ev) => {
      ev.preventDefault();
      go(e.dataset.tab);
    }),
  );

  /* ---------- calculator → sandbox ---------- */
  /* Typical start values go to the process of the same kind, an identified model becomes an object of its own */
  const LOOPS = { flow: 'flow', lpress: 'press', gpress: 'press', levelavg: 'tank', level: 'tank', temp: 'temp' };
  function canTry(r) {
    if (!r?.m) return false;
    if (r.m.int) return r.m.k >= 1e-5 && r.m.k <= 100;
    return r.m.none ? document.getElementById('loopSel').value in LOOPS : !!r.m.hasModel && r.m.K >= 0.01 && r.m.K <= 100;
  }
  const ctl = (p, k, n) => ({
    p: round(p.Kp),
    i: isFinite(p.Ti) ? round(p.Ti * k) : 0,
    d: round(p.Td * k),
    umin: 0,
    umax: 100,
    imin: null,
    imax: null,
    n,
    db: 0,
    aw: true,
  });

  function typical(r, sec, alt) {
    const S = SCN.find((s) => s.id === LOOPS[r.loop]).make(),
      k = sec / (S.unit === 'min' ? 60 : 1);
    S.A = ctl(r.p, k, r.m.N);
    S.B = ctl(r.other(alt), k, r.m.N);
    return S;
  }
  /* What the calculator needs to know about the sandbox object. A valve that acts unevenly is taken at its strongest,
     unequal heating and cooling at the faster of the two: both keep the setting on the safe side */
  function modelOf(S) {
    const o = S.obj,
      flow = PROC[S.proc].multi && Sim.hasFlow(S.A); /* a flow controller inside makes the valve linear */
    /* Cold water lowers the level of a drum first, the controller sees that as a delay */
    if (S.proc === 'drum')
      return { type: 'int', kr: round(flow ? o.kr : o.kr * Sim.slope(S, Sim.startOut(S))), L: round(o.L + o.sh / o.kr) };
    if (o.type === 'int') return { type: 'int', kr: o.kr, L: o.L };
    const x1 = Sim.openFor(S, S.act.sp1),
      T = Sim.faster(o);
    return {
      type: 'self',
      K: round(Math.max(Sim.gainAt(S, Sim.startOut(S)), x1 === null ? 0 : Sim.gainAt(S, x1))),
      T,
      L: round(Math.max(o.L, 0.05 * T)),
    };
  }
  /* The object came from the sandbox: return to the same process, the former setting becomes B */
  function backHome(obj, unit, A) {
    const o = source && modelOf(source);
    if (
      !o ||
      source.unit !== unit ||
      o.type !== obj.type ||
      ['K', 'T', 'kr', 'L'].some((k) => k in o && Math.abs(o[k] - obj[k]) > 1e-3 * Math.abs(o[k]))
    )
      return null;
    const S = copy(source),
      was = S.A;
    S.B = S.form === 'par' ? { ...was, i: was.i > 0 ? round(was.p / was.i, 12) : 0, d: round(was.d / was.p, 12) } : was;
    S.A = { ...was, p: A.p, i: A.i, d: A.d };
    S.form = 'isa';
    return S;
  }
  /* A tank: a small setpoint step, then the load jump the user expects */
  function fromLevel(r, obj, unit, A, B, k) {
    const inside = (v) => v >= 5 && v <= 85,
      y0 = inside(r.step.y0) ? r.step.y0 : 50,
      u0 = inside(r.step.u0) ? r.step.u0 : 50,
      tau = (r.lam + r.m.L) * k;
    const dy = Math.max(0.1, nice(Math.min(5, r.m.D, 95 - y0, (95 - u0) / (1.2 * A.p))));
    return window.pidBox.base({
      proc: 'tank',
      unit,
      obj,
      A,
      B,
      meas: { ts: Math.max(0.001, nice(Math.max(Math.min(obj.L, tau / 10) / 10, tau / 1000))) },
      act: {
        sp0: y0,
        sp1: round(y0 + dy),
        tsp: 0,
        u0,
        um: round(Math.min(100, u0 + 5)),
        t0: 0,
        d: -round(Math.min(100, r.m.d), 3),
        td: round(10 * tau, 3),
        t1: round(4 * tau, 2),
        t2: round(6 * tau, 2),
        dur: Math.max(1, round(20 * tau, 3)),
      },
    });
  }
  function fromModel(r, obj, unit, A, B) {
    /* The operating point of the step test is kept when it is in % of scale */
    const t = r.step,
      own = r.src === 'step' && r.m.sign > 0 && [t.y0, t.u0].every((v) => v >= 5 && v <= 85),
      y0 = own ? t.y0 : 40,
      u0 = own ? t.u0 : 40;
    /* The step is small enough for the output to stay off its limits, as in the chart of the calculator */
    const dy = Math.max(0.1, nice(Math.min(10, 95 - y0, (95 - u0) / Math.max(1.3 * A.p, 1.6 / obj.K)))),
      H = 12 * (obj.L + obj.T);
    return window.pidBox.base({
      unit,
      obj,
      A,
      B,
      meas: { ts: Math.max(0.001, nice(Math.max(Math.min(obj.T, obj.L) / 20, H / 20000))) },
      act: {
        sp0: y0,
        sp1: round(y0 + dy),
        tsp: 0,
        u0,
        um: round(u0 + 10),
        t0: 0,
        d: -round(dy / obj.K / 2, 2),
        td: round(H / 2, 3),
        t1: round(H / 4, 2),
        t2: round(H / 2.5, 2),
        dur: Math.max(1, round(H, 3)),
      },
    });
  }
  /* The words about the object. Only the facts are saved with it, so the words follow the language of the page */
  function about({ say, see, note }) {
    if (!say) return root.lang === 'ru' ? { see, note } : {}; /* saved by 1.6 or earlier, in Russian */
    const [a, b] = say.goals.map((g) => window.pidTune.goals[g].name);
    return {
      see: say.back
        ? 'A: новый расчёт. B: настройка, которая была в песочнице.'
        : `A: ваш расчёт, цель «${a}». B: цель «${b}» для того же объекта.`,
      note: say.typical ? 'Объект типовой, не ваш контур.' : say.mirror ? 'Объект обратного действия показан зеркально.' : '',
    };
  }
  function tryOut(r) {
    if (!canTry(r)) return;
    const sec = { s: 1, min: 60, h: 3600 }[r.unit],
      alt = r.goal === 'fast' ? 'bal' : 'fast';
    let S,
      spd = 0;
    const say = { goals: [r.goal, alt] };
    if (r.m.none) {
      S = typical(r, sec, alt);
      say.typical = true;
    } else {
      const unit = r.unit === 's' ? 's' : 'min',
        k = sec / (unit === 'min' ? 60 : 1); /* the sandbox counts in seconds or minutes */
      const obj = r.m.int
          ? { type: 'int', kr: round(r.m.k / k), L: round(r.m.L * k) }
          : { type: 'self', K: round(r.m.K), T: round(r.m.T * k), L: round(r.m.L * k) },
        A = ctl(r.p, k, r.m.N),
        B = ctl(r.other(alt), k, r.m.N);
      S = backHome(obj, unit, A);
      if (S) say.back = true;
      else S = r.m.int ? fromLevel(r, obj, unit, A, B, k) : fromModel(r, obj, unit, A, B);
      const real = S.act.dur * (unit === 'min' ? 60 : 1);
      spd = [1, 5, 20].find((v) => real / v <= 60) || 60; /* the whole run takes about a minute */
      if (r.m.sign < 0) say.mirror = true;
    }
    window.pidBox.own({ S, say, spd });
    show('box');
    top();
  }

  /* ---------- sandbox → calculator ---------- */
  function calculate(state) {
    source = state;
    const o = modelOf(state),
      uneven = o.type === 'self' && (state.valve.ch === 'eq' || state.obj.T2 !== null);
    show('tune');
    if (o.type === 'int') window.pidTune.setLevel(o.kr, o.L, state.unit);
    else window.pidTune.setModel(o.K, o.T, o.L, state.unit);
    if (uneven) window.pidTune.toast('Взяты наибольшее усиление и меньшее T: так надёжнее');
    document.getElementById('result').scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  /* ---------- handbook → sandbox ---------- */
  document.getElementById('toLvl').addEventListener('click', (e) => {
    e.preventDefault();
    show('tune');
    window.pidTune.setSrc('lvl');
    top();
  });
  const LIVE = { valve: 'eqv', highkp: 'calm', strongi: 'level', windup: 'windup', stick: 'stick', noise: 'noise', dead: 'dead' };
  const tryLive = (id, card) => {
    const b = document.createElement('button');
    b.className = 'btn try';
    b.type = 'button';
    b.textContent = 'Показать вживую';
    b.dataset.live = id;
    b.addEventListener('click', () => {
      window.pidBox.open(id);
      show('box');
      top();
    });
    card.append(b);
  };
  for (const g in LIVE) tryLive(LIVE[g], document.querySelector(`.gfx[data-g="${g}"]`).closest('.gcard'));
  document.querySelectorAll('[data-show]').forEach((e) => tryLive(e.dataset.show, e));

  /* The first tap on a number selects it, so typing replaces it; the next tap puts the cursor. The browser sets the cursor itself
     between the two events, so the selection comes last */
  let fresh = null;
  addEventListener('pointerdown', (e) => {
    const el = e.composedPath()[0];
    fresh = el.matches?.(':is(input, textarea)[inputmode]:not(:focus)') ? el : null;
  });
  addEventListener('click', (e) => {
    if (fresh && fresh === e.composedPath()[0] && fresh.selectionStart === fresh.selectionEnd) fresh.select();
    fresh = null;
  });

  /* A table or a listing wider than the screen can be scrolled from the keyboard */
  const wide = new ResizeObserver((l) =>
    l.forEach(({ target: e }) => {
      if (e.scrollWidth > e.clientWidth + 1) {
        e.tabIndex = 0;
        e.setAttribute('role', 'group');
        e.setAttribute('aria-label', 'Прокручивается вбок');
      } else for (const a of ['tabindex', 'role', 'aria-label']) e.removeAttribute(a);
    }),
  );
  document.querySelectorAll('.tw, pre.code').forEach((e) => wide.observe(e));

  function start() {
    const id = location.hash.slice(1),
      v = viewOf(id);
    if (history.state?.depth >= 0) depth = history.state.depth; /* a reload */
    else {
      put('replaceState', 'home', 0);
      if (v !== 'home') put('pushState', id, 1);
    }
    if (v === 'home' || v === id) show(v, false);
    else window.pidTune.openTarget(id, false);
  }
  /* Sections made of choices: a button [data-<key>="value"] sets now[key], a part [data-for="key=value …"] is seen only with these values, "a|b" is any of the two */
  function choices(id, now, change) {
    for (const k in now)
      for (const b of document.querySelectorAll(`#${id} [data-${k}]`))
        b.addEventListener('click', () => {
          now[k] = b.dataset[k];
          change(k);
        });
  }
  function choose(id, now) {
    for (const k in now)
      for (const b of document.querySelectorAll(`#${id} [data-${k}]`)) b.setAttribute('aria-pressed', String(b.dataset[k] === now[k]));
    for (const e of document.querySelectorAll(`#${id} [data-for]`))
      e.hidden = !e.dataset.for.split(' ').every((c) => c.split('=')[1].split('|').includes(now[c.split('=')[0]]));
  }
  /* What was stored, without the values that have no button any more */
  function chosen(id, now, stored) {
    for (const k in now) if (document.querySelector(`#${id} [data-${k}="${CSS.escape(stored[k])}"]`)) now[k] = stored[k];
  }
  /* The unit of a scale: the button keeps its key as the value and opens the list, a unit of one's own is typed over the button */
  const list = document.getElementById('units'),
    named = (key) => list.querySelector(`[data-unit="${key}"]`)?.textContent;
  let asks = null;
  function unit(button, field, change) {
    const own = () => button.value === 'own';
    button.addEventListener('click', () => {
      asks = { button, field, change };
      for (const b of list.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === button.value));
      list.showModal();
    });
    field.addEventListener('input', change);
    return {
      name: () => (own() ? field.value.trim() : named(button.value)),
      paint() {
        field.hidden = !own();
        button.querySelector('span').textContent = own() ? '' : named(button.value);
        button.setAttribute('aria-label', 'Единица: ' + this.name());
      },
    };
  }
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-unit]');
    if (!b && e.target !== list && !e.target.closest('#unitsX')) return; /* the backdrop is the dialog itself */
    list.close();
    if (!b) return;
    asks.button.value = b.dataset.unit;
    asks.change();
    if (b.dataset.unit === 'own') asks.field.focus();
  });
  const groups = [...list.querySelectorAll('.u-grid')]; /* by the alphabet of the page's language */
  groups.sort((a, b) => a.firstElementChild.textContent.localeCompare(b.firstElementChild.textContent, root.lang));
  groups[0].parentNode.append(...groups);

  const dec = root.lang === 'en' ? '.' : ',';
  const fixed = (x, d) => (+x.toFixed(d) || 0).toFixed(d).replace('.', dec).replace('-', '−');
  /* A table. The numbers of a column end at one line, and the column stands in the middle under its heading. A sign > or < hangs outside.
     From the column nums on the cells are text; −1: only the first column is text */
  function fill(body, rows, nums) {
    const wide = (i) => Math.max(...rows.map((r) => r[i].replace(/^[<>]/, '').length));
    body.replaceChildren(
      ...rows.map((cells) => {
        const tr = document.createElement('tr');
        cells.forEach((c, i) => {
          const td = tr.insertCell();
          if (nums < 0 ? !i : i >= nums) return (td.textContent = c);
          const box = td.appendChild(document.createElement('span'));
          box.style.width = wide(i) + 'ch';
          box.textContent = c;
        });
        return tr;
      }),
    );
  }
  /* A button that does its work only at the second press within four seconds */
  function twice(b, ask, act) {
    const label = b.textContent;
    let timer = 0;
    const disarm = () => {
      clearTimeout(timer);
      timer = 0;
      b.classList.remove('ask');
      b.textContent = label;
    };
    b.addEventListener('click', () => {
      const sure = timer;
      disarm();
      if (sure) return act();
      b.classList.add('ask');
      b.textContent = ask;
      timer = setTimeout(disarm, 4000);
    });
    return disarm;
  }
  /* The verdict under the fields: a coloured word and a sentence, hidden while there is nothing to say */
  function pill(id, [kind, name, say] = ['', '', '']) {
    const p = document.getElementById(id + 'Pill');
    p.className = 'pill ' + kind;
    p.textContent = name;
    document.getElementById(id + 'Say').textContent = say;
    p.parentNode.hidden = !name;
  }
  /* A line of a list: a code with something small under it, then a tag, the meaning and more in grey. "S7-1500" is not broken at its hyphen */
  function entry({ code, sub, tag, text, more }) {
    const el = (name, t) => Object.assign(document.createElement(name), { textContent: t.replace(/(S7-)(?=\d)/g, '$1\u2060') });
    const li = document.createElement('li'),
      about = document.createElement('div');
    li.append(el('b', code), about);
    if (sub) li.firstChild.append(el('small', sub));
    if (tag) about.append(el('small', tag));
    about.append(el('p', text));
    for (const t of [more].flat()) if (t) about.append(el('p', t));
    return li;
  }
  /* The decimal keypad of an iPhone has no minus: a field that may need one gets the full keyboard */
  const minus = (...fields) => {
    if (/iP(hone|ad|od)/.test(navigator.userAgent)) for (const e of fields) e.inputMode = 'text';
  };
  const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
  /* А, В, С, Е, Х of the Russian keyboard look the same: they are taken for the Latin ones */
  const latin = (s) =>
    s.toUpperCase().replace(/[\u0410\u0412\u0421\u0415\u0425]/g, (c) => 'ABCEX'['\u0410\u0412\u0421\u0415\u0425'.indexOf(c)]);
  const clean = (s) => latin(s).replace(/[\s_]/g, '').replace('−', '-');
  /* 00 0C 00, 00-0C-00, 000C00, B#16#00, a dump with addresses before a colon; null where it is not hexadecimal */
  function bytesOf(typed) {
    const list = latin(typed)
      .replace(/(B|W|DW)?#?16#|\b0X|\b[0-9A-F]+:/g, ' ')
      .split(/[\s,;.\-–]+/)
      .filter(Boolean)
      .flatMap((w) => (w.length < 3 ? [w] : w.match(/..?/g)));
    return list.every((w) => /^[0-9A-F]{1,2}$/.test(w)) ? list.map((w) => parseInt(w, 16)) : null;
  }
  return {
    show,
    start,
    choices,
    choose,
    chosen,
    unit,
    named,
    fixed,
    fill,
    twice,
    pill,
    entry,
    hex,
    clean,
    bytesOf,
    minus,
    canTry,
    tryOut,
    calculate,
    about,
    dec,
  };
})();
