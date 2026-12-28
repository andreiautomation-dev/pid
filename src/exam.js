/* Test: a number of random situations in a row and the statistics after the last one. Stands after train.js in the same block.
   With hints a question goes as in the training; without them one answer, right or wrong, leads to the next question */
const EKEY = 'pid-exam';
/* list: the questions { id, run }, i: the one that is asked, list.length when the test is over */
let ex = { n: 10, hints: false, list: [], i: 0 };
const mixed = (l) =>
  l
    .map((x) => [Math.random(), x])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);

/* One situation of every topic in turn, so a test covers as many topics as it can */
function drawn(n) {
  const rows = mixed(Object.keys(TOPICS)).map((t) => mixed(Object.keys(CASES).filter((id) => CASES[id].topic === t))),
    turns = Math.max(...rows.map((r) => r.length)),
    ids = Array.from({ length: turns }, (_, k) => rows.map((r) => r[k]).filter(Boolean)).flat();
  return mixed(ids.slice(0, n)).map((id) => ({ id, run: fresh(mixed(Object.keys(CASES[id].faults))[0]) }));
}

function statistics() {
  const found = (l) => l.filter((q) => q.run.over && !q.run.missed && proved(q)).length,
    sum = (l, get) => l.reduce((n, q) => n + get(q), 0),
    mean = (l) => Math.round(sum(l, earned) / l.length),
    out = (name, value) => `<div><b>${name}</b><output>${value}</output></div>`;
  const topics = Object.entries(TOPICS)
    .map(([t, x]) => [x.name, ex.list.filter((q) => CASES[q.id].topic === t)])
    .filter(([, l]) => l.length)
    .map(([name, l]) => `<tr><th scope="row">${text(name)}</th><td>${found(l)}/${l.length}</td><td>${mean(l)}</td></tr>`)
    .join('');
  const questions = ex.list
    .map(
      (q, i) =>
        `<details class="acc"><summary><span>${i + 1}. ${text(CASES[q.id].name)}</span><small>${earned(q)}</small></summary><div class="acc-body">${review(q)}</div></details>`,
    )
    .join('');
  return (
    `<div class="card key" data-stat tabindex="-1"><h3>Результат</h3>` +
    `<div class="outs">${out('Найдено', `${found(ex.list)}/${ex.list.length}`)}${out('Средний счёт', mean(ex.list))}</div>` +
    `<div class="outs">${out('Время, мин', sum(ex.list, spent))}${out(
      'Проверок',
      sum(ex.list, (q) => q.run.did.length),
    )}${out(
      'Ошибок',
      sum(ex.list, (q) => slips(q) + !!q.run.missed),
    )}</div>` +
    `<table class="stat"><thead><tr><th scope="col">По темам</th><th scope="col">Найдено</th><th scope="col">Счёт</th></tr></thead><tbody>${topics}</tbody></table></div>` +
    `<div class="card checks"><h3>Вопросы</h3>${questions}</div>` +
    '<div class="links"><button class="btn primary" type="button" data-new>Новый тест</button></div>'
  );
}

function draw() {
  const q = ex.list[ex.i],
    box = $('exWork');
  try {
    localStorage.setItem(EKEY, JSON.stringify(ex));
  } catch (e) {}
  $('exSet').hidden = !!ex.list.length;
  for (const b of $('exSet').querySelectorAll('.seg button'))
    b.setAttribute('aria-pressed', String(b.dataset.n ? +b.dataset.n === ex.n : (b.dataset.hints === '1') === ex.hints));
  if (!ex.list.length) return (box.innerHTML = '');
  if (!q) return (box.innerHTML = statistics());
  box.innerHTML =
    `<div class="card" data-ask tabindex="-1"><div class="code-head"><h3>${text(CASES[q.id].name)}</h3><span class="pill">${ex.i + 1}/${ex.list.length}</span></div></div>` +
    sheet(
      q,
      `<div class="links"><button class="btn primary" type="button" data-next>${ex.i + 1 < ex.list.length ? 'Следующий вопрос' : 'Результат теста'}</button></div>`,
      !ex.hints,
    ) +
    '<div class="links"><button class="btn" type="button" data-stop>Завершить тест</button></div>';
  arm(box, reply);
  window.pidApp.twice(box.querySelector('[data-stop]'), 'Точно? Нажмите ещё раз', () => step(ex.list.length));
}
function step(i) {
  ex.i = i;
  draw();
  if (ex.list.length) focusOn(ex.list[i] ? '[data-ask]' : '[data-stat]', $('exWork'));
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function reply(id) {
  const { run } = ex.list[ex.i],
    right = id === run.f;
  if (!right && ex.hints) {
    run.wrong.push(id);
    run.log.push('!' + id);
    draw();
    return focusOn(`[data-not="${id}"]`, $('exWork'));
  }
  run.over = true;
  if (!right) run.missed = id;
  if (!ex.hints) return step(ex.i + 1);
  draw();
  focusOn('[data-end]', $('exWork')).scrollIntoView({ block: 'center' });
}

$('exam').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { n, hints, at, check } = b.dataset;
  if (n || hints) {
    if (n) ex.n = +n;
    else ex.hints = hints === '1';
    draw();
  } else if (at || check) press(b.dataset, ex.list[ex.i].run, draw, $('exWork'));
  else if ('start' in b.dataset) {
    ex.list = drawn(ex.n);
    step(0);
  } else if ('next' in b.dataset) step(ex.i + 1);
  else if ('new' in b.dataset) {
    ex.list = [];
    step(0);
  }
});

try {
  const d = JSON.parse(localStorage.getItem(EKEY)),
    list = d.list.map(restored);
  if ([5, 10, 20, 30].includes(d.n)) ex.n = d.n;
  ex.hints = d.hints === true;
  if (list.every(Boolean) && d.i >= 0 && d.i <= list.length) Object.assign(ex, { list, i: d.i });
} catch (e) {}
draw();
