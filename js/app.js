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
    render();
  };

  const exitToHome = () => {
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
})();
