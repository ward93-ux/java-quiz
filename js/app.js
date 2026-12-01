(() => {
  "use strict";

  const STORAGE_KEY = "java-quiz.v1";
  const LETTERS = ["A", "B", "C", "D", "E"];
  const app = document.getElementById("app");
  const totalPill = document.getElementById("total-pill");
  const resetBtn = document.getElementById("reset-btn");

  const state = {
    screen: "home",
    topicId: null,
    title: "",
    queue: [],
    index: 0,
    answers: [],
    selected: null,
    checked: false,
  };

  /* ---------- Утилиты ---------- */

  const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (char) => {
      const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return map[char];
    });

  const shuffle = (items) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const plural = (n, one, few, many) => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  };

  /* ---------- Прогресс ---------- */

  const emptyProgress = () => ({ topics: {}, attempts: 0, correct: 0 });

  const loadProgress = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyProgress();
      const parsed = JSON.parse(raw);
      return {
        topics: parsed.topics && typeof parsed.topics === "object" ? parsed.topics : {},
        attempts: Number(parsed.attempts) || 0,
        correct: Number(parsed.correct) || 0,
      };
    } catch (error) {
      return emptyProgress();
    }
  };

  const saveProgress = (progress) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (error) {
      /* приватный режим — просто не сохраняем */
    }
  };

  const recordAttempt = (topicId, percent) => {
    const progress = loadProgress();
    const current = progress.topics[topicId];
    progress.topics[topicId] = {
      best: current ? Math.max(current.best, percent) : percent,
      attempts: (current ? current.attempts : 0) + 1,
    };
    saveProgress(progress);
  };


  /* ---------- Модальные окна и тосты ---------- */

  const modalRoot = document.getElementById("modal-root");
  const toastRoot = document.getElementById("toast-root");

  const closeModal = () => {
    modalRoot.innerHTML = "";
    document.body.classList.remove("is-locked");
  };

  const showModal = ({ title, body, actions = [], input }) => {
    modalRoot.innerHTML = `
      <div class="modal">
        <div class="modal__backdrop" data-modal-close></div>
        <div class="modal__card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <h2 class="modal__title" id="modal-title">${escapeHtml(title)}</h2>
          <div class="modal__text">${body}</div>
          ${input ? `<input class="modal__input" readonly value="${escapeHtml(input)}" onclick="this.select()" />` : ""}
          <div class="modal__actions"></div>
        </div>
      </div>`;
    document.body.classList.add("is-locked");

    const box = modalRoot.querySelector(".modal__actions");
    actions.forEach(({ label, variant, onClick }) => {
      const button = document.createElement("button");
      button.className = `btn${variant === "primary" ? " btn--primary" : ""}`;
      button.textContent = label;
      button.addEventListener("click", () => {
        closeModal();
        if (onClick) onClick();
      });
      box.appendChild(button);
    });

    modalRoot.querySelector("[data-modal-close]").addEventListener("click", closeModal);
  };

  let toastTimer = null;
  const toast = (message) => {
    toastRoot.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toastRoot.innerHTML = ""; }, 2800);
  };

  /* ---------- Перенос прогресса ссылкой ---------- */

  const encodeProgress = (progress) => {
    const payload = JSON.stringify({
      v: 1,
      topics: progress.topics,
      attempts: progress.attempts,
      correct: progress.correct,
    });
    const bytes = new TextEncoder().encode(payload);
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };

  const decodeProgress = (code) => {
    try {
      const normalized = code.replace(/-/g, "+").replace(/_/g, "/");
      const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!data || typeof data !== "object" || data.v !== 1) return null;

      const topics = {};
      for (const [id, record] of Object.entries(data.topics || {})) {
        if (!TOPICS.some((topic) => topic.id === id)) continue;
        const best = Number(record && record.best);
        if (!Number.isFinite(best)) continue;
        topics[id] = {
          best: Math.max(0, Math.min(100, Math.round(best))),
          attempts: Math.max(0, Math.round(Number(record && record.attempts) || 0)),
        };
      }

      return {
        topics,
        attempts: Math.max(0, Math.round(Number(data.attempts) || 0)),
        correct: Math.max(0, Math.round(Number(data.correct) || 0)),
      };
    } catch (error) {
      return null;
    }
  };

  /* Объединяем снимки: лучший результат и максимум попыток,
     чтобы повторный импорт одной и той же ссылки не раздувал статистику. */
  const mergeProgress = (local, incoming) => {
    const topics = { ...local.topics };
    for (const [id, record] of Object.entries(incoming.topics)) {
      const current = topics[id];
      topics[id] = current
        ? {
            best: Math.max(current.best, record.best),
            attempts: Math.max(current.attempts, record.attempts),
          }
        : { ...record };
    }
    return {
      topics,
      attempts: Math.max(local.attempts, incoming.attempts),
      correct: Math.max(local.correct, incoming.correct),
    };
  };

  const copyText = async (text) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      /* пробуем запасной способ */
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch (error) {
      return false;
    }
  };

  const clearHash = () => {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  };

  const describePayload = (payload) =>
    Object.entries(payload.topics)
      .map(([id, record]) => {
        const topic = TOPICS.find((item) => item.id === id);
        return `${escapeHtml(topic ? topic.title : id)} — ${record.best}%`;
      })
      .join("<br />");

  const shareLink = () => {
    const progress = loadProgress();
    const hasProgress = progress.attempts > 0 || Object.keys(progress.topics).length > 0;
    if (!hasProgress) {
      toast("Сначала пройди хотя бы одну тему");
      return;
    }

    const link = `${location.origin}${location.pathname}#p=${encodeProgress(progress)}`;
    copyText(link).then((ok) => {
      if (ok) {
        toast("Ссылка скопирована");
        return;
      }
      showModal({
        title: "Ссылка с прогрессом",
        body: `<p class="modal__p">Скопируй ссылку вручную и открой её на другом устройстве:</p>`,
        input: link,
        actions: [{ label: "Готово", variant: "primary" }],
      });
    });
  };

  const handleIncoming = (code) => {
    const incoming = decodeProgress(code);
    if (!incoming) {
      clearHash();
      toast("Ссылка повреждена — прогресс не изменён");
      return;
    }
    if (!Object.keys(incoming.topics).length && !incoming.attempts) {
      clearHash();
      toast("В ссылке нет сохранённого прогресса");
      return;
    }

    const local = loadProgress();
    const merged = mergeProgress(local, incoming);
    const hasLocal = local.attempts > 0 || Object.keys(local.topics).length > 0;

    showModal({
      title: "Загрузить прогресс из ссылки?",
      body: `
        <p class="modal__p">В ссылке:</p>
        <p class="modal__list">${describePayload(incoming)}</p>
        <p class="modal__p">${
          hasLocal
            ? "Твой прогресс на этом устройстве сохранится — результаты объединятся, лучший останется."
            : "Это добавит результаты на это устройство."
        }</p>`,
      actions: [
        {
          label: "Оставить текущий",
          onClick: () => {
            clearHash();
          },
        },
        {
          label: "Загрузить",
          variant: "primary",
          onClick: () => {
            saveProgress(merged);
            clearHash();
            state.screen = "home";
            render();
            toast("Прогресс загружен");
          },
        },
      ],
    });
  };

  /* ---------- Сборка очереди ---------- */

  const buildQueue = (topicId) => {
    const source =
      topicId === "all"
        ? ALL_QUESTIONS
        : TOPICS.find((topic) => topic.id === topicId).questions.map((question) => ({
            ...question,
            topicTitle: TOPICS.find((topic) => topic.id === topicId).title,
          }));

    return shuffle(source).map((question) => ({
      q: question.q,
      explain: question.explain,
      topicTitle: question.topicTitle || "",
      options: shuffle(
        question.options.map((text, i) => ({ text, ok: i === question.correct }))
      ),
    }));
  };

  /* ---------- Главный экран ---------- */

  const topicStats = (progress, topicId) => {
    const record = progress.topics[topicId];
    if (!record) return { best: null, attempts: 0 };
    return { best: record.best, attempts: record.attempts };
  };

  const badgeHtml = (best, count) => {
    if (best === null) return `<span class="badge">${count} ${plural(count, "вопрос", "вопроса", "вопросов")}</span>`;
    if (best === 100) return `<span class="badge badge--ok">100% ✓</span>`;
    return `<span class="badge badge--half">лучший ${best}%</span>`;
  };

  const renderHome = () => {
    const progress = loadProgress();
    const totalQuestions = ALL_QUESTIONS.length;
    const doneTopics = TOPICS.filter((topic) => progress.topics[topic.id]).length;
    const accuracy = progress.attempts
      ? Math.round((progress.correct / progress.attempts) * 100)
      : 0;

    totalPill.textContent = `${totalQuestions} ${plural(totalQuestions, "вопрос", "вопроса", "вопросов")}`;

    const allBest = topicStats(progress, "all").best;

    const cards = TOPICS.map((topic) => {
      const { best } = topicStats(progress, topic.id);
      const percent = best === null ? 0 : best;
      return `
        <button class="topic-card" data-action="start" data-topic="${topic.id}">
          <span class="topic-card__head">
            <span class="topic-card__icon">${topic.icon}</span>
            <span class="topic-card__title">${escapeHtml(topic.title)}</span>
          </span>
          <span class="topic-card__desc">${escapeHtml(topic.description)}</span>
          <span class="topic-card__foot">
            ${badgeHtml(best, topic.questions.length)}
            <span>${percent > 0 ? "повторить" : "начать"} →</span>
          </span>
          <span class="topic-card__bar"><span style="--w:${percent}%"></span></span>
        </button>`;
    }).join("");

    const allCard = `
      <button class="topic-card topic-card--all" data-action="start" data-topic="all">
        <span class="topic-card__head">
          <span class="topic-card__icon">🎲</span>
          <span class="topic-card__title">Все темы подряд</span>
        </span>
        <span class="topic-card__desc">Случайные вопросы из всех тем — проверка перед зачётом.</span>
        <span class="topic-card__foot">
          ${badgeHtml(allBest, totalQuestions)}
          <span>${allBest ? "повторить" : "начать"} →</span>
        </span>
        <span class="topic-card__bar"><span style="--w:${allBest || 0}%"></span></span>
      </button>`;

    app.innerHTML = `
      <section class="hero">
        <span class="hero__eyebrow">Урок 1 · Введение в Java</span>
        <h1 class="hero__title">Тренажёр по <em>Java</em></h1>
        <p class="hero__subtitle">
          Шесть тем из лекции и глоссария. Отвечай, читай пояснение к каждому вопросу
          и возвращайся к тому, что забылось.
        </p>
        <div class="stats">
          <div class="stat">
            <div class="stat__value">${totalQuestions}</div>
            <div class="stat__label">${plural(totalQuestions, "вопрос", "вопроса", "вопросов")} в базе</div>
          </div>
          <div class="stat">
            <div class="stat__value">${doneTopics} / ${TOPICS.length}</div>
            <div class="stat__label">тем пройдено</div>
          </div>
          <div class="stat">
            <div class="stat__value">${progress.attempts ? `${accuracy}%` : "—"}</div>
            <div class="stat__label">точность ответов</div>
          </div>
        </div>
        <div class="share-row">
          ${
            progress.attempts > 0 || Object.keys(progress.topics).length > 0
              ? `<button class="btn btn--share" data-action="share">🔗 Поделиться прогрессом</button>
                 <span class="share-hint">Ссылка откроет этот прогресс на другом устройстве</span>`
              : `<span class="share-hint">Пройди первую тему — и прогрессом можно будет поделиться ссылкой</span>`
          }
        </div>
      </section>

      <h2 class="section-title"><span>Выбери тему</span><span>${doneTopics ? "прогресс сохраняется" : ""}</span></h2>
      <div class="topics">${cards}${allCard}</div>
    `;
  };

  /* ---------- Экран вопроса ---------- */

  const optionClass = (option, index) => {
    const classes = ["option"];
    if (!state.checked) {
      if (state.selected === index) classes.push("is-selected");
      return classes.join(" ");
    }
    if (option.ok) classes.push("is-correct");
    else if (state.selected === index) classes.push("is-wrong");
    else classes.push("is-dimmed");
    return classes.join(" ");
  };

  const renderQuiz = () => {
    const question = state.queue[state.index];
    const total = state.queue.length;
    const percent = Math.round((state.index / total) * 100);
    const last = state.index === total - 1;

    const options = question.options
      .map(
        (option, index) => `
        <button class="${optionClass(option, index)}"
                data-action="select"
                data-index="${index}"
                ${state.checked ? "disabled" : ""}>
          <span class="option__key"><span>${LETTERS[index]}</span></span>
          <span class="option__text">${escapeHtml(option.text)}</span>
        </button>`
      )
      .join("");

    let feedback = "";
    if (state.checked) {
      const isOk = state.answers[state.index].ok;
      const correctText = question.options.find((option) => option.ok).text;
      feedback = `
        <div class="feedback ${isOk ? "is-ok" : "is-bad"}">
          <div class="feedback__title">${isOk ? "Верно" : "Неверно"}</div>
          <p class="feedback__text">
            ${isOk ? "" : `<b>Правильный ответ: ${escapeHtml(correctText)}.</b><br />`}
            ${escapeHtml(question.explain)}
          </p>
        </div>`;
    }

    const actionButton = state.checked
      ? `<button class="btn btn--primary" data-action="next">${last ? "Показать результат" : "Дальше"} →</button>`
      : `<button class="btn btn--primary" data-action="check" ${state.selected === null ? "disabled" : ""}>Проверить</button>`;

    app.innerHTML = `
      <div class="quiz-head">
        <button class="back-btn" data-action="exit">← К темам</button>
        <span class="quiz-head__topic">${escapeHtml(state.title)}</span>
        <span class="quiz-head__count">${state.index + 1} / ${total}</span>
      </div>
      <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>

      <section class="question">
        <div class="question__tag">Вопрос ${state.index + 1}</div>
        <h2 class="question__text">${escapeHtml(question.q)}</h2>
        <div class="options">${options}</div>
        ${feedback}
      </section>

      <div class="actions">${actionButton}</div>
    `;
  };

  /* ---------- Экран результата ---------- */

  const scoreMessage = (percent) => {
    if (percent === 100) return ["Идеально 🎉", "Все вопросы закрыты. Можно переходить к следующему уроку."];
    if (percent >= 80) return ["Хорошо 👍", "База есть. Пробегись по ошибкам ниже — и будет отлично."];
    if (percent >= 50) return ["Половина пути", "Основное уловил, но часть тем стоит перечитать в конспекте."];
    return ["Стоит повторить", "Ничего страшного: прочитай пояснения к ошибкам и пройди ещё раз."];
  };

  const renderResult = () => {
    const total = state.queue.length;
    const correct = state.answers.filter((answer) => answer.ok).length;
    const percent = Math.round((correct / total) * 100);
    const [title, subtitle] = scoreMessage(percent);
    const color = percent >= 80 ? "var(--ok)" : percent >= 50 ? "var(--accent)" : "var(--bad)";

    const mistakes = state.queue
      .map((question, index) => ({ question, answer: state.answers[index] }))
      .filter((item) => !item.answer.ok);

    const mistakesHtml = mistakes.length
      ? `<h2 class="section-title"><span>Разбор ошибок</span><span>${mistakes.length}</span></h2>
         <div class="mistakes">${mistakes
           .map(
             ({ question, answer }) => `
           <div class="mistake">
             <div class="mistake__q">${escapeHtml(question.q)}</div>
             <div class="mistake__row mistake__row--bad">Твой ответ: <b>${escapeHtml(question.options[answer.selected].text)}</b></div>
             <div class="mistake__row mistake__row--ok">Правильно: <b>${escapeHtml(question.options[answer.correct].text)}</b></div>
             <div class="mistake__row">${escapeHtml(question.explain)}</div>
           </div>`
           )
           .join("")}</div>`
      : "";

    app.innerHTML = `
      <section class="result">
        <div class="ring" style="--p:${percent}; --c:${color}">
          <div>
            <div class="ring__value">${percent}%</div>
            <div class="ring__caption">${correct} из ${total}</div>
          </div>
        </div>
        <h1 class="result__title">${title}</h1>
        <p class="result__text">${subtitle}</p>
        <div class="result__actions">
          ${mistakes.length ? `<button class="btn btn--primary" data-action="retry-mistakes">Повторить ошибки (${mistakes.length})</button>` : ""}
          <button class="btn" data-action="retry">Пройти заново</button>
          <button class="btn" data-action="share">🔗 Ссылка с прогрессом</button>
          <button class="btn" data-action="exit">К темам</button>
        </div>
      </section>
      ${mistakesHtml}
    `;
  };

  /* ---------- Переходы ---------- */

  const render = () => {
    if (state.screen === "home") renderHome();
    else if (state.screen === "quiz") renderQuiz();
    else renderResult();
  };

  const startQuiz = (topicId, questions, title) => {
    const topic = TOPICS.find((item) => item.id === topicId);
    state.screen = "quiz";
    state.topicId = topicId;
    state.title = title || (topic ? topic.title : "Все темы подряд");
    state.queue = questions || buildQueue(topicId);
    state.index = 0;
    state.answers = new Array(state.queue.length).fill(null);
    state.selected = null;
    state.checked = false;

    /* своя запись в истории: системная кнопка «назад» вернёт к темам */
    if (!history.state || history.state.screen !== "quiz") {
      history.pushState({ screen: "quiz" }, "");
    }

    render();
  };

  const exitToHome = () => {
    if (history.state && history.state.screen === "quiz") {
      history.back();
      return;
    }
    state.screen = "home";
    state.topicId = null;
    state.queue = [];
    render();
  };

  const selectOption = (index) => {
    if (state.checked) return;
    state.selected = index;
    renderQuiz();
  };

  const checkAnswer = () => {
    if (state.checked || state.selected === null) return;
    const question = state.queue[state.index];
    const correct = question.options.findIndex((option) => option.ok);
    const ok = state.selected === correct;

    state.answers[state.index] = { ok, selected: state.selected, correct };
    state.checked = true;

    const progress = loadProgress();
    progress.attempts += 1;
    if (ok) progress.correct += 1;
    saveProgress(progress);

    renderQuiz();
  };

  const nextQuestion = () => {
    if (state.index + 1 < state.queue.length) {
      state.index += 1;
      state.selected = null;
      state.checked = false;
      renderQuiz();
      return;
    }

    const correct = state.answers.filter((answer) => answer.ok).length;
    const percent = Math.round((correct / state.queue.length) * 100);
    recordAttempt(state.topicId, percent);
    state.screen = "result";
    render();
  };

  const retryMistakes = () => {
    const questions = state.queue.filter((question, index) => !state.answers[index].ok);
    const baseTitle = state.title.replace(" · работа над ошибками", "");
    startQuiz(state.topicId, shuffle(questions), `${baseTitle} · работа над ошибками`);
  };

  /* ---------- События ---------- */

  app.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    switch (target.dataset.action) {
      case "start":
        startQuiz(target.dataset.topic);
        break;
      case "select":
        selectOption(Number(target.dataset.index));
        break;
      case "check":
        checkAnswer();
        break;
      case "next":
        nextQuestion();
        break;
      case "retry":
        startQuiz(state.topicId);
        break;
      case "retry-mistakes":
        retryMistakes();
        break;
      case "share":
        shareLink();
        break;
      case "exit":
        exitToHome();
        break;
      case "home":
        exitToHome();
        break;
      default:
        break;
    }
  });

  document.addEventListener("keydown", (event) => {
    if (modalRoot.children.length) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
      }
      return;
    }

    if (state.screen !== "quiz") return;

    const number = Number(event.key);
    if (number >= 1 && number <= state.queue[state.index].options.length) {
      event.preventDefault();
      selectOption(number - 1);
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (state.checked) nextQuestion();
      else checkAnswer();
    }

    if (event.key === "Escape") {
      event.preventDefault();
      exitToHome();
    }
  });

  window.addEventListener("popstate", () => {
    closeModal();
    state.screen = "home";
    state.topicId = null;
    state.queue = [];
    state.answers = [];
    render();
  });

  resetBtn.addEventListener("click", () => {
    const confirmed = window.confirm("Сбросить весь прогресс и статистику? Это действие необратимо.");
    if (!confirmed) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* ignore */
    }
    state.screen = "home";
    render();
  });

  document.querySelector('[data-action="home"]').addEventListener("click", (event) => {
    event.preventDefault();
    exitToHome();
  });

  render();

  if (location.hash.startsWith("#p=")) {
    handleIncoming(location.hash.slice(3));
  }

  /* Ссылку можно вставить в адресную строку уже открытой страницы —
     это навигация внутри документа, поэтому ловим смену хэша. */
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#p=")) handleIncoming(location.hash.slice(3));
  });
})();
