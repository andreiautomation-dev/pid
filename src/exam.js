/* Test: general questions and random situations of the training, half and half, and the statistics after the last one.
   Stands after train.js and quiz_data.js in the same block.
   There are no hints: one answer, right or wrong, leads to the next question */
const EKEY = 'pid-exam',
  PASS = 80; /* % */
/* list: the situations { id, run } and the questions { topic, k, order, pick, over }: order = the places of the answers, pick = the chosen one.
   i: the one that is asked, list.length when the test is over */
let ex = { n: 10, list: [], i: 0 };
const mixed = (l) =>
  l
    .map((x) => [Math.random(), x])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);

const NAMES = { elec: 'Электрика', mot: 'Двигатели', safe: 'Безопасность' };
for (const t in TOPICS) NAMES[t] = TOPICS[t].name;
const topicOf = (q) => q.topic || CASES[q.id].topic;

/* One of every row in turn, so a test covers as many topics as it can */
function some(rows, n) {
  const l = mixed(rows).map(mixed),
    turns = Math.max(...l.map((r) => r.length));
  return Array.from({ length: turns }, (_, k) => l.map((r) => r[k]).filter(Boolean))
    .flat()
    .slice(0, n);
}
function drawn(n) {
  const half = Math.ceil(n / 2),
    asked = Object.keys(QUIZ).map((topic) => QUIZ[topic].map((_, k) => ({ topic, k, order: mixed([0, 1, 2, 3]) }))),
    cases = Object.keys(TOPICS).map((t) =>
      Object.keys(CASES)
        .filter((id) => CASES[id].topic === t)
        .map((id) => ({ id, run: fresh(mixed(Object.keys(CASES[id].faults))[0]) })),
    );
  return mixed([...some(asked, half), ...some(cases, n - half)]);
}

/* A general question. The right answer is the first one of the data */
const reading = (q, k) => text(QUIZ[q.topic][q.k][1][k].replace(/^(\d+),(\d+)$/, `$1${window.pidApp.dec}$2`));
const name = (q) => (q.topic ? QUIZ[q.topic][q.k][0] : CASES[q.id].name),
  right = (q) => (q.topic ? !!q.over && q.pick === 0 : q.run.over && !q.run.missed && proved(q)),
  mark = (q) => (q.topic ? 100 * right(q) : earned(q));
function question(q) {
  const [ask] = QUIZ[q.topic][q.k];
  return (
    `<div class="card"><h3 id="exAsk">${text(ask)}</h3><div class="choices" role="group" aria-labelledby="exAsk">` +
    q.order
      .map((k) => `<button class="choice" type="button" data-pick="${k}" aria-pressed="${k === q.pick}">${reading(q, k)}</button>`)
      .join('') +
    `</div><button class="btn primary" type="button" data-answer>Ответить</button></div>`
  );
}
function explained(q) {
  const [, , why] = QUIZ[q.topic][q.k],
    [kind, word] = right(q) ? ['good', 'Верно'] : q.over ? ['bad', 'Неверно'] : ['warn', 'Нет ответа'];
  return (
    `<div class="code-head"><h3>Ваш ответ</h3><span class="pill ${kind}">${word}</span></div>` +
    (q.over ? `<p>${reading(q, q.pick)}</p>` : '') +
    (right(q) ? '' : `<h4>Правильный ответ</h4><p>${reading(q, 0)}</p>`) +
    `<p>${text(why)}</p>`
  );
}

function statistics() {
  const found = (l) => l.filter(right).length,
    cases = ex.list.filter((q) => q.id),
    sum = (l, get) => l.reduce((n, q) => n + get(q), 0),
    mean = (l) => Math.round(sum(l, mark) / l.length),
    out = (name, value) => `<div><b>${name}</b><output>${value}</output></div>`;
  const share = (100 * found(ex.list)) / ex.list.length,
    passed = share >= PASS;
  const topics = Object.entries(NAMES)
    .map(([t, name]) => [name, ex.list.filter((q) => topicOf(q) === t)])
    .filter(([, l]) => l.length)
    .map(([name, l]) => `<tr><th scope="row">${text(name)}</th><td>${found(l)}/${l.length}</td><td>${mean(l)}</td></tr>`)
    .join('');
  const questions = ex.list
    .map(
      (q, i) =>
        `<details class="acc"><summary><span>${i + 1}. ${text(name(q))}</span><small>${mark(q)}</small></summary><div class="acc-body">${q.topic ? explained(q) : review(q)}</div></details>`,
    )
    .join('');
  return (
    `<div class="card key" data-stat tabindex="-1"><h3>Результат</h3>` +
    `<p class="grade ${passed ? 'good' : 'bad'}"><b>${passed ? 'Тест сдан' : 'Тест не сдан'}</b><span>Нужно ${PASS} %, верно ${Math.floor(share)} %</span></p>` +
    `<div class="outs">${out('Верно', `${found(ex.list)}/${ex.list.length}`)}${out('Средний счёт', mean(ex.list))}</div>` +
    `<div class="outs">${out('Время, мин', sum(cases, spent))}${out(
      'Проверок',
      sum(cases, (q) => q.run.did.length),
    )}${out(
      'Ошибок',
      sum(ex.list, (q) => (q.topic ? !!q.over && !right(q) : slips(q) + !!q.run.missed)),
    )}</div>` +
    `<table class="stat"><thead><tr><th scope="col">По темам</th><th scope="col">Верно</th><th scope="col">Счёт</th></tr></thead><tbody>${topics}</tbody></table></div>` +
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
  for (const b of $('exSet').querySelectorAll('.seg button')) b.setAttribute('aria-pressed', String(+b.dataset.n === ex.n));
  if (!ex.list.length) return (box.innerHTML = '');
  if (!q) return (box.innerHTML = statistics());
  box.innerHTML =
    `<div class="card" data-ask tabindex="-1"><div class="code-head"><h3>${text(q.topic ? NAMES[q.topic] : CASES[q.id].name)}</h3><span class="pill">${ex.i + 1}/${ex.list.length}</span></div></div>` +
    (q.topic ? question(q) : sheet(q)) +
    '<div class="links"><button class="btn" type="button" data-stop>Завершить тест</button></div>';
  if (q.id) arm(box, reply);
  else box.querySelector('[data-answer]').disabled = q.pick === undefined;
  window.pidApp.twice(box.querySelector('[data-stop]'), 'Точно? Нажмите ещё раз', () => step(ex.list.length));
}
function step(i) {
  ex.i = i;
  draw();
  if (ex.list.length) focusOn(ex.list[i] ? '[data-ask]' : '[data-stat]', $('exWork'));
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function reply(id) {
  const { run } = ex.list[ex.i];
  run.over = true;
  if (id !== run.f) run.missed = id;
  step(ex.i + 1);
}

$('exam').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { n, at, check, pick } = b.dataset,
    q = ex.list[ex.i];
  if (n) {
    ex.n = +n;
    draw();
  } else if (at || check) press(b.dataset, q.run, draw, $('exWork'));
  else if (pick) {
    q.pick = +pick;
    draw();
    focusOn(`[data-pick="${pick}"]`, $('exWork'));
  } else if ('answer' in b.dataset) {
    q.over = true;
    step(ex.i + 1);
  } else if ('start' in b.dataset) {
    ex.list = drawn(ex.n);
    step(0);
  } else if ('new' in b.dataset) {
    ex.list = [];
    step(0);
  }
});

try {
  const d = JSON.parse(localStorage.getItem(EKEY)),
    list = d.list.map((q) => {
      if (!q.topic) return restored(q);
      const { topic, k, order, pick, over } = q,
        fits = QUIZ[topic]?.[k] && [...order].sort().join() === '0,1,2,3' && (pick === undefined || order.includes(pick));
      return fits && { topic, k, order, pick, over: !!over && pick >= 0 };
    });
  if ([5, 10, 25, 50].includes(d.n)) ex.n = d.n;
  /* 1.55 stopped at the review of a question when the hints were on */
  if (list.every(Boolean) && d.i >= 0 && d.i <= list.length) Object.assign(ex, { list, i: d.i + !!list[d.i]?.run?.over });
} catch (e) {}
draw();
