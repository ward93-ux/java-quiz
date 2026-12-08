(() => {
  const phone = document.querySelector('.phone');
  if (!phone) return;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const params = new URLSearchParams(location.search);
  const cloudStates = ['synced', 'saving', 'offline', 'error', 'initial'];
  const themeStates = ['auto', 'light', 'dark'];
  const cloudLabels = {
    synced: 'облако: синхронизировано',
    saving: 'облако: сохранение',
    offline: 'облако: офлайн',
    error: 'облако: ошибка',
    initial: 'облако: инициализация',
  };
  const themeLabels = { auto: 'тема: авто', light: 'тема: светлая', dark: 'тема: тёмная' };
  const state = {
    screen: params.get('screen') || 'home',
    theme: params.get('theme') || 'dark',
    cloud: params.get('cloud') || 'synced',
    mode: params.get('mode') || 'fullscreen',
    splash: params.get('splash') || 'start',
    slow: params.get('slow') === '1',
    support: params.get('support') === '0' ? false : true,
  };

  // size
  const size = params.get('size');
  if (size === '320') phone.classList.add('phone--320');
  if (size === '390') phone.classList.add('phone--390');

  function setTheme(theme) {
    state.theme = theme;
    if (theme === 'auto') {
      const dark = matchMedia('(prefers-color-scheme: dark)').matches;
      phone.dataset.theme = dark ? 'dark' : 'light';
    } else {
      phone.dataset.theme = theme;
    }
    phone.style.colorScheme = phone.dataset.theme;
    $$('[data-app="theme"]').forEach((b) => { b.setAttribute('aria-label', themeLabels[theme]); b.dataset.pref = theme; });
    $$('[data-demo="theme"]').forEach((b) => b.classList.toggle('is-on', b.dataset.value === theme));
    const label = $('[data-theme-label]');
    if (label) label.textContent = themeLabels[theme];
  }

  function setCloud(cloud) {
    state.cloud = cloud;
    phone.dataset.cloud = cloud;
    $$('[data-app="cloud"]').forEach((b) => b.setAttribute('aria-label', cloudLabels[cloud]));
    $$('[data-demo="cloud"]').forEach((b) => b.classList.toggle('is-on', b.dataset.value === cloud));
    const label = $('[data-cloud-label]');
    if (label) label.textContent = cloudLabels[cloud];
  }

  function setScreen(screen) {
    state.screen = screen;
    const s = $('.screen');
    s.dataset.screen = screen;
    phone.dataset.screen = screen;
    $$('[data-action="screen"]').forEach((b) => b.classList.toggle('is-on', b.dataset.screen === screen));
    $$('.appnav__item').forEach((b) => b.classList.toggle('is-active', b.dataset.nav === (screen === 'home' ? 'home' : screen === 'task' ? 'practice' : screen === 'progress' ? 'progress' : 'lecture')));
    s.scrollTop = 0;
    if (screen === 'task') {
      const title = $('.compact__title');
      if (title) title.textContent = 'Car: год выпуска';
    }
    if (screen === 'quiz') {
      const title = $('.compact__title');
      if (title) title.textContent = 'Вопрос 3 из 10';
    }
    if (screen !== 'task' && screen !== 'quiz') closeSheet();
  }

  function setMode(mode) {
    state.mode = mode;
    phone.dataset.mode = mode;
    const src = $('.tgbar');
    if (src) src.setAttribute('aria-hidden', mode === 'expanded' ? 'true' : 'false');
    $$('[data-action="exit"], [data-demo="mode"]').forEach((b) => {
      if (b.dataset.demo === 'mode') b.classList.toggle('is-on', mode === 'expanded');
    });
  }

  function syncExitVisibility() {
    $$('[data-app="exit"], .h-exit-bottom, .home-rail [data-app="exit"], .hero-dock [data-app="exit"]').forEach((b) => {
      b.hidden = !state.support;
    });
  }

  function exitFullscreen() {
    if (!state.support) return;
    setMode('expanded');
    toast('Expanded: Mini App не закрыт. Нажми «Развернуть» в шапке.');
  }
  function enterFullscreen() {
    setMode('fullscreen');
    toast('Fullscreen: шапка Telegram плавающая, наш контент с 105 px.');
  }

  let toastTimer;
  function toast(text) {
    const el = $('.toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2600);
  }

  function showSplash({ slow = false } = {}) {
    const sp = $('.splash');
    if (!sp) return;
    state.screen = 'home';
    setScreen('home');
    state.splash = slow ? 'slow' : 'start';
    state.slow = slow;
    sp.classList.remove('is-gone');
    sp.dataset.state = state.splash;
    const hint = $('.splash__hint');
    if (hint) hint.textContent = slow ? 'Медленный старт: ждём интерфейс' : 'Запуск';
    if (!slow) {
      setTimeout(() => dismissSplash(), 450);
    }
  }

  function dismissSplash() {
    const sp = $('.splash');
    if (!sp) return;
    sp.dataset.state = 'gone';
    sp.classList.add('is-gone');
    state.splash = 'gone';
    setTimeout(() => { sp.style.display = 'none'; }, 250);
  }

  function openSheet() {
    const sheet = $('.sheet');
    if (!sheet) return;
    sheet.classList.add('is-open');
    const close = $('.sheet__close');
    if (close) close.focus();
  }
  function closeSheet() {
    const sheet = $('.sheet');
    if (!sheet) return;
    sheet.classList.remove('is-open');
  }

  // app controls
  $$('[data-app="theme"]').forEach((b) => {
    b.addEventListener('click', () => {
      const next = themeStates[(themeStates.indexOf(state.theme) + 1) % themeStates.length];
      setTheme(next);
      toast(themeLabels[next]);
    });
  });
  $$('[data-app="cloud"]').forEach((b) => {
    b.addEventListener('click', () => {
      const next = cloudStates[(cloudStates.indexOf(state.cloud) + 1) % cloudStates.length];
      setCloud(next);
      toast(cloudLabels[next]);
    });
  });
  $$('[data-app="exit"]').forEach((b) => b.addEventListener('click', exitFullscreen));
  $$('[data-app="expand"]').forEach((b) => b.addEventListener('click', enterFullscreen));
  $$('[data-app="check"]').forEach((b) => b.addEventListener('click', () => {
    const editor = document.querySelector('.editor');
    toast('Проверка: задача ещё не решена — это макет состояния.');
  }));

  $$('[data-action="screen"]').forEach((b) => {
    b.addEventListener('click', () => setScreen(b.dataset.screen));
  });
  $$('[data-action="back"]').forEach((b) => {
    b.addEventListener('click', () => {
      if (state.screen === 'task' || state.screen === 'quiz') setScreen('lecture');
      else setScreen('home');
    });
  });
  $$('[data-action="condition"]').forEach((b) => b.addEventListener('click', openSheet));
  $$('[data-action="close-sheet"]').forEach((b) => b.addEventListener('click', closeSheet));
  $$('[data-action="quiz-option"]').forEach((b) => {
    b.addEventListener('click', () => {
      $$('.option').forEach((o) => o.classList.remove('is-correct', 'is-wrong'));
      if (b.dataset.correct === '1') { b.classList.add('is-correct'); toast('Верно: 1 / 1'); }
      else { b.classList.add('is-wrong'); const correct = $('.option[data-correct="1"]'); if (correct) correct.classList.add('is-correct'); toast('Неверно. Правильный вариант подсвечен.'); }
    });
  });

  // demo controls
  $$('[data-demo="screen"]').forEach((b) => b.addEventListener('click', () => setScreen(b.dataset.value)));
  $$('[data-demo="theme"]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.value)));
  $$('[data-demo="cloud"]').forEach((b) => b.addEventListener('click', () => setCloud(b.dataset.value)));
  $$('[data-demo="buttons"]').forEach((b) => b.addEventListener('click', () => {
    phone.dataset.buttons = b.dataset.value;
    $$('[data-demo="buttons"]').forEach((x) => x.classList.toggle('is-on', x === b));
    toast('Кнопки: ' + b.dataset.value.toUpperCase());
  }));
  $$('[data-demo="mode"]').forEach((b) => b.addEventListener('click', () => {
    if (state.mode === 'fullscreen') exitFullscreen(); else enterFullscreen();
  }));
  $$('[data-demo="splash"]').forEach((b) => b.addEventListener('click', () => showSplash({ slow: b.dataset.value === 'slow' })));
  $$('[data-demo="support"]').forEach((b) => b.addEventListener('click', () => {
    state.support = !state.support;
    b.classList.toggle('is-on', !state.support);
    b.textContent = state.support ? 'API: поддерживается' : 'API: нет (exit скрыт)';
    syncExitVisibility();
    toast(state.support ? 'exitFullscreen доступен' : 'API fullscreen нет — «Свернуть» скрыт');
  }));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });
  // initial
  setTheme(state.theme);
  setCloud(state.cloud);
  setScreen(state.screen);
  setMode(state.mode);
  syncExitVisibility();
  const sp = $('.splash');
  if (sp) {
    if (state.splash === 'gone') { sp.style.display = 'none'; }
    else if (state.splash === 'slow') { showSplash({ slow: true }); }
    else if (state.splash === 'start') { sp.dataset.state = 'start'; setTimeout(() => dismissSplash(), 450); }
    else { sp.dataset.state = state.splash; }
  }
  window.__proto = { state, setTheme, setCloud, setScreen, setMode, showSplash, dismissSplash };
})();
