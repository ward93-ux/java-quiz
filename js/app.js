import { LESSONS, TOPICS, ALL_QUESTIONS } from "./data.js?v=0.90";
import { topicIcon, checkIcon } from "./icons.js?v=0.90";
import { escapeHtml, shuffle, plural, formatTime } from "./util.js?v=0.90";
import {
  loadProgress,
  saveProgress,
  recordAttempt,
  loadLectureFilter,
  saveLectureFilter,
  recordSrs,
  dueEntries,
  loadDraft,
  saveDraft,
  clearDraft,
  clearAll,
  markReset,
  hasReset,
  resetTimestamp,
  snapshot,
  applySnapshot,
  loadPractice,
  saveTaskCode,
  markTaskSolved,
  markTasksSolved,
  loadSrs,
  loadDaily,
  loadQuizDaily,
  recordActivity,
  dayKey,
} from "./storage.js?v=0.90";
import { encodeProgress, decodeProgress, mergeProgress } from "./share.js?v=0.90";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "./practice.js?v=0.90";
import { runJava, checkOutput, RunnerError } from "./runner.js?v=0.90";
import { showModal, closeModal, toast, copyText, clearHash, isModalOpen, showUpdateBar } from "./ui.js?v=0.90";
import { isTelegram, setupTelegram, setBackButton, setClosingConfirmation, hapticSuccess, hapticError } from "./telegram.js?v=0.90";
import {
  loadCloud,
  mergeSnapshots,
  scheduleSave,
  flushCloud,
  hasPending,
  getReminders,
  setReminders,
  shouldTakeRemoteReset,
} from "./cloud.js?v=0.90";
import { initTheme, cycleTheme, themePref } from "./theme.js?v=0.90";

(() => {
  "use strict";

  const LETTERS = ["A", "B", "C", "D", "E"];
  const EXAM_SIZE = 20;
  const EXAM_MINUTES = 20;
  const REVIEW_LIMIT = 20;
  const app = document.getElementById("app");
  const totalPill = document.getElementById("total-pill");
  const resetBtn = document.getElementById("reset-btn");
  const appNav = document.getElementById("app-nav");
  const cloudBadge = document.getElementById("cloud-badge");
  let lastCloudError = "";



  const statusEl = document.getElementById("status");

  const announce = (text) => {
    if (!statusEl) return;
    statusEl.textContent = "";
    window.requestAnimationFrame(() => {
      statusEl.textContent = text;
    });
  };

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
    practiceId: null,
    hintsShown: 0,
  };

  /* ---------- Сборка очереди ---------- */

  const makeRuntimeQuestion = (topicId, index) => {
    const topic = TOPICS.find((item) => item.id === topicId);
    const question = topic && topic.questions[index];
    if (!topic || !question) return null;

    return {
      q: question.q,
      code: question.code || "",
      explain: question.explain,
      src: { topicId: topic.id, index },
      options: shuffle(
        question.options.map((text, i) => ({
          text,
          ok: i === question.correct,
          srcIndex: i,
          wrong: question.wrong ? question.wrong[i] : null,
        }))
      ),
    };
  };

  const buildQueue = (topicId, limit, lectureId = null) => {
    const pool = [];
    TOPICS.filter((topic) => lectureId === null || topic.lesson === lectureId).forEach((topic) => {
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

  const describePayload = (payload) => {
    const rows = Object.entries(payload.topics).map(([id, record]) => {
      const topic = TOPICS.find((item) => item.id === id);
      return `${escapeHtml(topic ? topic.title : id)} — ${record.best}%`;
    });

    if (Array.isArray(payload.practice) && payload.practice.length > 0) {
      rows.push(`Практика — решено задач: ${payload.practice.length}`);
    }

    return rows.join("<br />");
  };

  const updateReminders = async () => {
    const button = app.querySelector('[data-action="toggle-reminders"]');
    if (!button || !isTelegram()) return;

    try {
      const settings = await getReminders();
      button.dataset.enabled = settings.enabled ? "1" : "0";
      button.setAttribute("aria-pressed", String(settings.enabled));
      button.textContent = settings.enabled ? "Напоминания включены — выключить" : "Включить напоминания";
      button.disabled = false;
    } catch (error) {
      button.disabled = true;
      button.textContent = "Напоминания недоступны";
    }
  };

  const toggleReminders = async () => {
    const button = app.querySelector('[data-action="toggle-reminders"]');
    if (!button) return;

    const next = button.dataset.enabled !== "1";
    button.disabled = true;

    try {
      const settings = await setReminders(next);
      button.dataset.enabled = settings.enabled ? "1" : "0";
      button.setAttribute("aria-pressed", String(settings.enabled));
      button.textContent = settings.enabled ? "Напоминания включены — выключить" : "Включить напоминания";
      toast(settings.enabled ? "Напоминания включены" : "Напоминания выключены");
    } catch (error) {
      toast("Не удалось сохранить настройку");
    } finally {
      button.disabled = false;
    }
  };

  const shareLink = () => {
    const returnFocus = document.activeElement;
    const progress = loadProgress();
    const practice = loadPractice();
    const solvedTasks = PRACTICE_TASKS.filter((task) => practice[task.id]?.solved).length;
    const hasProgress =
      progress.attempts > 0 || Object.keys(progress.topics).length > 0 || solvedTasks > 0;
    if (!hasProgress) {
      toast("Сначала пройди хотя бы одну тему");
      return;
    }

    const link = `${location.origin}${location.pathname}#p=${encodeProgress(progress, practice)}`;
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
        returnFocus,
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
            markTasksSolved(incoming.practice);
            clearHash();
            state.screen = "home";
            render();
            toast("Прогресс загружен");
          },
        },
      ],
    });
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
      const sourceBadge =
        topic.source === "черновик"
          ? '<span class="source-badge source-badge--draft">черновик</span>'
          : topic.source === "нужна сверка"
            ? '<span class="source-badge">сверка</span>'
            : "";

      return `
        <button class="topic-card${resume ? " topic-card--resume" : ""}${best === 100 ? " is-done" : ""}" data-action="${resume ? "resume" : "start"}" data-topic="${topic.id}">
          <span class="topic-card__head">
            <span class="topic-card__icon">${topicIcon(topic.icon)}</span>
            <span class="topic-card__title">${escapeHtml(topic.title)}${sourceBadge}</span>
            <span class="topic-card__percent">${best === null ? "—" : `${best}%`}</span>
          </span>
          <span class="topic-card__desc">${escapeHtml(topic.description)}</span>
          <span class="topic-card__foot">
            <span class="topic-card__meta">${topic.questions.length} ${plural(topic.questions.length, "вопрос", "вопроса", "вопросов")}</span>
            <span class="topic-card__action">${footLabel} →</span>
          </span>
          <span class="topic-card__bar"><span style="--w:${percent}%"></span></span>
        </button>`;
    };

    const tabs = `
      <div class="lecture-tabs" role="tablist" aria-label="Лекции">
        <button class="lecture-tab${activeLecture === "all" ? " is-active" : ""}" data-action="lecture" data-lecture="all" role="tab" aria-selected="${activeLecture === "all"}">Все лекции</button>
        ${LESSONS.map(
          (lesson) =>
            `<button class="lecture-tab${activeLecture === lesson.id ? " is-active" : ""}" data-action="lecture" data-lecture="${lesson.id}" role="tab" aria-selected="${activeLecture === lesson.id}">Лекция ${lesson.id + 1}</button>`
        ).join("")}
      </div>`;

    const sections = visibleLessons.map((lesson) => {
      const list = TOPICS.filter((topic) => topic.lesson === lesson.id);
      if (!list.length) return "";
      const passed = list.filter((topic) => progress.topics[topic.id]).length;
      return `
        <h2 class="section-title"><span>Лекция ${lesson.id + 1} · ${escapeHtml(lesson.title)}</span><span>${passed} / ${list.length}</span></h2>
        <div class="topics">${list.map(topicCard).join("")}</div>`;
    }).join("");

    const allResume = resumeFor("all");
    const allCard = `
      <button class="topic-card topic-card--all${allResume ? " topic-card--resume" : ""}${allBest === 100 ? " is-done" : ""}" data-action="${allResume ? "resume" : "start"}" data-topic="all">
        <span class="topic-card__head">
          <span class="topic-card__icon">${checkIcon("all")}</span>
          <span class="topic-card__title">Все темы подряд</span>
          <span class="topic-card__percent">${allBest === null ? "—" : `${allBest}%`}</span>
        </span>
        <span class="topic-card__desc">Случайные вопросы из всех лекций — проверка перед зачётом.</span>
        <span class="topic-card__foot">
          <span class="topic-card__meta">${ALL_QUESTIONS.length} вопросов</span>
          <span class="topic-card__action">${allResume ? `продолжить ${allResume.index + 1}/${allResume.queue.length}` : allBest ? "повторить" : "начать"} →</span>
        </span>
        <span class="topic-card__bar"><span style="--w:${allBest || 0}%"></span></span>
      </button>`;

    const scope = examScope();
    const examCard = `
      <button class="topic-card topic-card--exam${examBest === 100 ? " is-done" : ""}" data-action="exam">
        <span class="topic-card__head">
          <span class="topic-card__icon">${checkIcon("exam")}</span>
          <span class="topic-card__title">${scope.title}</span>
          <span class="topic-card__percent">${examBest === null ? "—" : `${examBest}%`}</span>
        </span>
        <span class="topic-card__desc">${scope.size} ${
          plural(scope.size, "вопрос", "вопроса", "вопросов")
        } · ${scope.minutes} минут · без подсказок и пояснений.${
          scope.lectureId === null ? "" : " Только по выбранной лекции."
        }</span>
        <span class="topic-card__foot">
          <span class="topic-card__meta">${scope.size} ${plural(scope.size, "вопрос", "вопроса", "вопросов")} · ${scope.minutes} мин</span>
          <span class="topic-card__action">${examBest ? "ещё раз" : "начать"} →</span>
        </span>
        <span class="topic-card__bar"><span style="--w:${examBest || 0}%"></span></span>
      </button>`;

    const reviewResume = resumeFor("review");
    const reviewCard = `
      <button class="topic-card topic-card--review${reviewResume ? " topic-card--resume" : ""}" data-action="${reviewResume ? "resume" : "review"}" data-topic="review">
        <span class="topic-card__head">
          <span class="topic-card__icon">${checkIcon("review")}</span>
          <span class="topic-card__title">Повторение</span>
          <span class="topic-card__percent">${dueCount ? `${dueCount}` : "0"}</span>
        </span>
        <span class="topic-card__desc">${
          dueCount
            ? `Пора повторить: ${dueCount}. Интервалы 1 → 3 → 7 → 21 день.`
            : "На сегодня всё повторено — возвращайся завтра."
        }</span>
        <span class="topic-card__foot">
          <span class="topic-card__meta">${reviewResume ? `продолжить ${reviewResume.index + 1}/${reviewResume.queue.length}` : dueCount ? `${dueCount} сегодня` : "всё сделано"}</span>
          <span class="topic-card__action">${reviewResume ? "продолжить" : dueCount ? "повторить" : "завтра"} →</span>
        </span>
      </button>`;

    const reviewBanner = dueCount
      ? `<button class="review-banner" data-action="review">
           <span class="review-banner__icon">${checkIcon("review")}</span>
           <span class="review-banner__text">
             <strong>Пора повторить: ${dueCount}</strong>
             <span>${plural(dueCount, "вопрос", "вопроса", "вопросов")} по интервальному повторению</span>
           </span>
           <span class="review-banner__cta">Начать →</span>
         </button>`
      : "";

    app.innerHTML = `
      <section class="home-head">
        <div class="chips">
          <span class="chip"><b>${totalQuestions}</b> ${plural(totalQuestions, "вопрос", "вопроса", "вопросов")}</span>
          <span class="chip"><b>${doneTopics} / ${visibleTopics.length}</b> тем</span>
          <span class="chip"><b>${progress.attempts ? `${accuracy}%` : "—"}</b> точность</span>
        </div>
      </section>

      ${reviewBanner}

      ${tabs}

      ${sections}

      <h2 class="section-title"><span>Проверка</span><span>${activeLecture === "all" ? "" : "по выбранной лекции"}</span></h2>
      <div class="topics">${dueCount ? "" : reviewCard}${allCard}${examCard}</div>
    `;

    requestAnimationFrame(() => {
      const tabsEl = app.querySelector(".lecture-tabs");
      if (!tabsEl) return;

      const active = tabsEl.querySelector(".lecture-tab.is-active");
      if (active) {
        const target = active.offsetLeft - (tabsEl.clientWidth - active.offsetWidth) / 2;
        tabsEl.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
      }

      const update = () => {
        tabsEl.classList.toggle("has-overflow", tabsEl.scrollWidth > tabsEl.clientWidth + 1);
        tabsEl.classList.toggle("is-scrolled", tabsEl.scrollLeft > 2);
        tabsEl.classList.toggle(
          "is-scroll-end",
          tabsEl.scrollLeft + tabsEl.clientWidth >= tabsEl.scrollWidth - 2
        );
      };

      update();
      tabsEl.addEventListener("scroll", update, { passive: true });

      tabsEl.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        const tabs = [...tabsEl.querySelectorAll(".lecture-tab")];
        const current = tabs.indexOf(document.activeElement);
        if (current === -1) return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : tabs.length - 1;
        const next = tabs[(current + step) % tabs.length];
        next.focus();
        next.click();
        requestAnimationFrame(() => app.querySelector(".lecture-tab.is-active")?.focus());
      });
    });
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
    const percent = Math.round(((state.index + 1) / total) * 100);
    const last = state.index === total - 1;
    const isExam = state.mode === "exam";
    const locked = !isExam && state.checked;

    const options = question.options
      .map(
        (option, index) => `
        <button class="${optionClass(option, index)}${state.checked && state.selected === index ? " option--chosen" : ""}"
                data-action="select"
                data-index="${index}"
                aria-pressed="${state.selected === index}"
                ${locked ? "disabled" : ""}>
          <span class="option__key"><span>${LETTERS[index]}</span></span>
          <span class="option__text">${escapeHtml(option.text)}</span>
          ${state.checked && state.selected === index ? '<span class="option__badge">твой выбор</span>' : ""}
        </button>`
      )
      .join("");

    let feedback = "";
    if (!isExam && state.checked) {
      const isOk = state.answers[state.index].ok;
      const correctText = question.options.find((option) => option.ok).text;
      const selectedWrong =
        state.selected !== null &&
        !question.options[state.selected].ok &&
        question.options[state.selected].wrong;

      const wrongList = selectedWrong
        ? `<div class="wrong-list">
             <div class="wrong-list__title">Почему твой вариант не подошёл</div>
             <p class="wrong-list__text">${escapeHtml(question.options[state.selected].wrong)}</p>
           </div>`
        : "";

      feedback = `
        <div class="feedback ${isOk ? "is-ok" : "is-bad"}">
          <div class="feedback__head">
            <span class="feedback__status">${isOk ? "Верно" : "Неверно"}</span>
          </div>
          <div class="feedback__answer">
            <span class="feedback__label">Правильный ответ</span>
            <p>${escapeHtml(correctText)}</p>
          </div>
          <p class="feedback__text">${escapeHtml(question.explain)}</p>
          ${wrongList}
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
      : "";

    app.innerHTML = `
      <div class="quiz-head">
        <button class="back-btn" data-action="exit">← К темам</button>
        <span class="quiz-head__topic">${escapeHtml(state.title)}</span>
        <span class="quiz-head__count">${counter}</span>
      </div>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">${isExam ? "Экзамен" : "Вопрос"} ${state.index + 1} из ${total}</span>
      </div>

      <section class="question">
        ${isExam ? '<div class="question__tag">Экзамен</div>' : ""}
        <h2 class="question__text">${escapeHtml(question.q)}</h2>
        ${question.code ? `<pre class="code-block"><code>${escapeHtml(question.code)}</code></pre>` : ""}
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
      ? `<p class="result__meta">${escapeHtml(state.title)} · ${total} ${pluralQuestions} · время ${formatTime(
          state.examElapsed || 0
        )}</p>`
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
          ${mistakes.length ? `<button class="btn btn--primary result__main" data-action="retry-mistakes">Повторить ошибки (${mistakes.length})</button>` : ""}
          <div class="result__secondary">
            <button class="btn" data-action="retry">${isExam ? "Новый экзамен" : "Пройти заново"}</button>
            <button class="btn" data-action="exit">К темам</button>
          </div>
        </div>
      </section>
      ${mistakesHtml}
    `;
  };



  /* ---------- Мой прогресс ---------- */

  const topicSrsStats = (srs, topic) => {
    let scheduled = 0;
    let due = 0;
    let streakSum = 0;
    const now = Date.now();

    topic.questions.forEach((question, index) => {
      const record = srs[`${topic.id}:${index}`];
      if (!record) return;
      scheduled += 1;
      streakSum += record.streak || 0;
      if (typeof record.due === "number" && record.due <= now) due += 1;
    });

    return { scheduled, due, avgStreak: scheduled ? streakSum / scheduled : 0 };
  };

  const renderProgress = () => {
    const progress = loadProgress();
    const srs = loadSrs();
    const practice = loadPractice();

    const accuracy = progress.attempts ? Math.round((progress.correct / progress.attempts) * 100) : 0;
    const solvedTasks = PRACTICE_TASKS.filter((task) => practice[task.id]?.solved).length;
    const dueTotal = dueEntries().length;

    /* активность по дням */
    const daily = loadDaily();
    const activityDays = Array.from({ length: 14 }, (_, offset) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - (13 - offset));
      return { date, count: daily[dayKey(date)] || 0 };
    });
    const activityMax = Math.max(1, ...activityDays.map((day) => day.count));
    const activityWeek = activityDays.slice(7).reduce((sum, day) => sum + day.count, 0);
    const activityTotal = activityDays.reduce((sum, day) => sum + day.count, 0);
    const todayCount = activityDays[activityDays.length - 1].count;
    const dayLabel = (date) => date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

    let streak = 0;
    for (let index = activityDays.length - 1; index >= 0; index -= 1) {
      if (!activityDays[index].count) break;
      streak += 1;
    }

    const quiz = loadQuizDaily();
    const weekSum = (days) =>
      days.reduce(
        (acc, day) => {
          const record = quiz[dayKey(day.date)];
          if (!record) return acc;
          return { n: acc.n + record.n, c: acc.c + record.c };
        },
        { n: 0, c: 0 }
      );

    const lastWeek = weekSum(activityDays.slice(7));
    const prevWeek = weekSum(activityDays.slice(0, 7));
    const weekAccuracy = lastWeek.n ? Math.round((lastWeek.c / lastWeek.n) * 100) : null;
    const weekDelta =
      weekAccuracy !== null && prevWeek.n
        ? weekAccuracy - Math.round((prevWeek.c / prevWeek.n) * 100)
        : null;
    const accuracyLine =
      weekAccuracy === null
        ? "за неделю: нет ответов"
        : `за неделю ${weekAccuracy}%${weekDelta === null ? "" : ` (${weekDelta >= 0 ? "+" : ""}${weekDelta})`}`;

    const lastActive = [...activityDays].reverse().find((day) => day.count > 0);
    const lastActiveAgo = lastActive ? 13 - activityDays.indexOf(lastActive) : null;
    const lastActiveLabel =
      lastActiveAgo === null
        ? ""
        : lastActiveAgo === 0
          ? "сегодня"
          : lastActiveAgo === 1
            ? "вчера"
            : `${lastActiveAgo} ${plural(lastActiveAgo, "день", "дня", "дней")} назад`;

    const activityHtml = activityTotal
      ? `<h2 class="section-title section-title--solo"><span>Активность</span></h2>
         <div class="activity" role="img" aria-label="Активность за 14 дней: ${activityTotal} ответов, сегодня ${todayCount}, серия ${streak}">
           <div class="activity__bars">
             ${activityDays
               .map(
                 (day) => `<span class="activity__bar${day.count ? "" : " is-empty"}" title="${dayLabel(day.date)} · ${day.count} ${
                   plural(day.count, "ответ", "ответа", "ответов")
                 }"><span style="--h:${Math.round((day.count / activityMax) * 100)}%"></span></span>`
               )
               .join("")}
           </div>
           <div class="activity__labels"><span>${dayLabel(activityDays[0].date)}</span><span>сегодня: ${todayCount}</span></div>
           <div class="activity__meta">серия: ${streak} ${plural(streak, "день", "дня", "дней")} · за неделю: ${activityWeek}</div>
         </div>`
      : `<h2 class="section-title section-title--solo"><span>Активность</span></h2>
         <p class="progress-done">Пока нет отметок — ответь на пару вопросов, и здесь появится график.</p>`;

    /* следующие шаги */
    const weakTopics = TOPICS.filter((topic) => {
      const record = progress.topics[topic.id];
      return !record || record.best < 80;
    });
    const startedWeak = weakTopics
      .filter((topic) => progress.topics[topic.id])
      .sort((a, b) => progress.topics[a.id].best - progress.topics[b.id].best);
    const notStarted = weakTopics.filter((topic) => !progress.topics[topic.id]);
    const steps = [...startedWeak, ...notStarted].slice(0, 3);

    const stepsHtml = steps.length
      ? `<h2 class="section-title"><span>Следующие шаги</span><span>${weakTopics.length}</span></h2>
         <div class="step-list">
           ${steps
             .map((topic) => {
               const record = progress.topics[topic.id];
               const best = record ? record.best : null;
               const gap = best === null ? null : Math.max(1, Math.ceil((topic.questions.length * (80 - best)) / 100));
               return `
             <button class="step" data-action="start" data-topic="${topic.id}">
               <span class="step__body">
                 <span class="step__title">${topicIcon(topic.icon, 14)} ${escapeHtml(topic.title)}</span>
                 <span class="step__note">${
                   best === null
                     ? "не начато · цель 80%"
                     : `${best}% · до цели ${gap} ${plural(gap, "вопрос", "вопроса", "вопросов")}`
                 }</span>
               </span>
               <span class="step__cta">${best === null ? "начать" : "тренировать"} →</span>
             </button>`;
             })
             .join("")}
         </div>`
      : `<h2 class="section-title section-title--solo"><span>Следующие шаги</span></h2>
         <p class="progress-done">Все темы на 80% и выше — отличная работа.</p>`;

    /* список тем */
    const rows = LESSONS.map((lesson) => {
      const topics = TOPICS.filter((topic) => topic.lesson === lesson.id);
      if (!topics.length) return "";

      const items = topics
        .map((topic) => {
          const record = progress.topics[topic.id] || null;
          const best = record ? record.best : null;
          const attempts = record ? record.attempts : 0;
          const stats = topicSrsStats(srs, topic);
          const percent = best === null ? 0 : best;

          const repeatNote = stats.due
            ? `повторить: ${stats.due}`
            : stats.scheduled
              ? `в повторении: ${stats.scheduled}`
              : "без повторений";

          const meta = !attempts
            ? "нажми, чтобы начать"
            : [`${attempts} ${plural(attempts, "попытка", "попытки", "попыток")}`, repeatNote].join(" · ");

          return `
            <button class="progress-topic" data-action="start" data-topic="${topic.id}">
              <span class="progress-topic__head">
                <span class="progress-topic__title">${topicIcon(topic.icon, 14)} ${escapeHtml(topic.title)}</span>
                <span class="progress-topic__best${
                  best === null
                    ? " progress-topic__best--empty"
                    : best < 50
                      ? " progress-topic__best--weak"
                      : best < 80
                        ? " progress-topic__best--half"
                        : ""
                }">${best === null ? "—" : `${best}%`}</span>
              </span>
              <span class="progress-topic__bar"><span style="--w:${percent}%"></span><i class="progress-topic__goal" aria-hidden="true"></i></span>
              <span class="progress-topic__meta">${meta}</span>
            </button>`;
        })
        .join("");

      return `
        <h2 class="section-title"><span>Лекция ${lesson.id + 1} · ${escapeHtml(lesson.title)}</span><span>${topics.length}</span></h2>
        <div class="progress-list">${items}</div>`;
    }).join("");

    const shareIcon = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>`;

    app.innerHTML = `
      <div class="quiz-head">
        <span class="quiz-head__topic">Мой прогресс</span>
        <span class="quiz-head__count">${lastActiveLabel}</span>
      </div>

      <div class="progress-stats">
        <div class="stat"><div class="stat__value">${progress.attempts ? `${accuracy}%` : "—"}</div><div class="stat__label">точность</div><div class="stat__delta">${accuracyLine}</div></div>
        <div class="stat"><div class="stat__value">${progress.attempts}</div><div class="stat__label">ответов</div></div>
        <div class="stat"><div class="stat__value">${solvedTasks} / ${PRACTICE_TASKS.length}</div><div class="stat__label">задач решено</div></div>
        <div class="stat"><div class="stat__value">${dueTotal}</div><div class="stat__label">на повторение</div></div>
      </div>

      ${progress.attempts ? "" : '<p class="progress-hint">Точность появится после первой темы — начни с любой карточки ниже.</p>'}

      ${activityHtml}

      ${stepsHtml}

      ${rows}

      <h2 class="section-title section-title--solo"><span>Ещё</span></h2>
      <div class="more-actions">
        <button class="btn" data-action="exam">Экзамен${
          progress.topics.exam ? ` · лучший ${progress.topics.exam.best}%` : ""
        }</button>
        <button class="btn btn--share" data-action="share">${shareIcon} Поделиться прогрессом</button>
        ${
          isTelegram()
            ? `<button class="btn remind-toggle" data-action="toggle-reminders" aria-pressed="false" disabled>Проверяю…</button>
               <p class="remind-note">Бот пришлёт сообщение, когда накопятся просроченные вопросы. Нужно нажать Start у бота <b>@java_ur_bot</b>.</p>`
            : ""
        }
        <button class="btn btn--reset" data-action="reset-progress">Сбросить прогресс</button>
        ${isTelegram() && lastCloudError ? `<p class="cloud-error">Облако: ${lastCloudError}</p>` : ""}
      </div>
    `;

    requestAnimationFrame(updateReminders);
  };

  /* ---------- Практика кода ---------- */

  const taskById = (id) => PRACTICE_TASKS.find((task) => task.id === id);

  const formatTaskText = (text) =>
    escapeHtml(text)
      .split("\n\n")
      .map((paragraph) => `<p>${paragraph.replace(/`([^`]+)`/g, "<code>$1</code>")}</p>`)
      .join("");

  const describeCheck = (check) => {
    if (check.type === "exact") return check.value;
    const parts = (check.value || []).map((part) => `«${part}»`).join(", ");
    const forbidden = (check.notContains || []).map((part) => `«${part}»`).join(", ");
    return `${parts}${forbidden ? `, но без ${forbidden}` : ""}`;
  };

  const practiceStats = () => {
    const data = loadPractice();
    return {
      solved: PRACTICE_TASKS.filter((task) => data[task.id]?.solved).length,
      total: PRACTICE_TASKS.length,
    };
  };

  const taskLecture = (task) => task.lecture || (task.level === 2 ? 9 : task.level === 1 ? 4 : 3);

  const taskDifficulty = (task) => Math.min(3, Math.max(1, Number(task.difficulty) || 1));

  const difficultyHtml = (task) => {
    const level = taskDifficulty(task);
    const names = { 1: "просто", 2: "средне", 3: "сложно" };
    const dots = Array.from({ length: 3 }, (_, index) =>
      `<span class="difficulty__dot${index < level ? " is-on" : ""}"></span>`
    ).join("");
    return `<span class="difficulty" aria-label="Сложность: ${names[level]}">${dots}<span class="difficulty__label">${names[level]}</span></span>`;
  };

  const lectureTitleFor = (lecture, tasks) => {
    const lesson = LESSONS.find((item) => item.id + 1 === lecture);
    if (lesson) return lesson.title;
    const level = PRACTICE_LEVELS.find((item) => tasks.some((task) => task.level === item.id));
    return level ? level.title : `Лекция ${lecture}`;
  };

  const renderPractice = () => {
    const data = loadPractice();
    const { solved, total } = practiceStats();

    const lectures = [...new Set(PRACTICE_TASKS.map(taskLecture))].sort((a, b) => a - b);

    const sections = lectures
      .map((lecture) => {
        const tasks = PRACTICE_TASKS.filter((task) => taskLecture(task) === lecture);
        if (!tasks.length) return "";

        const solvedHere = tasks.filter((task) => data[task.id]?.solved).length;
        const level = PRACTICE_LEVELS.find((item) => item.id === tasks[0].level);
        const note = level ? level.requires : "";

        const items = tasks
          .map((task, index) => {
            const record = data[task.id] || {};
            const description = (task.description || "")
              .split("\n")[0]
              .replace(/^Лекция\s+\d+\.\s*/i, "");
            return `
        <button class="task-row${record.solved ? " task-row--solved" : ""}" data-action="open-task" data-task="${task.id}">
          <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
          <span class="task-row__body">
            <span class="task-row__title">${escapeHtml(task.title)}${record.solved ? '<span class="task-row__done">решено</span>' : ""}</span>
            <span class="task-row__desc">${formatTaskText(description)}</span>
            <span class="task-row__meta">
              ${difficultyHtml(task)}
              <span>~${task.minutes || 8} мин</span>
            </span>
          </span>
          <span class="task-row__arrow">→</span>
        </button>`;
          })
          .join("");

        return `
        <h2 class="section-title"><span>Лекция ${lecture} · ${escapeHtml(lectureTitleFor(lecture, tasks))}</span><span>${solvedHere} / ${tasks.length}</span></h2>
        <p class="task-list__note">${escapeHtml(note)}</p>
        <section class="task-list">${items}</section>`;
      })
      .join("");

    app.innerHTML = `
      <div class="quiz-head">
        <span class="quiz-head__topic">Практика</span>
        <span class="quiz-head__count">${solved} / ${total}</span>
      </div>

      <p class="task-list__note">Задачи сгруппированы по лекциям курса. Пиши код прямо здесь, запускай — проверим по выводу программы.</p>
      ${sections}`;
  };

  const renderTask = () => {
    const task = taskById(state.practiceId);
    if (!task) {
      renderPractice();
      return;
    }

    const data = loadPractice();
    const record = data[task.id] || {};
    const level = PRACTICE_LEVELS.find((item) => item.id === task.level);
    const hints = task.hints || [];
    const showAllHints = task.level === 0;
    const shown = showAllHints ? hints.length : Math.min(state.hintsShown, hints.length);

    const hintsHtml = hints.length
      ? `<details class="hints">
           <summary class="hints__summary">
             <span>Подсказки${showAllHints ? ` (${hints.length})` : ` (${shown}/${hints.length})`}</span>
             <svg class="hints__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
               <path d="m6 9 6 6 6-6" />
             </svg>
           </summary>
           <div class="hints__body">
             ${hints.slice(0, shown).map((hint) => `<div class="hint">${formatTaskText(hint)}</div>`).join("")}
             ${shown < hints.length ? `<button class="btn hints__more" data-action="show-hint">Следующая подсказка</button>` : ""}
           </div>
         </details>`
      : "";

    app.innerHTML = `
      <div class="quiz-head">
        <button class="back-btn" data-action="exit-task">← К задачам</button>
        <span class="quiz-head__topic">Лекция ${taskLecture(task)} · Задача ${
          PRACTICE_TASKS.filter((item) => taskLecture(item) === taskLecture(task)).indexOf(task) + 1
        }</span>
        <span class="quiz-head__count">${record.solved ? "решено ✓" : ""}</span>
      </div>

      <section class="task-view">
        <h1 class="task-title">${escapeHtml(task.title)}</h1>
        <div class="task-desc">${formatTaskText((task.description || "").replace(/^Лекция\s+\d+\.\s*/i, ""))}</div>
        ${hintsHtml}
        <textarea class="code-editor" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off">${escapeHtml(record.code || task.starter)}</textarea>
        <div class="task-actions">
          <button class="btn btn--primary" data-action="check-task">Проверить</button>
          <button class="btn" data-action="reset-task">Сбросить код</button>
        </div>
        <div id="task-result" class="task-result" aria-live="polite"></div>
        <p class="task-level">Сложность: ${["просто", "средне", "сложно"][taskDifficulty(task) - 1]} · ~${task.minutes || 8} мин${level ? ` · ${escapeHtml(level.requires)}` : ""}</p>
      </section>`;
  };

  const setTaskBusy = (busy) => {
    const button = app.querySelector('[data-action="check-task"]');
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? "Запускаю…" : "Проверить";
  };

  const renderTaskResult = (html) => {
    const box = document.getElementById("task-result");
    if (box) box.innerHTML = html;
  };

  const firstDifference = (expected, actual) => {
    const left = String(expected).split("\n");
    const right = String(actual).split("\n");

    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      if ((left[index] || "") === (right[index] || "")) continue;
      return `Строка ${index + 1}: ожидалось «${(left[index] || "").slice(0, 60)}», получено «${(right[index] || "").slice(0, 60)}».`;
    }

    return "Проверь код и условие задачи.";
  };

  const runTaskCheck = async () => {
    const task = taskById(state.practiceId);
    const editor = app.querySelector(".code-editor");
    if (!task || !editor) return;

    saveTaskCode(task.id, editor.value);
    setTaskBusy(true);
    renderTaskResult(`<p class="task-result__pending">Компилирую и запускаю…</p>`);

    try {
      const result = await runJava(editor.value);

      if (!result.ok) {
        hapticError();
        renderTaskResult(`
          <div class="feedback is-bad">
            <div class="feedback__head"><span class="feedback__status">${
              result.kind === "compile" ? "Ошибка компиляции" : "Ошибка выполнения"
            }</span></div>
            <div class="feedback__answer">
              <span class="feedback__label">Сообщение</span>
              <pre class="feedback__pre">${escapeHtml(result.message.slice(0, 1200))}</pre>
            </div>
            <p class="feedback__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>
          </div>`);
        return;
      }

      const missingCode = (task.check.codeIncludes || []).filter((part) => !editor.value.includes(part));

      if (checkOutput(result.output, task.check) && missingCode.length === 0) {
        markTaskSolved(task.id);
        recordActivity(1);
        announce("Задача решена");
        hapticSuccess();
        const head = app.querySelector(".quiz-head__count");
        if (head) head.textContent = "решено ✓";
        renderTaskResult(`
          <div class="feedback is-ok">
            <div class="feedback__head"><span class="feedback__status">Верно</span></div>
            <div class="feedback__answer">
              <span class="feedback__label">Вывод программы</span>
              <pre class="feedback__pre">${escapeHtml(result.output.slice(0, 800))}</pre>
            </div>
            <p class="feedback__text">Задача решена и сохранена — можно идти дальше.</p>
          </div>`);
        return;
      }

      const expected = describeCheck(task.check);
      const actual = result.output.slice(0, 800) || "(пусто)";

      renderTaskResult(`
        <div class="feedback is-bad">
          <div class="feedback__head"><span class="feedback__status">${
            missingCode.length && checkOutput(result.output, task.check) ? "Почти получилось" : "Вывод не совпал"
          }</span></div>
          ${
            missingCode.length
              ? `<p class="feedback__text">В коде не хватает: ${missingCode
                  .map((part) => `<code>${escapeHtml(part)}</code>`)
                  .join(", ")}</p>`
              : ""
          }
          <div class="feedback__answer">
            <span class="feedback__label">Ожидаемый вывод</span>
            <pre class="feedback__pre">${escapeHtml(expected)}</pre>
          </div>
          <div class="feedback__answer">
            <span class="feedback__label">Твой вывод</span>
            <pre class="feedback__pre">${escapeHtml(actual)}</pre>
          </div>
          <p class="feedback__text">${escapeHtml(firstDifference(expected, actual))}</p>
          ${
            task.solution
              ? `<button class="btn task-result__solution" data-action="show-solution">Показать решение</button>`
              : ""
          }
        </div>`);
    } catch (error) {
      const message = error instanceof RunnerError ? error.message : "Что-то пошло не так. Попробуй ещё раз.";
      renderTaskResult(`
        <div class="task-result__box task-result__box--bad">
          <div class="task-result__title">Не удалось запустить</div>
          <p class="task-result__text">${escapeHtml(message)}</p>
          <p class="task-result__text">Можно запустить локально: скопируй код в <code>Main.java</code> и выполни <code>javac Main.java &amp;&amp; java Main</code>.</p>
        </div>`);
    } finally {
      setTaskBusy(false);
    }
  };

  const NAV_SCREENS = ["home", "practice", "progress"];

  const navigateTo = (screen) => {
    if (state.screen === screen) return;

    const previous = history.state && history.state.screen;
    const method = NAV_SCREENS.includes(previous) ? "replaceState" : "pushState";

    state.screen = screen;
    state.practiceId = null;
    if (screen === "home") state.hintsShown = 0;
    history[method]({ screen }, "");
    render();
  };

  const openPractice = () => {
    state.screen = "practice";
    history.pushState({ screen: "practice" }, "");
    render();
  };

  const openTask = (id) => {
    state.screen = "task";
    state.practiceId = id;
    state.hintsShown = 0;
    history.pushState({ screen: "task" }, "");
    render();
  };

  const goHome = () => {
    const target = history.state && history.state.screen;

    if (target === "quiz") {
      history.back();
      return;
    }
    if (target === "practice" || target === "task" || target === "progress") {
      state.screen = "home";
      state.practiceId = null;
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }

    state.screen = "home";
    state.practiceId = null;
    render();
  };

  /* ---------- Переходы ---------- */

  const renderNav = () => {
    if (!appNav) return;
    const visible = NAV_SCREENS.includes(state.screen);
    appNav.hidden = !visible;
    if (!visible) return;
    appNav.querySelectorAll("[data-action^='nav-']").forEach((button) => {
      const screen = button.dataset.action.slice(4);
      button.classList.toggle("is-active", state.screen === screen);
      button.setAttribute("aria-current", state.screen === screen ? "page" : "false");
    });
  };

  const syncTelegramChrome = () => {
    if (!isTelegram()) return;
    setBackButton(state.screen !== "home");
    setClosingConfirmation(state.screen === "quiz");
  };

  const render = () => {
    renderNav();
    if (state.screen === "home") renderHome();
    else if (state.screen === "quiz") renderQuiz();
    else if (state.screen === "progress") renderProgress();
    else if (state.screen === "practice") renderPractice();
    else if (state.screen === "task") renderTask();
    else renderResult();

    syncTelegramChrome();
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

  const startQuiz = (topicId, questions, title, mode = "practice", examMinutes = EXAM_MINUTES) => {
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
      state.examDeadline = state.examStartedAt + examMinutes * 60 * 1000;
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

  const examScope = () => {
    const lectureId = state.lecture === "all" ? null : Number(state.lecture);
    const topics = lectureId === null ? TOPICS : TOPICS.filter((topic) => topic.lesson === lectureId);
    const poolSize = topics.reduce((sum, topic) => sum + topic.questions.length, 0);
    const size = Math.min(EXAM_SIZE, poolSize);

    return {
      lectureId,
      size,
      minutes: Math.max(5, Math.min(EXAM_MINUTES, size)),
      title: lectureId === null ? "Экзамен" : `Экзамен · Лекция ${lectureId + 1}`,
    };
  };

  const startExam = () => {
    clearDraft();
    const scope = examScope();
    startQuiz("exam", buildQueue("exam", scope.size, scope.lectureId), scope.title, "exam", scope.minutes);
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
    saveDraft(state);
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

  const handleTelegramBack = () => {
    if (isModalOpen()) {
      closeModal();
      return;
    }
    if (state.screen === "quiz") {
      requestExit();
      return;
    }
    if (state.screen === "task") {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "practice";
        render();
      }
      return;
    }
    goHome();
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
    recordActivity(1, ok ? 1 : 0);
    saveDraft(state);
    announce(ok ? "Верно" : "Неверно");
    if (ok) hapticSuccess();
    else hapticError();

    renderQuiz();
  };

  const nextQuestion = () => {
    if (state.mode === "exam") {
      if (state.selected === null) return;
      state.answers[state.index] = { selected: state.selected };

      if (state.index + 1 < state.queue.length) {
        state.index += 1;
        state.selected = null;
        window.scrollTo(0, 0);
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
      saveDraft(state);
      window.scrollTo(0, 0);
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
      recordActivity(total, correct);
    }

    if (state.topicId !== "review") recordAttempt(state.topicId, percent);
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

  document.addEventListener("click", (event) => {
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
      case "nav-home":
        navigateTo("home");
        break;
      case "nav-practice":
        navigateTo("practice");
        break;
      case "nav-progress":
        navigateTo("progress");
        break;
      case "open-progress":
        openProgress();
        break;
      case "exit-progress":
        if (history.state && history.state.screen === "progress") history.back();
        else goHome();
        break;
      case "open-practice":
        openPractice();
        break;
      case "open-task":
        openTask(target.dataset.task);
        break;
      case "exit-practice":
        if (history.state && history.state.screen === "practice") history.back();
        else goHome();
        break;
      case "exit-task":
        if (history.state && history.state.screen === "task") history.back();
        else {
          state.screen = "practice";
          render();
        }
        break;
      case "check-task":
        runTaskCheck();
        break;
      case "show-solution": {
        const task = taskById(state.practiceId);
        const editor = app.querySelector(".code-editor");
        if (task && editor && task.solution) {
          editor.value = task.solution;
          saveTaskCode(task.id, task.solution);
          renderTaskResult("");
          toast("Решение вставлено — разберись, как оно работает");
        }
        break;
      }
      case "reset-progress": {
        const confirmed = window.confirm("Сбросить весь прогресс и статистику? Это действие необратимо.");
        if (confirmed) {
          clearAll();
          markReset();
          state.screen = "home";
          render();

          /* сразу затираем облако, иначе при следующем запуске merge вернёт старый прогресс */
          if (isTelegram()) {
            setCloudBadge("saving", "Сброс… синхронизация");
            scheduleSave(
              () => snapshot(),
              (error) => {
                if (error) {
                  setCloudBadge("error", "Сброс сохранён локально — облако обновится позже");
                  return;
                }
                setCloudBadge("synced", "Прогресс сброшен и синхронизирован");
              },
              { saveDelay: 0, retryDelays: [2000, 10000] }
            );
          }
        }
        break;
      }
      case "reset-task": {
        const task = taskById(state.practiceId);
        const editor = app.querySelector(".code-editor");
        if (task && editor) {
          editor.value = task.starter;
          saveTaskCode(task.id, task.starter);
          renderTaskResult("");
        }
        break;
      }
      case "show-hint": {
        const task = taskById(state.practiceId);
        const editor = app.querySelector(".code-editor");
        if (task && editor) saveTaskCode(task.id, editor.value);
        state.hintsShown += 1;
        renderTask();
        break;
      }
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
      case "toggle-reminders":
        toggleReminders();
        break;
      case "exit":
        requestExit();
        break;
      case "home":
        goHome();
        break;
      default:
        break;
    }
  });

  let codeSaveTimer = null;
  app.addEventListener("input", (event) => {
    if (!event.target.classList || !event.target.classList.contains("code-editor")) return;
    const task = taskById(state.practiceId);
    if (!task) return;
    const value = event.target.value;
    window.clearTimeout(codeSaveTimer);
    codeSaveTimer = window.setTimeout(() => saveTaskCode(task.id, value), 300);
  });

  document.addEventListener("keydown", (event) => {
    if (isModalOpen()) {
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
    saveDraft(state);
    stopTimer();
    closeModal();
    document.body.classList.remove("is-locked");

    const target = history.state && history.state.screen;

    if (target === "progress") {
      state.screen = "progress";
      render();
      return;
    }
    if (target === "practice") {
      state.screen = "practice";
      state.practiceId = null;
      render();
      return;
    }
    if (target === "task" && state.practiceId) {
      state.screen = "task";
      render();
      return;
    }

    state.screen = "home";
    state.mode = "practice";
    state.topicId = null;
    state.queue = [];
    state.answers = [];
    render();
  });

  resetBtn.addEventListener("click", () => {
    const confirmed = window.confirm("Сбросить весь прогресс и статистику? Это действие необратимо.");
    if (!confirmed) return;
    try {
      clearAll();
    } catch (error) {
      /* ignore */
    }
    state.screen = "home";
    render();
  });

  document.querySelector('[data-action="home"]').addEventListener("click", (event) => {
    event.preventDefault();
    goHome();
  });



  const CLOUD_PATHS = {
    synced:
      '<path d="M7 17.5h9.2a3.8 3.8 0 0 0 .6-7.56A5.4 5.4 0 0 0 6.4 9.4 3.7 3.7 0 0 0 7 17.5Z"/><path d="m9.6 13.2 1.9 1.9 3.3-3.3"/>',
    saving:
      '<path d="M7 17.5h9.2a3.8 3.8 0 0 0 .6-7.56A5.4 5.4 0 0 0 6.4 9.4 3.7 3.7 0 0 0 7 17.5Z"/><path d="M9.2 13.4h.01M12 13.4h.01M14.8 13.4h.01"/>',
    error:
      '<path d="M7 17.5h9.2a3.8 3.8 0 0 0 .6-7.56A5.4 5.4 0 0 0 6.4 9.4 3.7 3.7 0 0 0 7 17.5Z"/><path d="m9.8 11.8 4.4 4.4M14.2 11.8l-4.4 4.4"/>',
  };

  const cloudIcon = (state) =>
    `<svg class="cloud-badge__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
      CLOUD_PATHS[state] || CLOUD_PATHS.synced
    }</svg>`;

  const setCloudBadge = (state, title) => {
    if (!cloudBadge) return;
    if (!state) {
      cloudBadge.hidden = true;
      return;
    }
    cloudBadge.hidden = false;
    cloudBadge.innerHTML = cloudIcon(state);
    cloudBadge.title = title;
    cloudBadge.setAttribute("aria-label", title || "Статус синхронизации");
    cloudBadge.dataset.state = state;
  };

  const setupCloud = () => {
    if (!isTelegram()) return;

    setupTelegram({ onBack: handleTelegramBack });
    setCloudBadge("syncing", "Загрузка прогресса из Telegram");

    loadCloud()
      .then((remote) => {
        /* сброс сделали на другом устройстве — оно важнее старых локальных данных */
        if (remote && shouldTakeRemoteReset(snapshot(), remote)) {
          applySnapshot(remote);
          render();
          setCloudBadge("synced", "Прогресс сброшен на другом устройстве");
          return;
        }

        /* свой сброс ещё не улетел в облако — не подтягиваем старое обратно */
        if (hasReset() && !(remote && Number(remote.resetAt) >= resetTimestamp())) {
          scheduleSave(
            () => snapshot(),
            (error) => {
              if (error) {
                setCloudBadge("error", "Сброс сохранён локально — облако обновится позже");
                return;
              }
              setCloudBadge("synced", "Прогресс сброшен и синхронизирован");
            },
            { saveDelay: 0, retryDelays: [2000, 10000] }
          );
          return;
        }

        if (remote) {
          applySnapshot(mergeSnapshots(snapshot(), remote));
          render();
        }
        setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
      })
      .catch((error) => {
        lastCloudError = error.message || String(error);
        setCloudBadge("error", `Загрузка не удалась: ${lastCloudError}`);
      });

    const onCloudResult = (error) => {
      if (error && error.status === 409) {
        lastCloudError = "";
        setCloudBadge("saving", "Облако сброшено на другом устройстве — применяю");
        loadCloud()
          .then((remote) => {
            if (remote) {
              applySnapshot(remote);
              render();
            }
            setCloudBadge("synced", "Прогресс сброшен на другом устройстве");
          })
          .catch((loadError) => {
            lastCloudError = loadError.message || String(loadError);
            setCloudBadge("error", `Не удалось применить сброс: ${lastCloudError}`);
          });
        return;
      }

      if (error) {
        lastCloudError = error.message || String(error);
        setCloudBadge("error", `Сохранение не удалось: ${lastCloudError}`);
      } else {
        lastCloudError = "";
        setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
      }
    };

    const push = () => {
      if (!hasPending()) return;
      setCloudBadge("saving", "Сохранение в Telegram…");
      scheduleSave(() => snapshot(), onCloudResult);
    };

    document.addEventListener("javaquiz:changed", () => {
      setCloudBadge("saving", "Сохранение в Telegram…");
      scheduleSave(() => snapshot(), onCloudResult);
    });

    window.addEventListener("online", () => {
      flushCloud(() => snapshot(), onCloudResult);
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushCloud(() => snapshot(), onCloudResult);
      } else {
        push();
      }
    });

    if (hasPending()) push();
  };

  const setupTheme = () => {
    initTheme();

    const button = document.getElementById("theme-btn");
    if (!button) return;

    const label = () => {
      const names = { auto: "авто", light: "светлая", dark: "тёмная" };
      button.title = `Тема: ${names[themePref()]}`;
    };

    label();
    button.addEventListener("click", () => {
      cycleTheme();
      label();
    });
  };

  const setupHeader = () => {
    let ticking = false;

    const measure = () => {
      const topbar = document.querySelector(".topbar");
      if (!topbar) return;
      document.documentElement.style.setProperty("--topbar-h", `${topbar.offsetHeight}px`);
    };

    const apply = () => {
      document.body.classList.toggle("is-compact", window.scrollY > 48);
      measure();
      ticking = false;
    };

    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(apply);
      },
      { passive: true }
    );

    window.addEventListener("resize", measure, { passive: true });
    apply();
  };

  const setupServiceWorker = () => {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((registration) => {
        registration.update().catch(() => {});
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateBar(() => worker.postMessage({ type: "SKIP_WAITING" }));
            }
          });
        });
      })
      .catch(() => {
        /* без SW сайт работает как обычно */
      });

    let reloading = false;
    let hadController = Boolean(navigator.serviceWorker.controller);

    const reload = () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) {
        /* первая установка: страница уже свежая, перезагружать не нужно */
        hadController = true;
        return;
      }
      if (reloading) return;

      /* Не рвём тест или задачу: показываем баннер, обновляемся по кнопке
         или когда пользователь сам вернётся на главную. */
      if (state.screen !== "home" || isModalOpen()) {
        showUpdateBar(reload);
        return;
      }

      reload();
    });



  };

  const REFRESH_TICK_MS = 60000;
  let dueSnapshot = dueEntries().length;

  const refreshDue = () => {
    const count = dueEntries().length;
    if (count === dueSnapshot) return;
    dueSnapshot = count;
    if (isModalOpen()) return;
    if (state.screen === "home" || state.screen === "progress") render();
  };

  window.setInterval(refreshDue, REFRESH_TICK_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshDue();
  });

  setupServiceWorker();
  setupTheme();
  setupHeader();

  state.lecture = loadLectureFilter();
  render();
  setupCloud();

  if (location.hash.startsWith("#p=")) {
    handleIncoming(location.hash.slice(3));
  }

  /* Ссылку можно вставить в адресную строку уже открытой страницы —
     это навигация внутри документа, поэтому ловим смену хэша. */
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#p=")) handleIncoming(location.hash.slice(3));
  });
})();
