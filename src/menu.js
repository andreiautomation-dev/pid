/* The menu: theme, language, screen, update, reset. The choices stay on the device */
{
  const $ = (id) => document.getElementById(id),
    root = document.documentElement,
    menu = $('menu');
  const read = (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  };

  $('menuBtn').addEventListener('click', () => menu.showModal());
  $('menuX').addEventListener('click', () => menu.close());
  $('srcBtn').addEventListener('click', () => menu.close());
  menu.addEventListener('click', (e) => {
    if (e.target === menu) menu.close(); /* the backdrop */
  });

  /* ---------- theme: dark unless chosen otherwise ---------- */
  const system = matchMedia('(prefers-color-scheme: light)'),
    themes = menu.querySelectorAll('[data-theme-set]');
  let theme = read('pid-ui-theme');
  if (!['light', 'auto'].includes(theme)) theme = 'dark';
  function paint() {
    const light = theme === 'light' || (theme === 'auto' && system.matches);
    if (light) root.setAttribute('data-ui', 'light');
    else root.removeAttribute('data-ui');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#ffffff' : '#0e151a');
    for (const b of themes) b.setAttribute('aria-pressed', String(b.dataset.themeSet === theme));
  }
  for (const b of themes)
    b.addEventListener('click', () => {
      theme = b.dataset.themeSet;
      write('pid-ui-theme', theme);
      paint();
    });
  system.addEventListener('change', paint);
  paint();

  /* ---------- language: each has its own page, the inputs are saved and common ---------- */
  for (const b of menu.querySelectorAll('[data-lang-set]')) {
    const lang = b.dataset.langSet;
    b.setAttribute('aria-pressed', String(lang === root.lang));
    b.addEventListener('click', () => {
      if (lang === root.lang) return;
      write('pid-lang', lang);
      window.pidLang(lang);
    });
  }

  /* ---------- the screen stays on while the live model runs ---------- */
  let awake = read('pid-awake') === '1',
    lock = null,
    asking = false;
  async function guard() {
    const want = () => awake && !document.hidden && window.pidBox.running();
    if (want() && !lock && !asking) {
      asking = true;
      lock = await navigator.wakeLock.request('screen').catch(() => null); /* refused, for example, when the battery is low */
      asking = false;
      lock?.addEventListener('release', () => {
        lock = null;
      });
    }
    if (!want()) lock?.release();
  }
  if (navigator.wakeLock && !window.claude) {
    /* the frame of an artifact does not get the screen */
    const sync = () => $('awake').setAttribute('aria-checked', String(awake));
    $('awakeRow').hidden = false;
    sync();
    $('awake').addEventListener('click', () => {
      awake = !awake;
      write('pid-awake', awake ? '1' : '0');
      sync();
      guard();
    });
    document.addEventListener('visibilitychange', guard);
    document.addEventListener('pid-run', guard); /* the sandbox starts, stops or goes to sleep */
  }

  /* ---------- update: only the site has it ---------- */
  const TEXT = {
    latest: 'у вас последняя версия',
    offline: 'нет связи с сайтом, приложение работает и без неё',
    ready: 'новая версия загружена',
    failed: 'загрузка не удалась, работает прежняя',
  };
  if (window.pidUpdate) {
    const b = $('update');
    let ready = false;
    b.hidden = false;
    b.addEventListener('click', async () => {
      if (ready) {
        location.reload();
        return;
      }
      b.disabled = true;
      $('updateMsg').textContent = 'проверяю…';
      const r = await window.pidUpdate();
      ready = r === 'ready';
      b.disabled = false;
      b.textContent = ready ? 'Обновить' : 'Проверить';
      $('updateMsg').textContent = TEXT[r];
    });
  }

  /* ---------- reset: the second press within four seconds does it ---------- */
  const disarm = window.pidApp.twice($('reset'), 'Точно сбросить? Нажмите ещё раз', () => {
    try {
      /* by name: other apps of this address keep their data in the same place. Saved protocols stay, each is deleted by itself */
      for (const k of [
        'pid-tuner',
        'pid-sandbox-v1',
        'pid-sandbox-own',
        'pid-signals',
        'pid-types',
        'pid-wiring',
        'pid-tools',
        'pid-siemens',
        'pid-proto',
        'pid-codes',
        'pid-nets',
        'pid-dict',
        'pid-cmd',
        'pid-kip',
        'pid-cores',
        'pid-prox',
        'pid-ex',
        'pid-ip',
        'pid-diag',
        'pid-train',
        'pid-exam',
        'pid-meas',
      ])
        localStorage.removeItem(k);
    } catch (e) {}
    location.reload();
  });
  menu.addEventListener('close', disarm);
}
