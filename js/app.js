import { TOPICS } from "./data.js?v=0.151";
import { LECTURES } from "./lectures.js?v=0.151";
import { escapeHtml, shuffle } from "./util.js?v=0.151";
import {
  loadProgress,
  saveProgress,
  loadLectureFilter,
  dueEntries,
  loadPractice,
  markTasksSolved,
  loadExamBest,
  loadExplanation,
  migrateStorage,
} from "./storage.js?v=0.151";
import {
  encodeProgress,
  decodeProgress,
  mergeProgress,
} from "./share.js?v=0.151";
import { PRACTICE_TASKS } from "./practice.js?v=0.151";
import { ALL_PRACTICE_TASKS, BLOCK_TASKS, blockById } from "./practice-blocks.js?v=0.151";
import { blockState } from "./practice-state.js?v=0.151";
import {
  showModal,
  toast,
  copyText,
  clearHash,
} from "./ui.js?v=0.151";
import {
  isTelegram,
  setBackButton,
  setClosingConfirmation,
} from "./telegram.js?v=0.151";
import { getReminders, setReminders } from "./cloud.js?v=0.151";
import { renderProgress as renderProgressScreen } from "./screens/progress.js?v=0.151";
import { renderHome as renderHomeScreen } from "./screens/home.js?v=0.151";
import { renderBlock as renderBlockScreen } from "./screens/block.js?v=0.151";
import { renderLecture as renderLectureScreen } from "./screens/lecture.js?v=0.151";
import { renderSummary as renderSummaryScreen } from "./screens/summary.js?v=0.151";
import { renderQuiz as renderQuizScreen, renderResult as renderResultScreen } from "./screens/quiz.js?v=0.151";
import { createQuizFlow } from "./screens/quiz-flow.js?v=0.151";
import { setupShell } from "./app-shell.js?v=0.151";
import { createCloudSetup } from "./cloud-setup.js?v=0.151";
import { setupEvents } from "./events.js?v=0.151";
import { createTopbar } from "./topbar.js?v=0.151";
import { navigationContext } from "./navigation.js?v=0.151";
import { explanationIcon } from "./icons.js?v=0.151";
import {
  explanationProgress,
  explanationUnlockedNow,
  setExplanationPreview,
} from "./explanation-state.js?v=0.151";
import { createExplanationFlow } from "./explanation-flow.js?v=0.151";
import { createExplanationCodeFlow } from "./explanation-code-flow.js?v=0.151";
import { createExplanationPhraseFlow } from "./explanation-phrase-flow.js?v=0.151";
import { renderExplanationHub, renderExplanationSession } from "./screens/explanation.js?v=0.151";
import { renderExplanationCodeSession } from "./screens/explanation-code.js?v=0.151";
import { renderExplanationPhraseSession } from "./screens/explanation-phrase.js?v=0.151";
import {
  taskById,
  renderPractice as renderPracticeScreen,
  renderTask as renderTaskScreen,
  runTaskCheck as runTaskCheckScreen,
} from "./screens/practice.js?v=0.151";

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
    practiceBlock: null,
    returnBlock: null,
    blockFocus: null,
    previewBlock: null,
    explanationSet: null,
    explanationQueue: [],
    explanationIndex: 0,
    explanationAnswers: [],
    explanationSelected: null,
    explanationChecked: false,
    explanationSkipped: false,
    explanationFinished: false,
    explanationTab: "terms",
    explanationCodeSet: null,
    explanationCodeQueue: [],
    explanationCodeIndex: 0,
    explanationCodeAnswers: [],
    explanationCodeSelected: null,
    explanationCodeChecked: false,
    explanationCodeSkipped: false,
    explanationCodeFinished: false,
    explanationPhraseSet: null,
    explanationPhraseQueue: [],
    explanationPhraseIndex: 0,
    explanationPhraseAnswers: [],
    explanationPhraseSelected: null,
    explanationPhraseChecked: false,
    explanationPhraseSkipped: false,
    explanationPhraseFinished: false,
    explanationPhraseMode: "situations",
    explanationPhraseRevealed: false,
  };

  const LECTURE_PRACTICE_IDS = new Set(PRACTICE_TASKS.map((task) => task.id));
  const BLOCK_PRACTICE_IDS = new Set(BLOCK_TASKS.map((task) => task.id));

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
      const ids = payload.practice.map((entry) => (typeof entry === "string" ? entry : entry && entry.id));
      const lectureCount = ids.filter((id) => LECTURE_PRACTICE_IDS.has(id)).length;
      const blockCount = ids.filter((id) => BLOCK_PRACTICE_IDS.has(id)).length;
      if (lectureCount) rows.push(`Лекционная практика — решено задач: ${lectureCount}`);
      if (blockCount) rows.push(`Домашняя практика — решено задач: ${blockCount}`);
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
    const solvedTasks = ALL_PRACTICE_TASKS.filter((task) => practice[task.id]?.solved).length;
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

  const renderBlock = () => renderBlockScreen({ app, state, announce });

  /* ---------- «Разбор» ---------- */

  const renderExplanation = () => renderExplanationHub({ app, state, announce });

  const renderExplanationSessionScreen = () => renderExplanationSession({ app, state, announce });

  const renderExplanationCodeSessionScreen = () => renderExplanationCodeSession({ app, state, announce });

  const renderExplanationPhraseSessionScreen = () => renderExplanationPhraseSession({ app, state, announce });

  const runTaskCheck = () => runTaskCheckScreen({ app, state, announce });

  /* explanation — полноценная вкладка дока; explanation-session — без дока. */
  const NAV_SCREENS = ["home", "practice", "progress", "explanation"];

  const resetExplanationCodeSession = () => {
    state.explanationCodeSet = null;
    state.explanationCodeQueue = [];
    state.explanationCodeIndex = 0;
    state.explanationCodeAnswers = [];
    state.explanationCodeSelected = null;
    state.explanationCodeChecked = false;
    state.explanationCodeSkipped = false;
    state.explanationCodeFinished = false;
  };

  const resetExplanationPhraseSession = () => {
    state.explanationPhraseSet = null;
    state.explanationPhraseQueue = [];
    state.explanationPhraseIndex = 0;
    state.explanationPhraseAnswers = [];
    state.explanationPhraseSelected = null;
    state.explanationPhraseChecked = false;
    state.explanationPhraseSkipped = false;
    state.explanationPhraseFinished = false;
    state.explanationPhraseRevealed = false;
  };

  const resetExplanationState = () => {
    state.explanationSet = null;
    state.explanationQueue = [];
    state.explanationIndex = 0;
    state.explanationAnswers = [];
    state.explanationSelected = null;
    state.explanationChecked = false;
    state.explanationSkipped = false;
    state.explanationFinished = false;
    state.explanationTab = "terms";
    resetExplanationCodeSession();
    resetExplanationPhraseSession();
  };

  const resetBlockState = () => {
    state.practiceBlock = null;
    state.returnBlock = null;
    state.blockFocus = null;
  };

  const navigateTo = (screen) => {
    if (state.screen === screen) return;

    const previous = history.state && history.state.screen;
    const method = NAV_SCREENS.includes(previous) ? "replaceState" : "pushState";

    state.screen = screen;
    state.practiceId = null;
    state.returnLecture = null;
    state.practiceLecture = null;
    resetBlockState();
    resetExplanationState();
    if (screen === "home") state.hintsShown = 0;
    history[method](
      screen === "explanation"
        ? {
            screen,
            tab: state.explanationTab,
            phraseMode: state.explanationPhraseMode,
          }
        : { screen },
      ""
    );
    render();
  };

  const openPractice = () => {
    state.screen = "practice";
    state.practiceLecture = null;
    state.returnLecture = null;
    resetBlockState();
    history.pushState({ screen: "practice" }, "");
    render();
  };

  const openLecturePractice = (lectureId) => {
    state.screen = "practice";
    state.practiceLecture = Number(lectureId);
    state.returnLecture = null;
    resetBlockState();
    history.pushState({ screen: "practice", lecture: Number(lectureId) }, "");
    render();
  };

  const openLecture = (id) => {
    state.screen = "lecture";
    state.practiceLecture = null;
    state.returnLecture = null;
    resetBlockState();
    state.lectureId = Number(id);
    history.pushState({ screen: "lecture", lecture: Number(id) }, "");
    render();
  };

  const openSummary = (id) => {
    state.screen = "summary";
    state.returnLecture = null;
    resetBlockState();
    state.lectureId = Number(id);
    history.pushState({ screen: "summary", lecture: Number(id) }, "");
    render();
  };

  const openPracticeBlock = (id, focus = null) => {
    const block = blockById(id) || blockById("first-practice");
    if (!block) return;
    state.screen = "block";
    state.practiceBlock = block.id;
    state.practiceId = null;
    state.returnLecture = null;
    state.returnBlock = null;
    state.practiceLecture = null;
    state.blockFocus = focus || null;
    state.hintsShown = 0;
    history.pushState({ screen: "block", block: block.id, focus: focus || null }, "");
    render();
  };

  /* blockId передаётся только из строк блока: у лекционных задач его нет,
     поэтому returnBlock не появляется и шапка/back остаются прежними. */
  const openTask = (id, lectureId = null, blockId = null) => {
    const block = blockId ? blockById(blockId) : null;
    if (block && state.previewBlock !== block.id && !blockState(block.id).unlocked) {
      openPracticeBlock(block.id);
      return;
    }
    state.screen = "task";
    state.practiceId = id;
    state.hintsShown = 0;
    state.returnLecture = lectureId === null || lectureId === undefined ? null : Number(lectureId);
    state.practiceBlock = block ? block.id : null;
    state.returnBlock = block ? block.id : null;
    state.blockFocus = null;
    history.pushState(
      {
        screen: "task",
        task: id,
        returnLecture: state.returnLecture,
        returnBlock: state.returnBlock,
        practiceLecture: state.practiceLecture,
      },
      ""
    );
    render();
  };

  const goHome = () => {
    const target = history.state && history.state.screen;

    /* из сессии «Разбора» — в хаб, из хаба — на главную (как у верхних вкладок) */
    if (target === "explanation-phrase-session") {
      resetExplanationState();
      state.screen = "explanation";
      state.explanationTab = "phrases";
      history.replaceState(
        { screen: "explanation", tab: "phrases", phraseMode: state.explanationPhraseMode },
        ""
      );
      render();
      return;
    }
    if (target === "explanation-code-session") {
      resetExplanationState();
      state.screen = "explanation";
      state.explanationTab = "code";
      history.replaceState({ screen: "explanation", tab: "code" }, "");
      render();
      return;
    }
    if (target === "explanation-session") {
      resetExplanationState();
      state.screen = "explanation";
      history.replaceState({ screen: "explanation", tab: state.explanationTab }, "");
      render();
      return;
    }
    if (target === "explanation") {
      resetExplanationState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }

    if (target === "quiz") {
      history.back();
      return;
    }
    if (
      target === "practice" ||
      target === "task" ||
      target === "progress" ||
      target === "lecture" ||
      target === "block"
    ) {
      state.screen = "home";
      state.practiceId = null;
      state.returnLecture = null;
      state.practiceLecture = null;
      resetBlockState();
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }

    state.screen = "home";
    state.practiceId = null;
    resetBlockState();
    render();
  };

  /* ---------- Переходы ---------- */

  /* Четвёртая вкладка не лежит в index.html: до экзамена лекции 4 её нет в
     DOM (не hidden). Вставка/удаление идемпотентны, поэтому сброс прогресса и
     облачный reset убирают вкладку на ближайшем рендере. */
  const explanationNavItem = () => `
    <button type="button" class="app-nav__item" data-action="nav-explanation">
      ${explanationIcon(18)}
      <span class="app-nav__label"><span class="app-nav__text">Разбор</span><span class="app-nav__new" hidden><span class="app-nav__dot" aria-hidden="true"></span><span class="sr-only">новое</span></span></span>
    </button>`;

  const renderNav = () => {
    if (!appNav) return;

    const unlocked = explanationUnlockedNow();
    const existing = appNav.querySelector('[data-action="nav-explanation"]');
    if (unlocked && !existing) appNav.insertAdjacentHTML("beforeend", explanationNavItem());
    else if (!unlocked && existing) existing.remove();

    const visible = NAV_SCREENS.includes(state.screen);
    appNav.hidden = !visible;
    if (!visible) return;

    const marker = appNav.querySelector('[data-action="nav-explanation"] .app-nav__new');
    if (marker) {
      /* «новое» выводится из нового ключа, отдельного storage-флага нет. */
      const progress = explanationProgress(loadExplanation());
      marker.hidden = !(progress.overall === 0 && !progress.lastSetId);
    }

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
        resetBlockState();
        render();
      }
    },
    block: () => goHome(),
    "explanation-session": () => explanationFlow.backToHub(),
    "explanation-code-session": () => explanationCodeFlow.backToHub(),
    "explanation-phrase-session": () => explanationPhraseFlow.backToHub(),
    "task-block": () => {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "block";
        state.practiceBlock = state.returnBlock;
        state.returnBlock = null;
        state.practiceId = null;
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
    /* guard: «Разбор» и сессия закрываются вместе с гейтом (сброс, история). */
    if (
      (state.screen === "explanation" ||
        state.screen === "explanation-session" ||
        state.screen === "explanation-code-session" ||
        state.screen === "explanation-phrase-session") &&
      !explanationUnlockedNow()
    ) {
      resetExplanationState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
    }

    renderNav();
    if (state.screen === "home") renderHome();
    else if (state.screen === "lecture") renderLecture();
    else if (state.screen === "summary") renderSummary();
    else if (state.screen === "quiz") renderQuiz();
    else if (state.screen === "progress") renderProgress();
    else if (state.screen === "practice") renderPractice();
    else if (state.screen === "block") renderBlock();
    else if (state.screen === "explanation") renderExplanation();
    else if (state.screen === "explanation-session") renderExplanationSessionScreen();
    else if (state.screen === "explanation-code-session") renderExplanationCodeSessionScreen();
    else if (state.screen === "explanation-phrase-session") renderExplanationPhraseSessionScreen();
    else if (state.screen === "task") {
      /* guard: задача закрытого блока не открывается через историю/состояние */
      const block = state.practiceBlock ? blockById(state.practiceBlock) : null;
      if (block && state.previewBlock !== block.id && !blockState(block.id).unlocked) {
        state.screen = "block";
        state.practiceBlock = block.id;
        state.practiceId = null;
        state.returnBlock = null;
        state.returnLecture = null;
        history.replaceState({ screen: "block", block: block.id }, "");
        renderBlock();
      } else {
        renderTask();
      }
    }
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

  const explanationFlow = createExplanationFlow({
    state,
    render,
    announce,
  });

  const {
    showHub: showExplanationHub,
    startSession: startExplanationSession,
    selectOption: selectExplanationOption,
    checkAnswer: checkExplanationAnswer,
    skip: skipExplanation,
    next: nextExplanation,
    retry: retryExplanation,
    nextSet: nextExplanationSet,
    backToHub: backToExplanationHub,
  } = explanationFlow;

  const explanationCodeFlow = createExplanationCodeFlow({
    state,
    render,
    announce,
  });

  const {
    startSession: startExplanationCodeSession,
    selectOption: selectExplanationCodeOption,
    checkAnswer: checkExplanationCodeAnswer,
    skip: skipExplanationCode,
    next: nextExplanationCode,
    retry: retryExplanationCode,
    nextSet: nextExplanationCodeSet,
    backToHub: backToExplanationCodeHub,
  } = explanationCodeFlow;

  const explanationPhraseFlow = createExplanationPhraseFlow({
    state,
    render,
    announce,
  });

  const {
    setMode: setExplanationPhraseModeFlow,
    startSession: startExplanationPhraseSession,
    selectOption: selectExplanationPhraseOption,
    checkAnswer: checkExplanationPhraseAnswer,
    revealCard: revealExplanationPhraseCard,
    cardKnown: knownExplanationPhraseCard,
    cardAgain: againExplanationPhraseCard,
    skip: skipExplanationPhrase,
    next: nextExplanationPhrase,
    retry: retryExplanationPhrase,
    nextSet: nextExplanationPhraseSet,
    backToHub: backToExplanationPhraseHub,
  } = explanationPhraseFlow;

  /* Точка входа с главной кладёт запись в историю, чтобы системный back
     вернул на главную; верхняя вкладка использует обычный контракт
     navigateTo (replace на nav-экране). */
  const openExplanation = () => {
    state.explanationTab = "terms";
    showExplanationHub({ push: true });
    if (state.screen === "explanation") {
      history.replaceState({ screen: "explanation", tab: state.explanationTab }, "");
    }
  };

  const openExplanationSet = (setId) => startExplanationSession(setId);

  const openExplanationAll = () => startExplanationSession("all");

  const openExplanationCodeSet = (setId) => startExplanationCodeSession(setId);

  const openExplanationPhraseSet = (setId) =>
    startExplanationPhraseSession(setId, state.explanationPhraseMode);

  /* Переключение вкладок хаба: только replaceState, без новой записи истории. */
  const setExplanationTab = (tab) => {
    if (state.screen !== "explanation") return;
    const value = tab === "code" ? "code" : tab === "phrases" ? "phrases" : "terms";
    if (value === state.explanationTab) return;
    state.explanationTab = value;
    history.replaceState(
      {
        screen: "explanation",
        tab: value,
        phraseMode: state.explanationPhraseMode,
      },
      ""
    );
    render();
  };

  /* Переключение режима «Фраз»: только память и replaceState. Прогресс
     и записи истории не трогаются. */
  const setExplanationPhraseMode = (mode) => setExplanationPhraseModeFlow(mode);

  /* popstate/reload-ветка: экран восстанавливается по history.state,
     очередь сессии строится заново — незаконченная сессия ничего не блокирует. */
  const restoreExplanation = (screen, historyState) => {
    if (!explanationUnlockedNow()) {
      resetExplanationState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    if (screen === "explanation-code-session") {
      startExplanationCodeSession(historyState && historyState.set ? historyState.set : null);
      return;
    }
    if (screen === "explanation-phrase-session") {
      startExplanationPhraseSession(
        historyState && historyState.set ? historyState.set : null,
        historyState && historyState.mode ? historyState.mode : "situations"
      );
      return;
    }
    if (screen === "explanation-session") {
      startExplanationSession(historyState && historyState.set ? historyState.set : null);
      return;
    }
    resetExplanationState();
    state.explanationTab =
      historyState && historyState.tab === "code"
        ? "code"
        : historyState && historyState.tab === "phrases"
          ? "phrases"
          : "terms";
    state.explanationPhraseMode =
      historyState && historyState.phraseMode === "cards"
        ? "cards"
        : historyState && historyState.phraseMode === "warmup"
          ? "warmup"
          : "situations";
    state.screen = "explanation";
    render();
  };

  /* Telegram BackButton: сессия → хаб, хаб → главная, приложение не закрываем. */
  const handleShellBack = () => {
    if (state.screen === "explanation-phrase-session") {
      backToExplanationPhraseHub();
      return;
    }
    if (state.screen === "explanation-code-session") {
      backToExplanationCodeHub();
      return;
    }
    if (state.screen === "explanation-session") {
      backToExplanationHub();
      return;
    }
    if (state.screen === "explanation") {
      goHome();
      return;
    }
    handleTelegramBack();
  };

  /* ---------- События ---------- */

  const cloudSetup = createCloudSetup({
    cloudBadge,
    isTelegram,
    onBack: handleShellBack,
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
    openPracticeBlock,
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
    openExplanation,
    openExplanationSet,
    openExplanationAll,
    setExplanationTab,
    openExplanationCodeSet,
    selectExplanationOption,
    checkExplanationAnswer,
    skipExplanation,
    nextExplanation,
    retryExplanation,
    nextExplanationSet,
    backToExplanationHub,
    selectExplanationCodeOption,
    checkExplanationCodeAnswer,
    skipExplanationCode,
    nextExplanationCode,
    retryExplanationCode,
    nextExplanationCodeSet,
    backToExplanationCodeHub,
    openExplanationPhraseSet,
    setExplanationPhraseMode,
    selectExplanationPhraseOption,
    checkExplanationPhraseAnswer,
    revealExplanationPhraseCard,
    knownExplanationPhraseCard,
    againExplanationPhraseCard,
    skipExplanationPhrase,
    nextExplanationPhrase,
    retryExplanationPhrase,
    nextExplanationPhraseSet,
    backToExplanationPhraseHub,
    restoreExplanation,
  });

  try {
    const preview = new URLSearchParams(location.search).get("preview");
    if (preview && blockById(preview)) {
      state.previewBlock = preview;
      state.screen = "block";
      state.practiceBlock = preview;
      history.replaceState({ screen: "block", block: preview }, "");
    } else if (preview === "razbor" || preview === "code" || preview === "phrases") {
      setExplanationPreview(true);
      state.screen = "explanation";
      state.explanationTab = preview === "code" ? "code" : preview === "phrases" ? "phrases" : "terms";
      state.explanationPhraseMode = "situations";
      history.replaceState(
        { screen: "explanation", tab: state.explanationTab, phraseMode: state.explanationPhraseMode },
        ""
      );
    }
  } catch (error) {
    /* некорректный query — обычный запуск */
  }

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
