import { TOPICS } from "./data.js?v=0.135";
import { LECTURES } from "./lectures.js?v=0.135";
import { escapeHtml, shuffle } from "./util.js?v=0.135";
import {
  loadProgress,
  saveProgress,
  loadLectureFilter,
  dueEntries,
  loadPractice,
  markTasksSolved,
  migrateStorage,
} from "./storage.js?v=0.135";
import {
  encodeProgress,
  decodeProgress,
  mergeProgress,
} from "./share.js?v=0.135";
import { PRACTICE_TASKS } from "./practice.js?v=0.135";
import {
  showModal,
  toast,
  copyText,
  clearHash,
} from "./ui.js?v=0.135";
import {
  isTelegram,
  setBackButton,
  setClosingConfirmation,
} from "./telegram.js?v=0.135";
import { getReminders, setReminders } from "./cloud.js?v=0.135";
import { renderProgress as renderProgressScreen } from "./screens/progress.js?v=0.135";
import { renderHome as renderHomeScreen } from "./screens/home.js?v=0.135";
import { renderLecture as renderLectureScreen } from "./screens/lecture.js?v=0.135";
import { renderSummary as renderSummaryScreen } from "./screens/summary.js?v=0.135";
import { renderQuiz as renderQuizScreen, renderResult as renderResultScreen } from "./screens/quiz.js?v=0.135";
import { createQuizFlow } from "./screens/quiz-flow.js?v=0.135";
import { setupShell } from "./app-shell.js?v=0.135";
import { createCloudSetup } from "./cloud-setup.js?v=0.135";
import { setupEvents } from "./events.js?v=0.135";
import { createTopbar } from "./topbar.js?v=0.135";
import { navigationContext } from "./navigation.js?v=0.135";
import {
  taskById,
  renderPractice as renderPracticeScreen,
  renderTask as renderTaskScreen,
  runTaskCheck as runTaskCheckScreen,
} from "./screens/practice.js?v=0.135";

(() => {
  "use strict";

  const EXAM_SIZE = 20;
  const EXAM_MINUTES = 20;
  const REVIEW_LIMIT = 20;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  const app = document.getElementById("app");
  const topbar = document.querySelector(".topbar");
  const topbarBack = document.getElementById("topbar-back");
  const topbarBackLabel = document.querySelector(".topbar__back-label");
  const topbarUi = createTopbar({ root: topbar, back: topbarBack, label: topbarBackLabel });
  const totalPill = document.getElementById("total-pill");
  const resetBtn = document.getElementById("reset-btn");
  const appNav = document.getElementById("app-nav");
  const cloudBadge = document.getElementById("cloud-badge");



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
    lectureId: null,
    examLecture: null,
    quizLecture: null,
    practiceLecture: null,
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

  const renderHome = () => renderHomeScreen({ app, totalPill });

  const renderLecture = () => renderLectureScreen({ app, state });

  const renderSummary = () => renderSummaryScreen({ app, state });

  /* ---------- Экран вопроса ---------- */

  const renderQuiz = () => renderQuizScreen({ app, state });

  const renderResult = () => renderResultScreen({ app, state });



  /* ---------- Мой прогресс ---------- */

  const renderProgress = () =>
    renderProgressScreen({
      app,
      telegram: isTelegram(),
      lastCloudError: cloudSetup.getLastCloudError(),
      onRendered: updateReminders,
    });

  /* ---------- Практика кода ---------- */

  const renderPractice = () => renderPracticeScreen({ app, state, announce });

  const renderTask = () => renderTaskScreen({ app, state, announce });

  const runTaskCheck = () => runTaskCheckScreen({ app, state, announce });

  const NAV_SCREENS = ["home", "practice", "progress"];

  const navigateTo = (screen) => {
    if (state.screen === screen) return;

    const previous = history.state && history.state.screen;
    const method = NAV_SCREENS.includes(previous) ? "replaceState" : "pushState";

    state.screen = screen;
    state.practiceId = null;
    state.returnLecture = null;
    state.practiceLecture = null;
    if (screen === "home") state.hintsShown = 0;
    history[method]({ screen }, "");
    render();
  };

  const openPractice = () => {
    state.screen = "practice";
    state.practiceLecture = null;
    state.returnLecture = null;
    history.pushState({ screen: "practice" }, "");
    render();
  };

  const openLecturePractice = (lectureId) => {
    state.screen = "practice";
    state.practiceLecture = Number(lectureId);
    state.returnLecture = null;
    history.pushState({ screen: "practice", lecture: Number(lectureId) }, "");
    render();
  };

  const openLecture = (id) => {
    state.screen = "lecture";
    state.practiceLecture = null;
    state.returnLecture = null;
    state.lectureId = Number(id);
    history.pushState({ screen: "lecture", lecture: Number(id) }, "");
    render();
  };

  const openSummary = (id) => {
    state.screen = "summary";
    state.returnLecture = null;
    state.lectureId = Number(id);
    history.pushState({ screen: "summary", lecture: Number(id) }, "");
    render();
  };

  const openTask = (id, lectureId = null) => {
    state.screen = "task";
    state.practiceId = id;
    state.hintsShown = 0;
    state.returnLecture = lectureId === null || lectureId === undefined ? null : Number(lectureId);
    history.pushState({ screen: "task", returnLecture: state.returnLecture }, "");
    render();
  };

  const goHome = () => {
    const target = history.state && history.state.screen;

    if (target === "quiz") {
      history.back();
      return;
    }
    if (target === "practice" || target === "task" || target === "progress" || target === "lecture") {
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

  const topbarActions = {
    lecture: () => goHome(),
    summary: () => {
      if (history.state && history.state.screen === "summary") history.back();
      else {
        state.screen = "lecture";
        render();
      }
    },
    "task-lecture": () => {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "lecture";
        state.lectureId = state.returnLecture;
        state.returnLecture = null;
        render();
      }
    },
    quiz: () => requestExit(),
    result: () => requestExit(),
    "practice-lecture": () => {
      if (history.state && history.state.screen === "practice") history.back();
      else {
        state.screen = "lecture";
        state.lectureId = state.practiceLecture;
        state.practiceLecture = null;
        render();
      }
    },
    "task-practice": () => {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "practice";
        state.returnLecture = null;
        render();
      }
    },
  };

  const syncTopbar = () => {
    const context = navigationContext(state);
    if (!context) {
      topbarUi.clear();
      return;
    }
    topbarUi.set({
      text: context.text,
      aria: context.aria,
      action: topbarActions[context.kind],
    });
  };

  let lastScreen = "home";

  const render = () => {
    renderNav();
    if (state.screen === "home") renderHome();
    else if (state.screen === "lecture") renderLecture();
    else if (state.screen === "summary") renderSummary();
    else if (state.screen === "quiz") renderQuiz();
    else if (state.screen === "progress") renderProgress();
    else if (state.screen === "practice") renderPractice();
    else if (state.screen === "task") renderTask();
    else renderResult();

    syncTelegramChrome();
    syncTopbar();

    if (state.screen !== lastScreen) {
      lastScreen = state.screen;
      window.scrollTo(0, 0);
    }
  };

  const quizFlow = createQuizFlow({
    state,
    render,
    renderQuiz,
    announce,
    goHome,
    buildQueue,
    buildReviewQueue,
    EXAM_SIZE,
    EXAM_MINUTES,
  });

  const {
    stopTimer,
    examScope,
    startQuiz,
    startExam,
    startReview,
    resumeDraft,
    exitToHome,
    handleTelegramBack,
    requestExit,
    selectOption,
    checkAnswer,
    nextQuestion,
    finishQuiz,
    retryMistakes,
  } = quizFlow;

  /* ---------- События ---------- */

  const cloudSetup = createCloudSetup({
    cloudBadge,
    isTelegram,
    onBack: handleTelegramBack,
    render,
  });

  const { setupCloud, setCloudBadge } = cloudSetup;

  setupEvents({
    state,
    app,
    render,
    renderHome,
    navigateTo,
    openLecture,
    openSummary,
    openPractice,
    openLecturePractice,
    openTask,
    goHome,
    startQuiz,
    startExam,
    startReview,
    resumeDraft,
    requestExit,
    selectOption,
    checkAnswer,
    nextQuestion,
    retryMistakes,
    runTaskCheck,
    taskById,
    stopTimer,
    resetBtn,
    shareLink,
    toggleReminders,
    setCloudBadge,
  });

  migrateStorage();
  setupShell({ state, render });

  state.lecture = loadLectureFilter();
  render();
  setupCloud();

  if (location.hash.startsWith("#p=")) {
    handleIncoming(location.hash.slice(3));
  }

  const startView = (() => {
    try {
      const fromQuery = new URLSearchParams(location.search).get("start");
      if (fromQuery) return fromQuery;
      const telegram = window.Telegram && window.Telegram.WebApp;
      return (telegram && telegram.initDataUnsafe && telegram.initDataUnsafe.start_param) || "";
    } catch (error) {
      return "";
    }
  })();

  if (startView === "review") {
    startReview();
  } else if (startView === "progress") {
    navigateTo("progress");
  }

  /* Ссылку можно вставить в адресную строку уже открытой страницы —
     это навигация внутри документа, поэтому ловим смену хэша. */
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#p=")) handleIncoming(location.hash.slice(3));
  });
})();
