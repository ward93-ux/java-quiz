(() => {
  "use strict";

  const STORAGE_KEY = "java-quiz.v1";
  const LETTERS = ["A", "B", "C", "D", "E"];
  const app = document.getElementById("app");
  const totalPill = document.getElementById("total-pill");
  const resetBtn = document.getElementById("reset-btn");

  const DRAFT_KEY = "java-quiz.draft.v1";
  const LECTURE_KEY = "java-quiz.lecture.v1";
  const SRS_KEY = "java-quiz.srs.v1";
  const SRS_INTERVALS = [1, 3, 7, 21, 60];
  const SRS_WRONG_DELAY = 10 * 60 * 1000;
  const REVIEW_LIMIT = 20;
  const EXAM_SIZE = 20;
  const EXAM_MINUTES = 20;

  const state = {
    screen: "home",
    mode: "practice",
    topicId: null,
    title: "",
    queue: [],
    index: 0,
    answers: [],
    selected: null,
    checked: false,
    examDeadline: null,
    examStartedAt: null,
    examElapsed: null,
    lecture: "all",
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

  const loadLectureFilter = () => {
    try {
      const raw = localStorage.getItem(LECTURE_KEY);
      if (!raw || raw === "all") return "all";
      const id = Number(raw);
      return LESSONS.some((lesson) => lesson.id === id) ? id : "all";
    } catch (error) {
      return "all";
    }
  };

  const saveLectureFilter = (value) => {
    try {
      localStorage.setItem(LECTURE_KEY, String(value));
    } catch (error) {
      /* ignore */
    }
  };

  const srsId = (src) => `${src.topicId}:${src.index}`;

  const loadSrs = () => {
    try {
      const raw = localStorage.getItem(SRS_KEY);
      const data = raw ? JSON.parse(raw) : {};
      return data && typeof data === "object" ? data : {};
    } catch (error) {
      return {};
    }
  };

  const saveSrs = (data) => {
    try {
      localStorage.setItem(SRS_KEY, JSON.stringify(data));
    } catch (error) {
      /* ignore */
    }
  };

  const recordSrs = (src, ok) => {
    if (!src) return;
    const data = loadSrs();
    const id = srsId(src);
    const previous = data[id];
    const now = Date.now();

    if (ok) {
      const streak = (previous ? previous.streak : 0) + 1;
      const days = SRS_INTERVALS[Math.min(streak - 1, SRS_INTERVALS.length - 1)];
      data[id] = {
        streak,
        due: now + days * 24 * 60 * 60 * 1000,
        seen: (previous ? previous.seen : 0) + 1,
      };
    } else {
      data[id] = {
        streak: 0,
        due: now + SRS_WRONG_DELAY,
        seen: (previous ? previous.seen : 0) + 1,
      };
    }

    saveSrs(data);
  };

  const dueEntries = (now = Date.now()) => {
    const data = loadSrs();
    const entries = [];
    TOPICS.forEach((topic) => {
      topic.questions.forEach((question, index) => {
        const record = data[`${topic.id}:${index}`];
        if (record && typeof record.due === "number" && record.due <= now) {
          entries.push({ topicId: topic.id, index });
        }
      });
    });
    return entries;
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

  const makeRuntimeQuestion = (topicId, index) => {
    const topic = TOPICS.find((item) => item.id === topicId);
    const question = topic && topic.questions[index];
    if (!topic || !question) return null;

    return {
      q: question.q,
      explain: question.explain,
      src: { topicId: topic.id, index },
      options: shuffle(
        question.options.map((text, i) => ({ text, ok: i === question.correct, srcIndex: i }))
      ),
    };
  };

  const buildQueue = (topicId, limit) => {
    const pool = [];
    TOPICS.forEach((topic) => {
      topic.questions.forEach((question, index) => {
        pool.push({ topicId: topic.id, index });
      });
    });

    const source =
      topicId === "all" || topicId === "exam"
        ? pool
        : pool.filter((entry) => entry.topicId === topicId);

    const picked = shuffle(source).slice(0, limit || source.length);
    return picked.map((entry) => makeRuntimeQuestion(entry.topicId, entry.index)).filter(Boolean);
  };

  const buildReviewQueue = () =>
    shuffle(dueEntries())
      .slice(0, REVIEW_LIMIT)
      .map((entry) => makeRuntimeQuestion(entry.topicId, entry.index))
      .filter(Boolean);

  /* ---------- Черновик незаконченной темы ---------- */

  const restoreQueue = (saved) => {
    const queue = [];
    for (const raw of saved) {
      const topic = TOPICS.find((item) => item.id === raw.t);
      if (!topic) return null;
      const question = topic.questions[raw.i];
      if (!question) return null;

      const order = Array.isArray(raw.o) && raw.o.length === question.options.length
        ? raw.o
        : question.options.map((_, i) => i);
      if (order.some((srcIndex) => !Number.isInteger(srcIndex) || question.options[srcIndex] === undefined)) {
        return null;
      }

      queue.push({
        q: question.q,
        explain: question.explain,
        src: { topicId: raw.t, index: raw.i },
        options: order.map((srcIndex) => ({
          text: question.options[srcIndex],
          ok: srcIndex === question.correct,
          srcIndex,
        })),
      });
    }
    return queue.length ? queue : null;
  };

  const loadDraft = () => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || !Array.isArray(data.queue) || !data.queue.length) return null;

      const queue = restoreQueue(data.queue);
      if (!queue) {
        localStorage.removeItem(DRAFT_KEY);
        return null;
      }

      const index = Math.max(0, Math.min(queue.length - 1, Number(data.index) || 0));
      const answers = Array.isArray(data.answers) ? data.answers.slice(0, queue.length) : [];
      while (answers.length < queue.length) answers.push(null);

      return {
        topicId: String(data.topicId || "all"),
        title: data.title || "Тренажёр",
        queue,
        index,
        answers,
        selected: Number.isInteger(data.selected) ? data.selected : null,
      };
    } catch (error) {
      return null;
    }
  };

  const saveDraft = () => {
    if (state.screen !== "quiz" || state.mode !== "practice") return;
    const hasWork = state.index > 0 || state.answers.some(Boolean);
    if (!hasWork) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          v: 1,
          topicId: state.topicId,
          title: state.title,
          index: state.index,
          queue: state.queue.map((question) => ({
            t: question.src.topicId,
            i: question.src.index,
            o: question.options.map((option) => option.srcIndex),
          })),
          answers: state.answers,
          selected: state.selected,
        })
      );
    } catch (error) {
      /* приватный режим — черновик не сохранится */
    }
  };

  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch (error) {
      /* ignore */
    }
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
    const activeLecture = state.lecture;
    const visibleLessons =
      activeLecture === "all" ? LESSONS : LESSONS.filter((lesson) => lesson.id === activeLecture);
    const visibleTopics = TOPICS.filter((topic) =>
      visibleLessons.some((lesson) => lesson.id === topic.lesson)
    );

    const totalQuestions =
      activeLecture === "all"
        ? ALL_QUESTIONS.length
        : visibleTopics.reduce((sum, topic) => sum + topic.questions.length, 0);
    const doneTopics = visibleTopics.filter((topic) => progress.topics[topic.id]).length;
    const accuracy = progress.attempts
      ? Math.round((progress.correct / progress.attempts) * 100)
      : 0;

    totalPill.textContent = `${totalQuestions} ${plural(totalQuestions, "вопрос", "вопроса", "вопросов")}`;

    const allBest = topicStats(progress, "all").best;
    const examBest = topicStats(progress, "exam").best;
    const dueCount = dueEntries().length;
    const draft = loadDraft();
    const resumeFor = (topicId) => (draft && draft.topicId === topicId ? draft : null);

    const topicCard = (topic) => {
      const { best } = topicStats(progress, topic.id);
      const percent = best === null ? 0 : best;
      const resume = resumeFor(topic.id);
      const footLabel = resume
        ? `продолжить ${resume.index + 1}/${resume.queue.length}`
        : percent > 0
          ? "повторить"
          : "начать";
      return `
        <button class="topic-card${resume ? " topic-card--resume" : ""}" data-action="${resume ? "resume" : "start"}" data-topic="${topic.id}">
          <span class="topic-card__head">
            <span class="topic-card__icon">${topic.icon}</span>
            <span class="topic-card__title">${escapeHtml(topic.title)}</span>
          </span>
          <span class="topic-card__desc">${escapeHtml(topic.description)}</span>
          <span class="topic-card__foot">
            ${badgeHtml(best, topic.questions.length)}
            <span>${footLabel} →</span>
          </span>
          <span class="topic-card__bar"><span style="--w:${percent}%"></span></span>
        </button>`;
    };

    const tabs = `
      <div class="lecture-tabs" role="tablist" aria-label="Лекции">
        <button class="lecture-tab${activeLecture === "all" ? " is-active" : ""}" data-action="lecture" data-lecture="all" role="tab" aria-selected="${activeLecture === "all"}">Все лекции</button>
        ${LESSONS.map(
          (lesson) =>
            `<button class="lecture-tab${activeLecture === lesson.id ? " is-active" : ""}" data-action="lecture" data-lecture="${lesson.id}" role="tab" aria-selected="${activeLecture === lesson.id}">Лекция ${lesson.id}</button>`
        ).join("")}
      </div>`;

    const sections = visibleLessons.map((lesson) => {
      const list = TOPICS.filter((topic) => topic.lesson === lesson.id);
      if (!list.length) return "";
      const passed = list.filter((topic) => progress.topics[topic.id]).length;
      return `
        <h2 class="section-title"><span>Лекция ${lesson.id} · ${escapeHtml(lesson.title)}</span><span>${passed} / ${list.length}</span></h2>
        <div class="topics">${list.map(topicCard).join("")}</div>`;
    }).join("");

    const allResume = resumeFor("all");
    const allCard = `
      <button class="topic-card topic-card--all${allResume ? " topic-card--resume" : ""}" data-action="${allResume ? "resume" : "start"}" data-topic="all">
        <span class="topic-card__head">
          <span class="topic-card__icon">🎲</span>
          <span class="topic-card__title">Все темы подряд</span>
        </span>
        <span class="topic-card__desc">Случайные вопросы из всех лекций — проверка перед зачётом.</span>
        <span class="topic-card__foot">
          ${badgeHtml(allBest, ALL_QUESTIONS.length)}
          <span>${allResume ? `продолжить ${allResume.index + 1}/${allResume.queue.length}` : allBest ? "повторить" : "начать"} →</span>
        </span>
        <span class="topic-card__bar"><span style="--w:${allBest || 0}%"></span></span>
      </button>`;

    const examCard = `
      <button class="topic-card topic-card--exam" data-action="exam">
        <span class="topic-card__head">
          <span class="topic-card__icon">🎯</span>
          <span class="topic-card__title">Экзамен</span>
        </span>
        <span class="topic-card__desc">${EXAM_SIZE} случайных вопросов · ${EXAM_MINUTES} минут · без подсказок и пояснений.</span>
        <span class="topic-card__foot">
          ${badgeHtml(examBest, EXAM_SIZE)}
          <span>${examBest ? "ещё раз" : "начать"} →</span>
        </span>
        <span class="topic-card__bar"><span style="--w:${examBest || 0}%"></span></span>
      </button>`;

    const reviewResume = resumeFor("review");
    const reviewCard = `
      <button class="topic-card topic-card--review${reviewResume ? " topic-card--resume" : ""}" data-action="${reviewResume ? "resume" : "review"}" data-topic="review">
        <span class="topic-card__head">
          <span class="topic-card__icon">🔁</span>
          <span class="topic-card__title">Повторение</span>
        </span>
        <span class="topic-card__desc">${
          dueCount
            ? `Пора повторить: ${dueCount}. Интервалы 1 → 3 → 7 → 21 день.`
            : "На сегодня всё повторено — возвращайся завтра."
        }</span>
        <span class="topic-card__foot">
          ${reviewResume
            ? `<span class="badge badge--half">продолжить ${reviewResume.index + 1}/${reviewResume.queue.length}</span>`
            : `<span class="badge${dueCount ? " badge--half" : ""}">${dueCount ? `${dueCount} сегодня` : "всё сделано"}</span>`}
          <span>${reviewResume ? "продолжить" : dueCount ? "повторить" : "завтра"} →</span>
        </span>
      </button>`;

    const reviewBanner = dueCount
      ? `<button class="review-banner" data-action="review">
           <span class="review-banner__icon">🔁</span>
           <span class="review-banner__text">
             <strong>Пора повторить: ${dueCount}</strong>
             <span>${plural(dueCount, "вопрос", "вопроса", "вопросов")} по интервальному повторению</span>
           </span>
           <span class="review-banner__cta">Начать →</span>
         </button>`
      : "";

    app.innerHTML = `
      <section class="hero">
        <span class="hero__eyebrow">Лекции 0–1 · Основы Java</span>
        <h1 class="hero__title">Тренажёр по <em>Java</em></h1>
        <p class="hero__subtitle">
          Как устроен компьютер и как устроен Java. Отвечай, читай пояснение к каждому
          вопросу и возвращайся к тому, что забылось.
        </p>
        <div class="stats">
          <div class="stat">
            <div class="stat__value">${totalQuestions}</div>
            <div class="stat__label">${plural(totalQuestions, "вопрос", "вопроса", "вопросов")} в базе</div>
          </div>
          <div class="stat">
            <div class="stat__value">${doneTopics} / ${visibleTopics.length}</div>
            <div class="stat__label">тем пройдено</div>
          </div>
          <div class="stat">
            <div class="stat__value">${progress.attempts ? `${accuracy}%` : "—"}</div>
            <div class="stat__label">точность ответов</div>
          </div>
        </div>
        ${
          progress.attempts > 0 || Object.keys(progress.topics).length > 0
            ? `<div class="share-row">
                 <button class="btn btn--share" data-action="share">🔗 Поделиться прогрессом</button>
                 <span class="share-hint">Ссылка откроет этот прогресс на другом устройстве</span>
               </div>`
            : ""
        }
      </section>

      ${reviewBanner}

      ${tabs}

      ${sections}

      <h2 class="section-title"><span>Проверка</span><span>${activeLecture === "all" ? "" : "по всем лекциям"}</span></h2>
      <div class="topics">${reviewCard}${allCard}${examCard}</div>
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
    const isExam = state.mode === "exam";
    const locked = !isExam && state.checked;

    const options = question.options
      .map(
        (option, index) => `
        <button class="${optionClass(option, index)}"
                data-action="select"
                data-index="${index}"
                ${locked ? "disabled" : ""}>
          <span class="option__key"><span>${LETTERS[index]}</span></span>
          <span class="option__text">${escapeHtml(option.text)}</span>
        </button>`
      )
      .join("");

    let feedback = "";
    if (!isExam && state.checked) {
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

    let actionButton;
    if (isExam) {
      actionButton = `<button class="btn btn--primary" data-action="next" ${state.selected === null ? "disabled" : ""}>${
        last ? "Завершить экзамен" : "Далее"
      } →</button>`;
    } else if (state.checked) {
      actionButton = `<button class="btn btn--primary" data-action="next">${last ? "Показать результат" : "Дальше"} →</button>`;
    } else {
      actionButton = `<button class="btn btn--primary" data-action="check" ${state.selected === null ? "disabled" : ""}>Проверить</button>`;
    }

    const counter = isExam
      ? `${state.index + 1} / ${total} · <span class="timer" data-timer>${formatTime(state.examDeadline - Date.now())}</span>`
      : `${state.index + 1} / ${total}`;

    app.innerHTML = `
      <div class="quiz-head">
        <button class="back-btn" data-action="exit">← К темам</button>
        <span class="quiz-head__topic">${escapeHtml(state.title)}</span>
        <span class="quiz-head__count">${counter}</span>
      </div>
      <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>

      <section class="question">
        <div class="question__tag">${isExam ? "Экзамен" : "Вопрос " + (state.index + 1)}</div>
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
    const isExam = state.mode === "exam";
    const [title, subtitle] = scoreMessage(percent);
    const color = percent >= 80 ? "var(--ok)" : percent >= 50 ? "var(--accent)" : "var(--bad)";
    const pluralQuestions = plural(total, "вопрос", "вопроса", "вопросов");

    const mistakes = state.queue
      .map((question, index) => ({ question, answer: state.answers[index] }))
      .filter((item) => !item.answer.ok);

    const mistakesHtml = mistakes.length
      ? `<h2 class="section-title"><span>Разбор ошибок</span><span>${mistakes.length}</span></h2>
         <div class="mistakes">${mistakes
           .map(({ question, answer }) => {
             const picked =
               answer.selected === null
                 ? `<span class="mistake__none">Без ответа</span>`
                 : `<b>${escapeHtml(question.options[answer.selected].text)}</b>`;
             return `
           <div class="mistake">
             <div class="mistake__q">${escapeHtml(question.q)}</div>
             <div class="mistake__row mistake__row--bad">Твой ответ: ${picked}</div>
             <div class="mistake__row mistake__row--ok">Правильно: <b>${escapeHtml(question.options[answer.correct].text)}</b></div>
             <div class="mistake__row">${escapeHtml(question.explain)}</div>
           </div>`;
           })
           .join("")}</div>`
      : "";

    const examMeta = isExam
      ? `<p class="result__meta">Экзамен · ${total} ${pluralQuestions} · время ${formatTime(state.examElapsed || 0)}</p>`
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
        ${examMeta}
        <div class="result__actions">
          ${mistakes.length ? `<button class="btn btn--primary" data-action="retry-mistakes">Повторить ошибки (${mistakes.length})</button>` : ""}
          <button class="btn" data-action="retry">${isExam ? "Новый экзамен" : "Пройти заново"}</button>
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

  const formatTime = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = String(Math.floor(total / 60)).padStart(2, "0");
    const seconds = String(total % 60).padStart(2, "0");
    return `${minutes}:${seconds}`;
  };

  let timerId = null;

  const stopTimer = () => {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    timerId = window.setInterval(() => {
      if (state.screen !== "quiz" || state.mode !== "exam") {
        stopTimer();
        return;
      }
      const left = Math.max(0, state.examDeadline - Date.now());
      const label = document.querySelector("[data-timer]");
      if (label) label.textContent = formatTime(left);
      if (left <= 0) finishQuiz(true);
    }, 1000);
  };

  const startQuiz = (topicId, questions, title, mode = "practice") => {
    const topic = TOPICS.find((item) => item.id === topicId);
    stopTimer();

    state.screen = "quiz";
    state.mode = mode;
    state.topicId = topicId;
    state.title = title || (topic ? topic.title : topicId === "exam" ? "Экзамен" : "Все темы подряд");
    state.queue = questions || buildQueue(topicId, mode === "exam" ? EXAM_SIZE : undefined);
    state.index = 0;
    state.answers = new Array(state.queue.length).fill(null);
    state.selected = null;
    state.checked = false;
    state.examElapsed = null;

    if (mode === "exam") {
      state.examStartedAt = Date.now();
      state.examDeadline = state.examStartedAt + EXAM_MINUTES * 60 * 1000;
      startTimer();
    } else {
      state.examStartedAt = null;
      state.examDeadline = null;
    }

    /* своя запись в истории: системная кнопка «назад» вернёт к темам */
    if (!history.state || history.state.screen !== "quiz") {
      history.pushState({ screen: "quiz" }, "");
    }

    render();
  };

  const startExam = () => {
    clearDraft();
    startQuiz("exam", buildQueue("all", EXAM_SIZE), "Экзамен", "exam");
  };

  const startReview = () => {
    clearDraft();
    const queue = buildReviewQueue();
    if (!queue.length) {
      toast("На сегодня повторений нет");
      return;
    }
    startQuiz("review", queue, "Повторение", "practice");
  };

  const resumeDraft = (draft) => {
    stopTimer();
    state.screen = "quiz";
    state.mode = "practice";
    state.topicId = draft.topicId;
    state.title = draft.title;
    state.queue = draft.queue;
    state.index = draft.index;
    state.answers = draft.answers;
    state.checked = false;
    state.selected = null;

    const answered = draft.answers[draft.index];
    if (answered) {
      state.checked = true;
      state.selected = answered.selected;
    } else if (Number.isInteger(draft.selected)) {
      state.selected = draft.selected;
    }

    if (!history.state || history.state.screen !== "quiz") {
      history.pushState({ screen: "quiz" }, "");
    }

    render();
  };

  const exitToHome = () => {
    saveDraft();
    stopTimer();
    state.mode = "practice";

    if (history.state && history.state.screen === "quiz") {
      history.back();
      return;
    }

    state.screen = "home";
    state.topicId = null;
    state.queue = [];
    render();
  };

  const requestExit = () => {
    if (state.mode === "exam" && state.screen === "quiz") {
      showModal({
        title: "Прервать экзамен?",
        body: `<p class="modal__p">Результат не сохранится, таймер сбросится.</p>`,
        actions: [
          { label: "Продолжить", variant: "primary" },
          { label: "Выйти", onClick: () => exitToHome() },
        ],
      });
      return;
    }
    exitToHome();
  };

  const selectOption = (index) => {
    if (state.mode !== "exam" && state.checked) return;
    state.selected = index;
    renderQuiz();
  };

  const checkAnswer = () => {
    if (state.mode === "exam" || state.checked || state.selected === null) return;
    const question = state.queue[state.index];
    const correct = question.options.findIndex((option) => option.ok);
    const ok = state.selected === correct;

    state.answers[state.index] = { ok, selected: state.selected, correct };
    state.checked = true;

    const progress = loadProgress();
    progress.attempts += 1;
    if (ok) progress.correct += 1;
    saveProgress(progress);
    recordSrs(question.src, ok);
    saveDraft();

    renderQuiz();
  };

  const nextQuestion = () => {
    if (state.mode === "exam") {
      if (state.selected === null) return;
      state.answers[state.index] = { selected: state.selected };

      if (state.index + 1 < state.queue.length) {
        state.index += 1;
        state.selected = null;
        renderQuiz();
        return;
      }
      finishQuiz();
      return;
    }

    if (state.index + 1 < state.queue.length) {
      state.index += 1;
      state.selected = null;
      state.checked = false;
      saveDraft();
      renderQuiz();
      return;
    }

    finishQuiz();
  };

  const finishQuiz = (auto = false) => {
    stopTimer();

    const total = state.queue.length;
    state.answers = state.answers.map((answer, index) => {
      const correct = state.queue[index].options.findIndex((option) => option.ok);
      if (!answer) return { ok: false, selected: null, correct };
      const picked = answer.selected;
      return { ok: picked === correct, selected: picked, correct };
    });

    const correct = state.answers.filter((answer) => answer.ok).length;
    const percent = Math.round((correct / total) * 100);

    if (state.mode === "exam") {
      state.examElapsed = state.examStartedAt ? Date.now() - state.examStartedAt : 0;
      const progress = loadProgress();
      progress.attempts += total;
      progress.correct += correct;
      saveProgress(progress);

      state.queue.forEach((question, index) => {
        recordSrs(question.src, state.answers[index].ok);
      });
    }

    recordAttempt(state.topicId, percent);
    clearDraft();
    state.screen = "result";
    render();

    if (auto) toast("Время вышло — экзамен завершён");
  };

  const retryMistakes = () => {
    const questions = state.queue.filter((question, index) => !state.answers[index].ok);
    const baseTitle = state.title.replace(" · работа над ошибками", "");
    const topicId = state.topicId === "exam" ? "all" : state.topicId;
    startQuiz(topicId, shuffle(questions), `${baseTitle} · работа над ошибками`, "practice");
  };

  /* ---------- События ---------- */

  app.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    switch (target.dataset.action) {
      case "start":
        startQuiz(target.dataset.topic);
        break;
      case "lecture": {
        const value = target.dataset.lecture === "all" ? "all" : Number(target.dataset.lecture);
        state.lecture = value;
        saveLectureFilter(value);
        renderHome();
        break;
      }
      case "exam":
        startExam();
        break;
      case "review":
        startReview();
        break;
      case "resume": {
        const draft = loadDraft();
        if (draft && draft.topicId === target.dataset.topic) resumeDraft(draft);
        else startQuiz(target.dataset.topic);
        break;
      }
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
        if (state.topicId === "exam") startExam();
        else startQuiz(state.topicId);
        break;
      case "retry-mistakes":
        retryMistakes();
        break;
      case "share":
        shareLink();
        break;
      case "exit":
        requestExit();
        break;
      case "home":
        requestExit();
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
      if (state.mode === "exam") {
        if (state.selected !== null) nextQuestion();
      } else if (state.checked) {
        nextQuestion();
      } else {
        checkAnswer();
      }
    }

    if (event.key === "Escape") {
      event.preventDefault();
      requestExit();
    }
  });

  window.addEventListener("popstate", () => {
    saveDraft();
    stopTimer();
    closeModal();
    state.screen = "home";
    state.mode = "practice";
    state.topicId = null;
    state.queue = [];
    state.answers = [];
    document.body.classList.remove("is-locked");
    render();
  });

  resetBtn.addEventListener("click", () => {
    const confirmed = window.confirm("Сбросить весь прогресс и статистику? Это действие необратимо.");
    if (!confirmed) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SRS_KEY);
      localStorage.removeItem(DRAFT_KEY);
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

  state.lecture = loadLectureFilter();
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
