import { TOPICS } from "./data.js?v=0.309";
import { startPerf, markAppReady } from "./perf.js?v=0.309";
import {
  initSplash,
  appReady as splashAppReady,
  tStable as splashTStable,
} from "./splash.js?v=0.309";
import { LECTURES } from "./lectures.js?v=0.309";
import { escapeHtml, shuffle } from "./util.js?v=0.309";
import {
  loadProgress,
  saveProgress,
  loadLectureFilter,
  dueEntries,
  loadPractice,
  markTasksSolved,
  savePracticeLast,
  loadExamBest,
  loadExplanation,
  loadPlan,
  markSeriesDayNotified,
  migrateStorage,
  storageProbe,
} from "./storage.js?v=0.309";
import {
  encodeProgress,
  decodeProgress,
  mergeProgress,
} from "./share.js?v=0.309";
import { PRACTICE_TASKS } from "./practice.js?v=0.309";
import { ALL_PRACTICE_TASKS, BLOCK_TASKS, blockById } from "./practice-blocks.js?v=0.309";
import { blockState, resetTaskAssist } from "./practice-state.js?v=0.309";
import { lectureState, practiceForLecture } from "./lecture-state.js?v=0.309";
import { THEORY } from "./theory-cards.js?v=0.309";
import { topicsByLecture } from "./course-graph.js?v=0.309";
import {
  buildTheorySession,
  newTheoryAttempt,
  pickTheoryAnswer,
  applyTheoryVerdict,
  theoryAttemptRecord,
  theoryStats,
  allTheoryCardsDone
} from "./theory-state.js?v=0.309";
import { mechanicFor, isUsableCheck } from "./theory-mechanics.js?v=0.309";
import { loadTheory, recordTheoryCard, ensureLectureRead } from "./storage.js?v=0.309";
import {
  showModal,
  toast,
  copyText,
  clearHash,
  isModalOpen,
  closeModal,
} from "./ui.js?v=0.309";
import {
  isTelegram,
  setBackButton,
  setClosingConfirmation,
  getFullscreenState,
  isFullscreen,
  isFullscreenSupported,
  requestFullscreen,
} from "./telegram.js?v=0.309";
import {
  chromeMetrics,
  entryVisible,
  h2Active,
  isCompactScreen,
  isBrandlineScreen,
  isBareScreen,
} from "./h2.js?v=0.309";
import { getReminders, setReminders, readRemindCache } from "./cloud.js?v=0.309";
import { renderProgress as renderProgressScreen, toggleLessonGroup, resetLessonGroups } from "./screens/progress.js?v=0.309";
import { renderHome as renderHomeScreen } from "./screens/home.js?v=0.309";
import { renderPlan as renderPlanScreen, openRepeatChoice } from "./screens/plan.js?v=0.309";
import { renderBlock as renderBlockScreen } from "./screens/block.js?v=0.309";
import { renderLecture as renderLectureScreen, showLectureLockSheet } from "./screens/lecture.js?v=0.309";
import { renderSummary as renderSummaryScreen } from "./screens/summary.js?v=0.309";
import { renderTheory as renderTheoryScreen } from "./screens/theory.js?v=0.309";
import { renderQuiz as renderQuizScreen, renderResult as renderResultScreen } from "./screens/quiz.js?v=0.309";
import { createQuizFlow } from "./screens/quiz-flow.js?v=0.309";
import { setupShell } from "./app-shell.js?v=0.309";
import { createCloudSetup } from "./cloud-setup.js?v=0.309";
import { setupEvents } from "./events.js?v=0.309";
import { NAV_SCREENS, isExplanationScreen as IS_EXPLANATION_SCREEN, SCREEN_REGISTRY } from "./screen-registry.js?v=0.309";
import { createTopbar } from "./topbar.js?v=0.309";
import {
  canOpenPracticeTask,
  navigationContext,
  practiceEntryMethod,
  practiceHistoryContext,
  practiceHistoryEntry,
  practiceParentFor,
} from "./navigation.js?v=0.309";
import { explanationIcon } from "./icons.js?v=0.309";
import {
  dailyView,
  isPlanComplete,
  nextPendingItem,
  planCardModel,
  planCodeSetId,
  planItemQuestion,
  planTotals,
} from "./daily-plan-service.js?v=0.309";
import { planFinalModel, planRunModel } from "./plan-run.js?v=0.309";
import { explanationSrsQuestion } from "./explanation-srs-state.js?v=0.309";
import { leftovers, repeatTarget } from "./repeat-choice.js?v=0.309";
import { levelProgress, xpFrom, xpInputs } from "./xp.js?v=0.309";
import {
  explanationProgress,
  explanationUnlockedNow,
  setExplanationPreview,
} from "./explanation-state.js?v=0.309";
import { normalizeExplanationSection } from "./explanation-hub.js?v=0.309";
import { normalizeExplanationPhraseMode } from "./explanation-phrase-state.js?v=0.309";
import { createExplanationFlow } from "./explanation-flow.js?v=0.309";
import { createExplanationCodeFlow } from "./explanation-code-flow.js?v=0.309";
import { createExplanationPhraseFlow } from "./explanation-phrase-flow.js?v=0.309";
import { createExplanationMixedFlow } from "./explanation-mixed-flow.js?v=0.309";
import { createExplanationSrsFlow } from "./explanation-srs-flow.js?v=0.309";
import {
  renderExplanationHub,
  renderExplanationSection,
  renderExplanationSession,
} from "./screens/explanation.js?v=0.309";
import { renderExplanationCodeSession } from "./screens/explanation-code.js?v=0.309";
import { renderExplanationPhraseSession } from "./screens/explanation-phrase.js?v=0.309";
import { renderExplanationMixedSession } from "./screens/explanation-mixed.js?v=0.309";
import { renderExplanationSrsSession } from "./screens/explanation-srs.js?v=0.309";
import {
  taskById,
  capturePracticeReturn,
  renderPractice as renderPracticeScreen,
  renderTask as renderTaskScreen,
  restorePracticeReturn,
  collapseTaskEditor,
  flushTaskDraft,
  destroyTaskEditor,
  runTaskCheck as runTaskCheckScreen,
} from "./screens/practice.js?v=0.309";

(() => {
  "use strict";

  if (document.documentElement.dataset.access === "denied") return;

  startPerf();

  const EXAM_SIZE = 20;
  const EXAM_MINUTES = 20;
  const REVIEW_LIMIT = 20;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  const app = document.getElementById("app");
  const topbar = document.querySelector(".topbar");
  const topbarBack = document.getElementById("topbar-back");
  const topbarBackLabel = document.querySelector(".topbar__back-label");
  const topbarTitle = document.getElementById("topbar-title");
  const topbarCondition = document.getElementById("topbar-condition");
  const topbarRight = document.querySelector(".topbar__right");
  const topbarEntry = document.getElementById("topbar-entry");
  const h2Compact = document.getElementById("h2-compact");
  const h2CompactBack = document.getElementById("h2-compact-back");
  const h2CompactTitle = document.getElementById("h2-compact-title");
  const h2CompactCondition = document.getElementById("h2-compact-condition");
  const topbarUi = createTopbar({ root: topbar, back: topbarBack, label: topbarBackLabel });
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
    lectureScrollY: null,
    /* #126: сессия теории; карточки не пишут историю, позиция — в state. */
    theoryLectureId: null,
    theoryQueue: [],
    theoryIndex: 0,
    theoryMode: "session",
    theoryReturnTo: null,
    theoryFinished: false,
    theoryAttempt: null,
    examLecture: null,
    quizLecture: null,
    practiceLecture: null,
    practiceFilter: "all",
    practiceParent: null,
    practiceScrollY: null,
    practiceReturn: null,
    practiceId: null,
    assistTaskId: null,
    hintsShown: 0,
    solutionShown: false,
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
    explanationSection: null,
    explanationCodeSet: null,
    explanationCodeVariant: null,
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
    explanationMixedQueue: [],
    explanationMixedIndex: 0,
    explanationMixedAnswers: [],
    explanationMixedSelected: null,
    explanationMixedChecked: false,
    explanationMixedSkipped: false,
    explanationMixedFinished: false,
    explanationMixedDone: 0,
    explanationSrsQueue: [],
    explanationSrsIndex: 0,
    explanationSrsAnswers: [],
    explanationSrsSelected: null,
    explanationSrsChecked: false,
    explanationSrsSkipped: false,
    explanationSrsFinished: false,
    explanationSrsReturnTo: null,
    explanationCodeReturnTo: null,
    /* #47/#128: день план-сессии фиксируется при старте; обычные сессии — null.
       planRun — шапка текущего пункта (N/M, тип, сегменты), planFinal —
       план старого дня для rollover-итога. */
    planSessionDay: null,
    planRun: null,
    planFinal: null,
    planFinalRollover: false,
    returnTo: null,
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
    (lectureId === null ? TOPICS : topicsByLecture(lectureId)).forEach((topic) => {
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

  const REMIND_ENABLED_LABEL = "Напоминания включены — выключить";
  const REMIND_DISABLED_LABEL = "Включить напоминания";

  const renderReminderButton = (button, settings, stale = false) => {
    button.dataset.enabled = settings.enabled ? "1" : "0";
    button.setAttribute("aria-pressed", String(settings.enabled));
    if (stale) {
      button.textContent = settings.enabled
        ? "Напоминания включены · повторить"
        : "Включить напоминания · повторить";
    } else {
      button.textContent = settings.enabled ? REMIND_ENABLED_LABEL : REMIND_DISABLED_LABEL;
    }
    button.dataset.retry = stale ? "1" : "0";
    button.disabled = false;
  };

  const showReminderRetry = (button, settings) => {
    if (settings) renderReminderButton(button, settings, true);
    else {
      button.removeAttribute("aria-pressed");
      button.dataset.retry = "1";
      button.textContent = "Повторить напоминания";
      button.disabled = false;
    }
  };

  const updateReminders = async (force = false) => {
    const button = app.querySelector('[data-action="toggle-reminders"]');
    if (!button || !isTelegram()) return;

    /* Последнее успешное состояние показываем сразу — оно известно даже
       без сети. Свежий кэш (<30 с) отдаётся без запроса. */
    const cached = readRemindCache();
    if (cached) renderReminderButton(button, cached);

    try {
      const settings = await getReminders({ useCache: !force });
      renderReminderButton(button, settings);
    } catch (error) {
      /* Не хороним кнопку: показываем последнее известное состояние и
         даём повторить, вместо «Напоминания недоступны». */
      showReminderRetry(button, (error && error.cached) || cached);
    }
  };

  const toggleReminders = async () => {
    const button = app.querySelector('[data-action="toggle-reminders"]');
    if (!button) return;
    if (button.dataset.retry === "1") {
      button.disabled = true;
      button.textContent = "Проверяю…";
      await updateReminders(true);
      return;
    }

    const next = button.dataset.enabled !== "1";
    button.disabled = true;

    try {
      const settings = await setReminders(next);
      renderReminderButton(button, { enabled: settings.enabled });
      toast(settings.enabled ? "Напоминания включены" : "Напоминания выключены");
    } catch (error) {
      /* Откат к последнему известному состоянию: не оставляем кнопку
         воображающей, что настройка сохранилась. */
      showReminderRetry(button, readRemindCache());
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

  /* Прямой renderHome() из событий (фильтр лекций) не должен съесть
     theme/cloud, если они сейчас в пульте. */
  const renderHome = () => {
    restoreChromeNodes();
    renderHomeScreen({ app });
    syncH2Content();
    observeBrandline();
  };

  const renderLecture = () => renderLectureScreen({ app, state });

  const renderSummary = () => renderSummaryScreen({ app, state });

  const renderTheory = () => renderTheoryScreen({ app, state });

  /* ---------- Дневной план (#47/#128) ---------- */

  /* Локальное состояние прогона: день, шапка пункта и итог старого дня.
     Курсор не хранится — текущий пункт всегда первый pending. */
  const resetPlanRun = () => {
    state.planSessionDay = null;
    state.planRun = null;
  };

  const resetPlanFinal = () => {
    state.planFinal = null;
    state.planFinalRollover = false;
  };

  const clearPlanState = () => {
    resetPlanRun();
    resetPlanFinal();
  };

  let planStepAt = 0;

  const requestPlanExit = () => {
    if (isModalOpen()) return;
    const plan = loadPlan();
    const stats = plan ? planFinalModel(plan).stats : null;
    const saved = stats ? `Прогресс сохранён: ${stats.done} из ${stats.total}.` : "Прогресс сохранён.";
    showModal({
      sheet: true,
      grab: true,
      text: true,
      title: "Выйти из плана?",
      body: `<p class="modal__text">${escapeHtml(saved)} Незакрытый пункт останется в плане.</p>`,
      actions: [
        { label: "Продолжить", variant: "secondary", onClick: closeModal },
        {
          label: "Выйти",
          variant: "primary",
          onClick: () => {
            closeModal();
            clearPlanState();
            goHome();
          },
        },
      ],
    });
  };

  /* Итог дня — единственное, что показывает route `plan` (§3.3, AC-22). */
  const openPlanFinal = () => {
    const plan = loadPlan();
    if (!plan || planTotals(plan).total === 0) {
      toast("План не собран");
      return;
    }
    if (!isPlanComplete(plan)) {
      planStart();
      return;
    }
    clearPlanState();
    const previous = history.state && history.state.screen;
    const method = previous === "plan" ? "replaceState" : "pushState";
    state.screen = "plan";
    state.practiceId = null;
    state.returnTo = null;
    history[method]({ screen: "plan", final: true, day: plan.day }, "");
    render();
  };

  /* Финал заменяет запись пункта: Back/Telegram Back с итога ведут на главную. */
  const planFinish = () => {
    const plan = loadPlan();
    if (!plan || !isPlanComplete(plan)) {
      planStart();
      return;
    }
    clearPlanState();
    state.screen = "plan";
    state.practiceId = null;
    state.returnTo = null;
    history.replaceState({ screen: "plan", final: true, day: plan.day }, "");
    render();
  };

  const startPlanSession = (item, { enter = true } = {}) => {
    if (!item) return;
    const view = dailyView();
    const plan = view.plan;
    if (!plan || planTotals(plan).total === 0) {
      toast("План не собран");
      return;
    }
    const itemId = item.id || `${item.type}:${item.ref}`;
    const run = planRunModel(plan, { enter, itemId }) || planRunModel(plan, { enter });
    if (!run) {
      planFinish();
      return;
    }

    state.planSessionDay = plan.day;
    state.planRun = run;
    resetPlanFinal();
    resetExplanationState();

    if (run.type === "term") {
      const question = explanationSrsQuestion("terms", run.item.ref);
      if (!question) {
        toast("Пункт недоступен");
        goHome();
        return;
      }
      startExplanationSrsSession({ kinds: ["terms"], queue: [question], returnTo: "plan" });
    } else if (run.type === "code") {
      const question = planItemQuestion(run.item);
      if (!question) {
        toast("Пункт недоступен");
        goHome();
        return;
      }
      startExplanationCodeSession(planCodeSetId(run.item.ref), "output", {
        queue: [question],
        returnTo: "plan",
      });
    } else {
      const [topicId, index] = String(run.item.ref).split(":");
      const question = makeRuntimeQuestion(topicId, Number(index));
      if (!question) {
        toast("Пункт недоступен");
        goHome();
        return;
      }
      startReview({ queue: [question], returnTo: "plan" });
    }

    /* Reload в середине прогона — cold start на главной (D1): помечаем
       запись истории, чтобы restoreScreen не поднял обычную сессию. */
    if (history.state && history.state.screen === state.screen) {
      history.replaceState({ ...history.state, plan: true, planDay: plan.day }, "");
    }
  };

  /* Пункт плана: тот же маршрут, что и из главной. */
  const planItem = (type, ref) => startPlanSession({ type, ref });

  const planStart = () => {
    const view = dailyView();
    if (!view.plan || planTotals(view.plan).total === 0) {
      toast("План не собран");
      if (state.screen !== "home") goHome();
      return;
    }
    const item = nextPendingItem(view.plan);
    if (!item) {
      openPlanFinal();
      return;
    }
    startPlanSession(item, { enter: true });
  };

  /* §7.1: openPlan — алиас прогона для старых вызовов/deep link. */
  const openPlan = () => planStart();

  const showRolloverSheet = (oldPlan) => {
    const stats = planFinalModel(oldPlan).stats;
    if (oldPlan) markSeriesDayNotified(oldPlan.day);
    clearPlanState();
    state.screen = "home";
    state.practiceId = null;
    state.returnTo = null;
    history.replaceState({ screen: "home" }, "");
    render();
    showModal({
      sheet: true,
      grab: true,
      text: true,
      title: "День закончился, план не закрыт",
      body: `
        <p class="modal__text">Закрыто ${stats.done} из ${stats.total}. День не засчитан, серия прервана.</p>
        <p class="modal__text">Новый план на сегодня уже собран.</p>`,
      actions: [
        {
          label: "Новый план",
          variant: "primary",
          onClick: () => {
            closeModal();
            planStart();
          },
        },
        { label: "На главную", onClick: closeModal },
      ],
    });
  };

  const showRolloverFinal = (oldPlan) => {
    resetPlanRun();
    state.planFinal = oldPlan;
    state.planFinalRollover = true;
    state.screen = "plan";
    state.practiceId = null;
    state.returnTo = null;
    history.replaceState({ screen: "plan", final: true, rollover: true, day: oldPlan.day }, "");
    render();
  };

  const handlePlanRollover = (oldPlan) => {
    if (oldPlan && isPlanComplete(oldPlan)) showRolloverFinal(oldPlan);
    else showRolloverSheet(oldPlan);
  };

  /* Шаг прогона: следующий pending или итог. Двойной тап идемпотентен. */
  const planAdvance = () => {
    if (Date.now() - planStepAt < 350) return;
    planStepAt = Date.now();

    const sessionDay = state.planSessionDay;
    const oldPlan = loadPlan();
    const view = dailyView();

    if (!sessionDay || !view.plan || view.plan.day !== sessionDay) {
      handlePlanRollover(oldPlan);
      return;
    }

    const next = nextPendingItem(view.plan);
    if (!next) {
      planFinish();
      return;
    }
    startPlanSession(next, { enter: false });
  };

  /* Единая точка возврата из трёх раннеров. */
  const planReturn = ({ advance = false, exit = false } = {}) => {
    if (exit) {
      requestPlanExit();
      return;
    }
    if (advance) {
      planAdvance();
      return;
    }
    planStart();
  };

  const planRepeat = (kind) => {
    clearPlanState();
    if (kind === "terms") {
      startExplanationSrsSession({ kinds: ["terms"], returnTo: "home" });
      return;
    }
    startReview({ returnTo: "home" });
  };

  /* O2: два типа — лист «Что повторить?», один — сразу сессия (§3.2). */
  const planExtra = () => {
    const view = dailyView();
    const left = leftovers({ dueTerms: view.dueTerms, dueQuestions: view.dueQuestions });
    const target = repeatTarget(left);
    if (target === "sheet") {
      openRepeatChoice({ terms: left.terms, questions: left.questions }, () => {
        if (state.screen !== "home") goHome();
      });
      return;
    }
    if (target) planRepeat(target);
  };

  const renderPlanView = () => {
    const plan = state.planFinal || loadPlan();
    if (!plan) {
      state.screen = "home";
      toast("План не собран");
      renderHome();
      return;
    }
    renderPlanScreen({
      app,
      plan,
      rollover: state.planFinalRollover,
    });
  };

  /* ---------- Экран вопроса ---------- */

  const renderQuiz = () => renderQuizScreen({ app, state });

  const renderResult = () => renderResultScreen({ app, state });



  /* ---------- Мой прогресс ---------- */

  const renderProgress = () =>
    renderProgressScreen({
      app,
      telegram: isTelegram(),
      lastCloudError: cloudSetup.getLastCloudError(),
      lastCloudDiag: cloudSetup.getLastCloudDiag(),
      onRendered: () => updateReminders(),
    });

  /* ---------- Практика кода ---------- */

  const renderPractice = () => renderPracticeScreen({ app, state, announce });

  const renderTask = () => renderTaskScreen({ app, state, announce });

  const renderBlock = () => renderBlockScreen({ app, state, announce });

  /* ---------- «Разбор» ---------- */

  const renderExplanation = () => renderExplanationHub({ app, state, announce });

  const renderExplanationSectionScreen = () => renderExplanationSection({ app, state, announce });

  const renderExplanationSessionScreen = () => renderExplanationSession({ app, state, announce });

  const renderExplanationCodeSessionScreen = () => renderExplanationCodeSession({ app, state, announce });

  const renderExplanationPhraseSessionScreen = () => renderExplanationPhraseSession({ app, state, announce });

  const renderExplanationMixedSessionScreen = () => renderExplanationMixedSession({ app, state, announce });

  const renderExplanationSrsSessionScreen = () => renderExplanationSrsSession({ app, state, announce });

  const runTaskCheck = () => runTaskCheckScreen({ app, state, announce });

  const resetExplanationCodeSession = () => {
    state.explanationCodeSet = null;
    state.explanationCodeVariant = null;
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

  const resetExplanationSrsSession = () => {
    state.explanationSrsQueue = [];
    state.explanationSrsIndex = 0;
    state.explanationSrsAnswers = [];
    state.explanationSrsSelected = null;
    state.explanationSrsChecked = false;
    state.explanationSrsSkipped = false;
    state.explanationSrsFinished = false;
  };

  const resetExplanationMixedSession = () => {
    state.explanationMixedQueue = [];
    state.explanationMixedIndex = 0;
    state.explanationMixedAnswers = [];
    state.explanationMixedSelected = null;
    state.explanationMixedChecked = false;
    state.explanationMixedSkipped = false;
    state.explanationMixedFinished = false;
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
    state.explanationSection = null;
    resetExplanationCodeSession();
    resetExplanationPhraseSession();
    resetExplanationMixedSession();
  };

  const resetBlockState = () => {
    state.practiceBlock = null;
    state.returnBlock = null;
    state.blockFocus = null;
  };

  /* Контекст хаба и его история не переезжают на другие экраны. */
  const resetPracticeNavigation = () => {
    state.practiceLecture = null;
    state.practiceFilter = "all";
    state.practiceParent = null;
    state.practiceScrollY = null;
    state.practiceReturn = null;
  };

  const navigateTo = (screen) => {
    if (state.screen === screen) return;
    clearPlanState();

    const previous = history.state && history.state.screen;
    const method = NAV_SCREENS.includes(previous) ? "replaceState" : "pushState";

    state.screen = screen;
    state.practiceId = null;
    state.returnLecture = null;
    resetPracticeNavigation();
    resetBlockState();
    resetExplanationState();
    if (screen === "home") state.hintsShown = 0;
    history[method]({ screen }, "");
    render();
  };

  /* ---------- Хаб практики: два входа (C2/C3, §4) ---------- */

  const openPractice = () => {
    const fromScreen = state.screen;
    const method = practiceEntryMethod(fromScreen);
    state.screen = "practice";
    state.practiceLecture = null;
    state.practiceFilter = "all";
    /* §4.1: общий хаб ни к чему не привязан; назад всё равно на главную. */
    state.practiceParent = null;
    state.practiceScrollY = null;
    state.practiceReturn = null;
    state.returnLecture = null;
    resetBlockState();
    history[method](practiceHistoryEntry(state), "");
    /* AC-22: повторный тап по доку в том же контексте — та же запись истории,
       фильтр «Все» и прокрутка в начало. */
    if (fromScreen === "practice") window.scrollTo(0, 0);
    render();
  };

  const openLecturePractice = (lectureId, parent = null) => {
    const fromScreen = state.screen;
    const id = Number(lectureId);
    const sameContext =
      fromScreen === "practice" && state.practiceLecture === id && Number.isInteger(id);
    /* Вход помнит, откуда пришли: лекция → «Вернуться к лекции»,
       главная → «Вернуться на главную» (AC-17/AC-19). */
    const nextParent = practiceParentFor({
      source: fromScreen,
      explicit: parent,
      previous: sameContext ? state.practiceParent : null,
    });
    const method = practiceEntryMethod(fromScreen);
    state.screen = "practice";
    state.practiceLecture = Number.isInteger(id) ? id : null;
    state.practiceFilter = "all";
    state.practiceParent = nextParent;
    state.practiceScrollY = null;
    state.practiceReturn = null;
    state.returnLecture = null;
    resetBlockState();
    history[method](practiceHistoryEntry(state), "");
    if (fromScreen === "practice") window.scrollTo(0, 0);
    render();
  };

  const openLecture = (id) => {
    state.screen = "lecture";
    state.practiceLecture = null;
    state.returnLecture = null;
    state.lectureScrollY = null;
    resetBlockState();
    state.lectureId = Number(id);
    history.pushState({ screen: "lecture", lecture: Number(id) }, "");
    render();
  };

  /* Позиция лекции сохраняется только при входе в конспект с лекции (A10).
     v1.2: сначала Number(rawId), затем валидность; закрытая лекция уводит
     на экран лекции (баннер), а не на главную (AC-15/AC-21). */
  const openSummary = (rawId) => {
    const id = Number(rawId);
    if (!Number.isInteger(id) || !LECTURES.some((content) => content.id === id)) {
      goHome();
      return;
    }
    if (!lectureState(id).unlocked) {
      openLecture(id);
      history.replaceState({ screen: "lecture", lecture: id }, "");
      render();
      return;
    }
    if (state.screen === "lecture") state.lectureScrollY = window.scrollY;
    else state.lectureScrollY = null;
    /* H-2: родитель конспекта — теория, лекция или главная. Запись теории
       не заменяем: иначе back из справки уведёт на главную. */
    const parentState =
      state.screen === "theory"
        ? {
            screen: "theory",
            lecture: Number(state.theoryLectureId),
            card: state.theoryQueue[state.theoryIndex] || null,
            returnTo: state.theoryReturnTo,
          }
        : state.screen === "lecture"
          ? { screen: "lecture", lecture: Number(state.lectureId) }
          : { screen: "home" };
    if (!history.state || history.state.screen !== parentState.screen) {
      history.replaceState(parentState, "");
    }
    state.screen = "summary";
    state.returnLecture = null;
    resetBlockState();
    state.lectureId = id;
    const fromTheory = state.theoryLectureId === id && history.state && history.state.screen === "theory";
    history.pushState({ screen: "summary", lecture: id, backTo: fromTheory ? "theory" : null }, "");
    render();
  };

  /* Родитель конспекта — предыдущая запись истории (лекция или главная, F05);
     «лекция» — только фолбэк. Битый id всегда уходит на главную (L1). */
  const returnFromSummary = () => {
    const id = Number(state.lectureId);
    const valid = Number.isInteger(id) && LECTURES.some((content) => content.id === id);
    if (!valid) {
      goHome();
      return;
    }
    /* #126: у лекции с теорией «К лекции» должна вести в лекцию, а не
       возвращать на карточку теории через history.back(). */
    if (!THEORY[id] && history.state && history.state.screen === "summary" && history.length > 1) {
      history.back();
      return;
    }
    state.screen = "lecture";
    state.practiceLecture = null;
    state.returnLecture = null;
    if (history.state && history.state.screen === "summary") {
      history.replaceState({ screen: "lecture", lecture: id }, "");
    }
    render();
  };

  /* ---------- Теория (#126) ---------- */

  const theoryLectureValid = (id) =>
    Number.isInteger(id) && LECTURES.some((content) => Number(content.id) === id);

  const theoryCurrentCard = () => {
    const deck = THEORY[state.theoryLectureId];
    const cardId = state.theoryQueue[state.theoryIndex];
    if (!deck || !cardId) return null;
    return deck.cards.find((card) => card.id === cardId) || null;
  };

  const setTheorySession = ({ lectureId, cardId = null, mode = "session", returnTo = null }) => {
    const session = buildTheorySession({
      lectureId,
      progress: loadTheory(),
      cardId,
      mode,
      now: Date.now(),
    });
    state.theoryLectureId = lectureId;
    state.theoryMode = session.mode;
    state.theoryQueue = session.queue;
    state.theoryIndex = session.index;
    state.theoryFinished = Boolean(session.finished);
    state.theoryReturnTo = returnTo === "plan" ? "plan" : null;
    state.theoryAttempt = newTheoryAttempt(session.queue[session.index] || null);
    return session;
  };

  const resetTheorySession = () => {
    state.theoryLectureId = null;
    state.theoryQueue = [];
    state.theoryIndex = 0;
    state.theoryMode = "session";
    state.theoryReturnTo = null;
    state.theoryFinished = false;
    state.theoryAttempt = null;
  };

  /* openTheory(rawLecture, { cardId, returnTo, mode, replace }):
     locked → лекция (без записи теории); иначе одна запись истории на сессию. */
  const openTheory = (rawLecture, options = {}) => {
    const id = Number(rawLecture);
    if (!theoryLectureValid(id)) {
      goHome();
      return;
    }
    /* Из справки, открытой из теории, «К теории» — это возврат, а не новый
       вход: сессия и выбранный ответ остаются в state. */
    if (state.screen === "summary" && history.state && history.state.backTo === "theory") {
      history.back();
      return;
    }
    /* ?preview=theory — тестовый хук: открывает лекцию без разблокировки
       соседней, но прогресс карточек пишется как обычно. */
    const preview = Boolean(options.preview);
    if (!preview && !lectureState(id).unlocked) {
      openLecture(id);
      history.replaceState({ screen: "lecture", lecture: id }, "");
      render();
      return;
    }
    const cardId = options.cardId || null;
    const mode = options.mode || "session";
    const returnTo = options.returnTo || null;
    if (state.screen === "lecture") state.lectureScrollY = window.scrollY;
    else state.lectureScrollY = null;
    /* Страховка от сбоя записи: все карточки done → read восстанавливается. */
    ensureLectureRead(id);
    setTheorySession({ lectureId: id, cardId, mode, returnTo });
    const entry = {
      screen: "theory",
      lecture: id,
      card: cardId,
      returnTo: state.theoryReturnTo,
      preview,
    };
    if (options.replace || state.screen === "theory") history.replaceState(entry, "");
    else history.pushState(entry, "");
    state.screen = "theory";
    render();
  };

  const openTheorySummary = () => {
    const id = Number(state.theoryLectureId);
    if (!theoryLectureValid(id)) return;
    openSummary(id);
  };

  const theoryPick = (raw) => {
    const card = theoryCurrentCard();
    if (!card || !card.check || !isUsableCheck(card.check)) return;
    if (!state.theoryAttempt || state.theoryAttempt.done) return;
    const mechanic = mechanicFor(card.check.type);
    const answer = mechanic.parseAnswer(raw);
    if (answer === null) return;
    state.theoryAttempt = pickTheoryAnswer(state.theoryAttempt, answer);
    render();
  };

  const theoryCheck = () => {
    const card = theoryCurrentCard();
    if (!card || !card.check || !isUsableCheck(card.check)) return;
    const attempt = state.theoryAttempt;
    if (!attempt || attempt.done || attempt.answer === null) return;
    const mechanic = mechanicFor(card.check.type);
    const verdict = mechanic.check(card.check, attempt.answer);
    state.theoryAttempt = applyTheoryVerdict(attempt, verdict.ok);
    render();
    window.requestAnimationFrame(() => {
      const button =
        app.querySelector('[data-action="theory-next"]') ||
        app.querySelector('[data-action="theory-check"]:not([disabled])');
      if (button && typeof button.focus === "function") button.focus({ preventScroll: true });
    });
  };

  const theoryNext = () => {
    const card = theoryCurrentCard();
    if (!card) {
      exitTheory();
      return;
    }
    const readOnly = !card.check || !isUsableCheck(card.check);
    const attempt = state.theoryAttempt;
    if (!readOnly && (!attempt || !attempt.done)) return;

    const record = readOnly
      ? { done: true, ok: 0, bad: 0, hint: 0, revealed: false, readOnly: true }
      : theoryAttemptRecord(attempt);
    recordTheoryCard(card.id, record);
    ensureLectureRead(state.theoryLectureId);

    const progress = loadTheory();
    const finished = allTheoryCardsDone(state.theoryLectureId, progress);
    const atEnd = state.theoryIndex >= state.theoryQueue.length - 1;

    const showFinish = () => {
      state.theoryFinished = true;
      render();
      window.requestAnimationFrame(() => {
        const heading = app.querySelector("[data-screen-focus]");
        if (heading && typeof heading.focus === "function") heading.focus({ preventScroll: true });
      });
    };

    /* single: одна карточка из плана/SRS — после неё выход, не финал. */
    if (state.theoryMode === "single") {
      if (finished) showFinish();
      else exitTheory();
      return;
    }

    if (atEnd && finished) {
      showFinish();
      return;
    }

    /* due: после последней должной карточки выходим, а не показываем финал
       всей лекции, если остальные карточки ещё не закрыты. */
    if (atEnd && state.theoryMode === "due") {
      exitTheory();
      return;
    }

    if (!atEnd) {
      state.theoryIndex += 1;
      const nextId = state.theoryQueue[state.theoryIndex];
      state.theoryAttempt = newTheoryAttempt(nextId || null);
      render();
      window.scrollTo(0, 0);
      window.requestAnimationFrame(() => {
        const heading = app.querySelector("[data-screen-focus]");
        if (heading && typeof heading.focus === "function") heading.focus({ preventScroll: true });
      });
      return;
    }

    /* session/replay на последней карточке, но не всё закрыто: следующая
       незакрытая, а не пустой экран. */
    setTheorySession({
      lectureId: state.theoryLectureId,
      mode: state.theoryMode === "replay" ? "replay" : "session",
    });
    render();
    window.scrollTo(0, 0);
  };

  /* S4: выход из теории — только через лист с сохранённым прогрессом. */
  const requestTheoryExit = () => {
    const stats = theoryStats(state.theoryLectureId, loadTheory());
    showModal({
      title: "Выйти из теории?",
      body: `<p>Прогресс сохранён: ${stats.done} из ${stats.total} карточек.</p>`,
      actions: [
        { label: "Продолжить", variant: "secondary", onClick: closeModal },
        { label: "Выйти", variant: "primary", onClick: () => exitTheory() },
      ],
      sheet: true,
      text: true,
      returnFocus: document.activeElement,
    });
  };

  const exitTheory = () => {
    const lectureId = Number(state.theoryLectureId);
    const returnTo = state.theoryReturnTo;
    resetTheorySession();
    if (returnTo === "plan") {
      state.theoryReturnTo = null;
      planReturn({ advance: false });
      return;
    }
    if (history.state && history.state.screen === "theory" && history.length > 1) {
      history.back();
      return;
    }
    if (theoryLectureValid(lectureId)) {
      state.screen = "lecture";
      state.lectureId = lectureId;
      history.replaceState({ screen: "lecture", lecture: lectureId }, "");
      render();
      return;
    }
    goHome();
  };

  const leaveTheoryToLecture = () => {
    const lectureId = Number(state.theoryLectureId);
    resetTheorySession();
    state.screen = "lecture";
    state.lectureId = lectureId;
    history.replaceState({ screen: "lecture", lecture: lectureId }, "");
  };

  const theoryPractice = () => {
    const lectureId = Number(state.theoryLectureId);
    if (practiceForLecture(lectureId).length === 0) return;
    leaveTheoryToLecture();
    openLecturePractice(lectureId, "lecture");
  };

  const theoryNextLecture = (rawId) => {
    const id = Number(rawId);
    if (!theoryLectureValid(id)) return;
    leaveTheoryToLecture();
    openLecture(id);
  };

  const restoreTheory = (historyState = {}) => {
    const id = Number(historyState.lecture);
    const preview = Boolean(historyState.preview);
    if (!theoryLectureValid(id) || (!preview && !lectureState(id).unlocked)) {
      state.screen = theoryLectureValid(id) ? "lecture" : "home";
      if (state.screen === "lecture") state.lectureId = id;
      history.replaceState(
        state.screen === "lecture" ? { screen: "lecture", lecture: id } : { screen: "home" },
        ""
      );
      render();
      return;
    }
    /* Возврат из конспекта: сессия жива — не пересоздаём её и не теряем ответ. */
    if (
      state.theoryLectureId === id &&
      Array.isArray(state.theoryQueue) &&
      state.theoryQueue.length > 0
    ) {
      state.screen = "theory";
      render();
      return;
    }
    ensureLectureRead(id);
    const cardId = historyState.card || null;
    setTheorySession({
      lectureId: id,
      cardId,
      mode: cardId ? "single" : historyState.mode || "session",
      returnTo: historyState.returnTo || null,
    });
    state.screen = "theory";
    render();
  };

  const openLectureLock = (lectureId, kind) =>
    showLectureLockSheet({
      lectureId,
      kind,
      returnFocus: document.activeElement,
      onOpenLecture: (id) => openLecture(id),
      onScrollTopics: () => {
        const target = app.querySelector("[data-topics]");
        if (target) target.scrollIntoView({ block: "start" });
      },
    });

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
  const openTask = (id, lectureId = null, blockId = null, options = {}) => {
    /* AC-30: двойной тап не создаёт вторую запись истории и второй
       practice-last — второй вызов при открытой задаче игнорируется.
       Переход «Дальше» из результата — осознанный task → task. */
    const fromTask = Boolean(options && options.fromTask);
    if (!fromTask && !canOpenPracticeTask(state, id)) return;
    const block = blockId ? blockById(blockId) : null;
    if (block && state.previewBlock !== block.id && !blockState(block.id).unlocked) {
      openPracticeBlock(block.id);
      return;
    }

    /* Перед уходом с хаба фиксируем строку/секцию/фильтр и позицию списка;
       entry хаба получает актуальный filter (§4.3, AC-24/25). */
    if (state.screen === "practice") {
      state.practiceScrollY = window.scrollY;
      state.practiceReturn = capturePracticeReturn({
        app,
        taskId: id,
        filter: state.practiceFilter,
      });
      history.replaceState(practiceHistoryEntry(state), "");
    } else {
      state.practiceScrollY = null;
      state.practiceReturn = null;
    }

    const task = taskById(id);
    /* AC-60: «Продолжить» — только лекционные задачи, не блок и не preview,
       запись тихая (без облачного пуша). */
    if (!block && !state.previewBlock && task) savePracticeLast(id);

    state.screen = "task";
    state.practiceId = id;
    resetTaskAssist(state, id);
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
    clearPlanState();
    const target = history.state && history.state.screen;
    resetPracticeNavigation();

    /* Любой экран «Разбора» ведёт на главную: разделы и сессии выходят в свой
       раздел через back в шапке/Escape, а не через goHome. */
    if (IS_EXPLANATION_SCREEN(target)) {
      resetExplanationState();
      state.screen = "home";
      state.practiceId = null;
      state.returnLecture = null;
      resetBlockState();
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
      target === "plan" ||
      target === "block"
    ) {
      state.screen = "home";
      state.practiceId = null;
      state.returnLecture = null;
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

  /* Фолбэк, если истории нет: практика лекции → лекция, общая → главная. */
  const goPracticeParent = () => {
    if (state.practiceLecture !== null && state.practiceParent !== "home") {
      const lectureId = Number(state.practiceLecture);
      resetPracticeNavigation();
      state.screen = "lecture";
      state.lectureId = lectureId;
      state.lectureScrollY = null;
      state.returnLecture = null;
      state.practiceId = null;
      resetBlockState();
      history.replaceState({ screen: "lecture", lecture: lectureId }, "");
      render();
      return;
    }
    goHome();
  };

  /* ← в шапке и Telegram BackButton на хабе: сначала история (там уже лежит
     лекция/главная), затем явный родитель контекста (§4.2). Escape на
     практике по ТЗ не перехватываем. */
  const backFromPractice = ({ forceHome = false } = {}) => {
    if (forceHome && state.practiceLecture === null) {
      goHome();
      return;
    }
    if (history.state && history.state.screen === "practice" && history.length > 1) {
      history.back();
      return;
    }
    goPracticeParent();
  };

  /* Хаб пересобрал модель: неизвестный фильтр и лекция без задач
     нормализуются, запись истории чинится без новой записи (B22, AC-14). */
  const syncPracticeHistory = () => {
    const hub = app.querySelector(".practice-hub");
    if (!hub) return;
    const usedFilter = hub.dataset.filter;
    const usedContext = hub.dataset.context;
    let changed = false;

    if (usedFilter && usedFilter !== state.practiceFilter) {
      state.practiceFilter = usedFilter;
      changed = true;
    }
    if (usedContext === "all" && state.practiceLecture !== null) {
      state.practiceLecture = null;
      state.practiceParent = null;
      changed = true;
    }
    if (!changed) return;
    history.replaceState(practiceHistoryEntry(state), "");
  };

  /* Reload на хабе (§4.4, AC-31): экран выбирается до первого render(). */
  const restorePracticeFromHistory = (historyState) => {
    const context = practiceHistoryContext(historyState);
    state.screen = "practice";
    state.practiceLecture = context.lecture;
    state.practiceFilter = context.filter;
    state.practiceParent = context.parent;
    state.practiceScrollY = null;
    state.practiceReturn = null;
    state.practiceId = null;
    state.returnLecture = null;
    resetBlockState();
    if (context.changed) history.replaceState(practiceHistoryEntry(state), "");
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
    const visible = NAV_SCREENS.includes(state.screen);
    /* Док есть не на всех экранах; без него убираем резерв под него. */
    document.body.classList.toggle("no-dock", !visible);
    if (!appNav) return;

    const unlocked = explanationUnlockedNow();
    const existing = appNav.querySelector('[data-action="nav-explanation"]');
    if (unlocked && !existing) appNav.insertAdjacentHTML("beforeend", explanationNavItem());
    else if (!unlocked && existing) existing.remove();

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

  /* ---------- H2: brandline, entry, content top ---------- */

  const restoreChromeNodes = () => {
    if (!topbarRight) return;
    const theme = document.getElementById("theme-btn");
    const cloud = document.getElementById("cloud-badge");
    if (theme && theme.parentElement !== topbarRight) topbarRight.appendChild(theme);
    if (cloud && cloud.parentElement !== topbarRight) topbarRight.appendChild(cloud);
  };

  let compactBackAction = null;

  const mountBrandlineNodes = (active) => {
    const theme = document.getElementById("theme-btn");
    const cloud = document.getElementById("cloud-badge");
    if (!theme || !cloud) return;
    if (active) {
      const brandline = app.querySelector("[data-h2-brandline]");
      const themeSlot = brandline && brandline.querySelector('[data-h2-slot="theme"]');
      const cloudSlot = brandline && brandline.querySelector('[data-h2-slot="cloud"]');
      if (!themeSlot || !cloudSlot) return;
      if (theme.parentElement !== themeSlot) themeSlot.appendChild(theme);
      if (cloud.parentElement !== cloudSlot) cloudSlot.appendChild(cloud);
      return;
    }
    restoreChromeNodes();
  };

  const syncEntry = () => {
    if (!topbarEntry) return;
    const stateKey = getFullscreenState();
    const visible = entryVisible({
      telegram: isTelegram(),
      supported: isFullscreenSupported(),
      state: stateKey,
    });
    topbarEntry.hidden = !visible;
    topbarEntry.disabled = stateKey === "pending-enter";
    if (stateKey === "pending-enter") topbarEntry.setAttribute("aria-busy", "true");
    else topbarEntry.removeAttribute("aria-busy");
  };

  const syncH2Content = () => {
    const root = document.documentElement;
    const active = h2Active({
      telegram: isTelegram(),
      supported: isFullscreenSupported(),
      fullscreen: isFullscreen(),
      screen: state.screen,
    });
    const compact =
      active && (isCompactScreen(state.screen) || (state.screen === "task" && taskCodeMode));
    const brandline = active && isBrandlineScreen(state.screen);
    /* Практика в fullscreen живёт без своего хрома: шапка дублировала h1 и «Назад» */
    const bare = active && isBareScreen(state.screen);
    root.classList.toggle("is-h2", active);
    root.classList.toggle("is-h2-compact", compact);
    if (h2Compact) h2Compact.hidden = !compact;
    const jqTop = parseFloat(getComputedStyle(root).getPropertyValue("--jq-top")) || 0;
    const metrics = chromeMetrics({ top: jqTop, compact, bare });
    root.style.setProperty("--h2-content-top", `${active ? metrics.contentTop : 0}px`);
    if (active) {
      root.style.setProperty("--topbar-h", `${metrics.topbarH}px`);
    } else {
      const bar = document.querySelector(".topbar");
      const height = (bar && bar.offsetHeight) || 53;
      root.style.setProperty("--topbar-h", `${height}px`);
    }
    mountBrandlineNodes(brandline);
    syncEntry();
  };

  let brandObserver = null;
  const observeBrandline = () => {
    if (typeof ResizeObserver === "undefined") return;
    if (!brandObserver) brandObserver = new ResizeObserver(() => syncH2Content());
    brandObserver.disconnect();
    const brandline = app.querySelector(".h2-brandline");
    if (brandline) brandObserver.observe(brandline, { box: "border-box" });
  };

  if (topbarEntry) {
    topbarEntry.addEventListener("click", () => {
      if (!topbarEntry.disabled) requestFullscreen();
      syncH2Content();
    });
  }
  if (h2CompactBack) {
    h2CompactBack.addEventListener("click", () => {
      if (compactBackAction) compactBackAction();
    });
  }
  window.addEventListener("resize", () => window.requestAnimationFrame(syncH2Content), { passive: true });

  const leaveTask = (run) => {
    flushTaskDraft();
    destroyTaskEditor();
    run();
  };

  const topbarActions = {
    lecture: () => goHome(),
    summary: () => returnFromSummary(),
    theory: () => requestTheoryExit(),
    "task-lecture": () => leaveTask(() => {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "lecture";
        state.lectureId = state.returnLecture;
        state.returnLecture = null;
        render();
      }
    }),
    quiz: () => requestExit(),
    result: () => requestExit(),
    "practice-lecture": () => backFromPractice(),
    "task-practice": () => leaveTask(() => {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "practice";
        state.returnLecture = null;
        resetBlockState();
        render();
      }
    }),
    block: () => goHome(),
    "explanation-section": () => backToExplanationHub(),
    "explanation-session": () => explanationFlow.backToSection(),
    "explanation-code-session": () => explanationCodeFlow.backToSection(),
    "explanation-phrase-session": () => explanationPhraseFlow.backToSection(),
    "explanation-mixed-session": () => explanationMixedFlow.backToHub(),
    "explanation-srs-session": () => explanationSrsFlow.backToHub(),
    "task-block": () => leaveTask(() => {
      if (history.state && history.state.screen === "task") history.back();
      else {
        state.screen = "block";
        state.practiceBlock = state.returnBlock;
        state.returnBlock = null;
        state.practiceId = null;
        state.returnLecture = null;
        render();
      }
    }),
  };

  const syncTopbar = () => {
    const context = navigationContext(state);
    const editing = state.screen === "task" && document.body.classList.contains("is-code-mode");
    topbar.classList.toggle("is-editor", editing);
    if (topbarTitle) {
      topbarTitle.hidden = !editing;
      topbarTitle.textContent = editing ? (taskById(state.practiceId)?.title || "") : "";
    }
    if (topbarCondition) topbarCondition.hidden = !editing;
    const compactTitle = editing
      ? taskById(state.practiceId)?.title || ""
      : context
        ? context.text
        : state.screen === "practice"
          ? "Практика"
          : state.screen === "explanation"
            ? "Разбор"
            : "";
    if (h2CompactTitle) h2CompactTitle.textContent = compactTitle;
    if (h2CompactCondition) {
      h2CompactCondition.hidden = !editing;
      h2CompactCondition.setAttribute(
        "aria-expanded",
        topbarCondition ? topbarCondition.getAttribute("aria-expanded") || "false" : "false"
      );
    }
    if (h2CompactBack) {
      const canBack = Boolean(editing || (context && topbarActions[context.kind]));
      compactBackAction = editing
        ? () => collapseTaskEditor()
        : canBack
          ? topbarActions[context.kind]
          : null;
      h2CompactBack.hidden = !canBack;
      if (editing) h2CompactBack.setAttribute("aria-label", "Вернуться к задаче");
      else if (context && context.aria) h2CompactBack.setAttribute("aria-label", context.aria);
    }
    if (!context) {
      topbarUi.clear();
      return;
    }
    if (editing) {
      topbarUi.set({
        text: "К задаче",
        shortText: "К задаче",
        aria: "Вернуться к задаче",
        action: () => collapseTaskEditor(),
      });
      return;
    }
    if (state.screen === "task") {
      topbarUi.set({
        text: "Выйти",
        shortText: "Выйти",
        aria: "Выйти из задачи",
        action: topbarActions[context.kind],
      });
      return;
    }
    topbarUi.set({
      text: context.text,
      shortText: context.shortText,
      aria: context.aria,
      action: topbarActions[context.kind],
    });
  };

  document.addEventListener("javaquiz:task-mode", (event) => {
    taskCodeMode = Boolean(event.detail && event.detail.codeMode);
    syncTopbar();
    syncH2Content();
  });

  /* На задаче шапка нужна только в режиме кода: там «К задаче» и «Условие» */
  let taskCodeMode = false;

  let lastScreen = "home";

  /* После смены экрана фокус уходит на его заголовок: у сессий это заголовок
     вопроса (data-question-focus), у хаба и разделов — h1. */
  const focusScreenHeading = () => {
    window.requestAnimationFrame(() => {
      const target =
        app.querySelector("[data-question-focus]") || app.querySelector("[data-screen-focus]");
      if (target && typeof target.focus === "function") {
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          target.focus();
        }
      }
    });
  };

  const screenRenderers = {
    home: renderHome,
    plan: renderPlanView,
    lecture: renderLecture,
    summary: renderSummary,
    theory: renderTheory,
    quiz: renderQuiz,
    result: renderResult,
    progress: renderProgress,
    practice: () => {
      renderPractice();
      syncPracticeHistory();
      if (state.practiceReturn) restorePracticeReturn({ app, state });
    },
    block: renderBlock,
    explanation: renderExplanation,
    "explanation-section": renderExplanationSectionScreen,
    "explanation-session": renderExplanationSessionScreen,
    "explanation-code-session": renderExplanationCodeSessionScreen,
    "explanation-phrase-session": renderExplanationPhraseSessionScreen,
    "explanation-mixed-session": renderExplanationMixedSessionScreen,
    "explanation-srs-session": renderExplanationSrsSessionScreen,
    task: () => {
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
    },
  };

  const render = () => {
    /* guard: все экраны «Разбора» закрываются вместе с гейтом (сброс, история). */
    if (IS_EXPLANATION_SCREEN(state.screen) && !explanationUnlockedNow()) {
      resetExplanationState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
    }

    document.body.dataset.screen = state.screen;
    const restoringPractice = state.screen === "practice" && Boolean(state.practiceReturn);
    /* theme/cloud могут жить в пульте: вернуть их до innerHTML экрана. */
    restoreChromeNodes();
    renderNav();
    const screen = SCREEN_REGISTRY[state.screen];
    const renderer = screen && screenRenderers[screen.id];
    if (renderer) renderer();
    else renderResult();

    syncTelegramChrome();
    syncTopbar();
    syncH2Content();
    observeBrandline();
    markAppReady();
    splashAppReady();

    if (state.screen !== lastScreen) {
      const restore = state.screen === "lecture" && Number.isFinite(state.lectureScrollY)
        ? state.lectureScrollY
        : null;
      if (state.screen === "lecture") state.lectureScrollY = null;
      lastScreen = state.screen;
      /* Возврат с задачи сам ставит позицию и фокус строки — h1 их не перебивает. */
      if (!restoringPractice) {
        window.scrollTo(0, restore === null ? 0 : restore);
        focusScreenHeading();
      }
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
    returnToPlan: planReturn,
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
    backToSection: backToExplanationTermsSection,
  } = explanationFlow;

  const explanationCodeFlow = createExplanationCodeFlow({
    state,
    render,
    announce,
    returnToPlan: planReturn,
  });

  const {
    startSession: startExplanationCodeSession,
    selectOption: selectExplanationCodeOption,
    checkAnswer: checkExplanationCodeAnswer,
    skip: skipExplanationCode,
    next: nextExplanationCode,
    retry: retryExplanationCode,
    nextSet: nextExplanationCodeSet,
    backToSection: backToExplanationCodeSection,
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
    backToSection: backToExplanationPhraseSection,
  } = explanationPhraseFlow;

  const explanationMixedFlow = createExplanationMixedFlow({
    state,
    render,
    announce,
  });

  const {
    startSession: startExplanationMixedSession,
    selectOption: selectExplanationMixedOption,
    checkAnswer: checkExplanationMixedAnswer,
    skip: skipExplanationMixed,
    next: nextExplanationMixed,
    retry: retryExplanationMixed,
    backToHub: backToExplanationMixedHub,
    goHome: goHomeFromExplanationMixed,
  } = explanationMixedFlow;

  const explanationSrsFlow = createExplanationSrsFlow({
    state,
    render,
    announce,
    returnToPlan: planReturn,
  });

  const {
    startSession: startExplanationSrsSession,
    selectOption: selectExplanationSrsOption,
    checkAnswer: checkExplanationSrsAnswer,
    skip: skipExplanationSrs,
    next: nextExplanationSrs,
    backToHub: backToExplanationSrsHub,
    goHome: goHomeFromExplanationSrs,
  } = explanationSrsFlow;

  /* Точка входа с главной кладёт запись в историю, чтобы системный back
     вернул на главную; нижний док ведёт в хаб через navigateTo/replace. */
  const openExplanation = () => showExplanationHub({ push: true });

  /* Из хаба в раздел — углубление: pushState. */
  const openExplanationSection = (sectionId) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    const section = normalizeExplanationSection(sectionId);
    if (!section) {
      showExplanationHub();
      return;
    }
    resetExplanationState();
    state.screen = "explanation-section";
    state.explanationSection = section;
    if (section === "phrases") {
      state.explanationPhraseMode = state.explanationPhraseMode === "cards" ? "cards" : "situations";
    }
    history.pushState(
      {
        screen: "explanation-section",
        section,
        ...(section === "phrases" ? { mode: state.explanationPhraseMode } : {}),
        parent: "explanation",
      },
      ""
    );
    render();
  };

  const openExplanationMixed = () => startExplanationMixedSession();

  /* Раздел → hub: если раздел был открыт из хаба, шагаем назад по истории,
     иначе (preview/deep link) заменяем запись. */
  const backToExplanationHub = () => {
    if (
      history.state &&
      history.state.screen === "explanation-section" &&
      history.state.parent === "explanation" &&
      history.length > 1
    ) {
      history.back();
      return;
    }
    resetExplanationState();
    state.screen = "explanation";
    state.explanationSection = null;
    history.replaceState({ screen: "explanation" }, "");
    render();
  };

  const openExplanationSet = (setId) => startExplanationSession(setId);

  const openExplanationSrs = () => startExplanationSrsSession();

  const openExplanationAll = () => startExplanationSession("all");

  const openExplanationCodeSet = (setId) => startExplanationCodeSession(setId, "output");

  const openExplanationCodeLines = (setId) => startExplanationCodeSession(setId, "lines");

  const openExplanationPhraseSet = (setId) =>
    startExplanationPhraseSession(setId, state.explanationPhraseMode);

  /* Переключение режима «Фраз»: только память и replaceState. Прогресс
     и записи истории не трогаются. */
  const setExplanationPhraseMode = (mode) => setExplanationPhraseModeFlow(mode);

  /* popstate/reload-ветка: экран восстанавливается по history.state,
     очередь сессии строится заново — незаконченная сессия ничего не блокирует.
     Неизвестный раздел/набор/режим даёт фолбэк, а не пустой экран. */
  const restoreExplanation = (screen, historyState) => {
    /* #128/D1: пункт плана не восстанавливается как обычная сессия. */
    if (historyState && historyState.plan) {
      clearPlanState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    if (!explanationUnlockedNow()) {
      resetExplanationState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    if (screen === "explanation-code-session") {
      startExplanationCodeSession(
        historyState && historyState.set ? historyState.set : null,
        historyState && historyState.variant === "lines" ? "lines" : "output"
      );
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
    if (screen === "explanation-mixed-session") {
      startExplanationMixedSession({ restore: true });
      return;
    }
    if (screen === "explanation-srs-session") {
      startExplanationSrsSession({ restore: true });
      return;
    }
    if (screen === "explanation-section") {
      resetExplanationState();
      state.explanationSection = normalizeExplanationSection(historyState && historyState.section);
      if (!state.explanationSection) {
        state.screen = "explanation";
        history.replaceState({ screen: "explanation" }, "");
        render();
        return;
      }
      state.screen = "explanation-section";
      if (state.explanationSection === "phrases") {
        state.explanationPhraseMode = normalizeExplanationPhraseMode(
          historyState && historyState.mode
        );
      }
      render();
      return;
    }
    resetExplanationState();
    state.screen = "explanation";
    render();
  };

  /* Восстановление экрана по history.state: единая точка для popstate/reload.
     Реестр хранит ключ restore, а поведение остаётся здесь, рядом со state. */
  const restoreScreen = (screen, historyState = {}) => {
    /* #128/D1: холодный старт/возврат в запись истории пункта плана — home. */
    if (historyState && historyState.plan) {
      clearPlanState();
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    const key = SCREEN_REGISTRY[screen]?.restore;
    if (key === "explanation") {
      restoreExplanation(screen, historyState);
      return;
    }
    if (key === "lecture") {
      state.screen = "lecture";
      state.lectureId = Number(historyState.lecture);
      render();
      return;
    }
    if (key === "summary") {
      state.screen = "summary";
      state.lectureId = Number(historyState.lecture);
      render();
      return;
    }
    if (key === "theory") {
      restoreTheory(historyState);
      return;
    }
    if (key === "plan") {
      /* #128: route plan — только итог. Старый день после смены даты
         недоступен (остаётся журнал серии). */
      const plan = loadPlan();
      if (!plan || !isPlanComplete(plan) || (historyState.day && plan.day !== historyState.day)) {
        goHome();
        return;
      }
      clearPlanState();
      state.screen = "plan";
      state.practiceId = null;
      render();
      return;
    }
    if (key === "progress") {
      state.screen = "progress";
      render();
      return;
    }
    if (key === "practice") {
      const context = practiceHistoryContext(historyState);
      state.screen = "practice";
      state.practiceId = null;
      state.practiceLecture = context.lecture;
      state.practiceFilter = context.filter;
      state.practiceParent = context.parent;
      state.practiceBlock = null;
      state.returnBlock = null;
      state.returnLecture = null;
      if (context.changed) history.replaceState(practiceHistoryEntry(state), "");
      render();
      return;
    }
    if (key === "block") {
      state.screen = "block";
      state.practiceBlock = historyState.block ?? null;
      state.practiceId = null;
      state.returnLecture = null;
      state.returnBlock = null;
      state.blockFocus = historyState.focus ?? null;
      render();
      return;
    }
    if (key === "task") {
      const taskId = historyState.task ?? state.practiceId;
      if (!taskId) {
        state.screen = "home";
        render();
        return;
      }
      state.screen = "task";
      state.practiceId = taskId;
      /* AC-75: браузерные «вперёд/назад» в задачу — это новый вход в неё;
         показанное решение и подсказки прошлого экрана не переносятся. */
      resetTaskAssist(state, taskId);
      state.returnLecture = historyState.returnLecture ?? null;
      state.returnBlock = historyState.returnBlock ?? null;
      state.practiceBlock = state.returnBlock;
      state.practiceLecture = historyState.practiceLecture ?? null;
      state.blockFocus = null;
      render();
      return;
    }

    state.screen = "home";
    state.mode = "practice";
    state.topicId = null;
    state.queue = [];
    state.answers = [];
    render();
  };

  /* Telegram BackButton/Escape: при открытом листе закрывается только лист
     (F02), затем конспект → родитель, лекция → главная, потом «Разбор». */
  const handleShellBack = () => {
    if (isModalOpen()) {
      closeModal();
      return;
    }
    if (state.screen === "theory") {
      requestTheoryExit();
      return;
    }
    if (state.screen === "summary") {
      returnFromSummary();
      return;
    }
    if (state.screen === "plan") {
      goHome();
      return;
    }
    if (state.screen === "lecture") {
      goHome();
      return;
    }
    /* Telegram BackButton на хабе: практика лекции → лекция,
       общая практика → главная (C2/AC-18/AC-19). */
    if (state.screen === "practice") {
      backFromPractice({ forceHome: true });
      return;
    }
    if (state.screen === "explanation-mixed-session") {
      backToExplanationMixedHub();
      return;
    }
    if (state.screen === "explanation-srs-session") {
      backToExplanationSrsHub();
      return;
    }
    if (state.screen === "explanation-phrase-session") {
      backToExplanationPhraseSection();
      return;
    }
    if (state.screen === "explanation-code-session") {
      backToExplanationCodeSection();
      return;
    }
    if (state.screen === "explanation-session") {
      backToExplanationTermsSection();
      return;
    }
    if (state.screen === "explanation-section") {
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
    onFullscreenChange: () => syncH2Content(),
    onFullscreenUnsupported: () => toast("Полноэкранный режим недоступен"),
    onViewportChange: () => {
      syncH2Content();
      splashTStable();
    },
  });

  const { setupCloud, setCloudBadge } = cloudSetup;

  setupEvents({
    state,
    app,
    render,
    renderHome,
    restoreScreen,
    navigateTo,
    openLecture,
    openSummary,
    returnFromSummary,
    openTheory,
    openTheorySummary,
    theoryPick,
    theoryCheck,
    theoryNext,
    requestTheoryExit,
    exitTheory,
    theoryPractice,
    theoryNextLecture,
    openLectureLock,
    openPractice,
    openLecturePractice,
    openPracticeBlock,
    openTask,
    backFromPractice,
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
    shareLink,
    toggleReminders,
    toggleLessonGroup,
    resetLessonGroups,
    setCloudBadge,
    openExplanation,
    openExplanationSection,
    openExplanationMixed,
    openExplanationSrs,
    openExplanationSet,
    openExplanationAll,
    openExplanationCodeSet,
    openExplanationCodeLines,
    selectExplanationOption,
    checkExplanationAnswer,
    skipExplanation,
    nextExplanation,
    retryExplanation,
    nextExplanationSet,
    backToExplanationTermsSection,
    selectExplanationCodeOption,
    checkExplanationCodeAnswer,
    skipExplanationCode,
    nextExplanationCode,
    retryExplanationCode,
    nextExplanationCodeSet,
    backToExplanationCodeSection,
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
    backToExplanationPhraseSection,
    selectExplanationMixedOption,
    checkExplanationMixedAnswer,
    skipExplanationMixed,
    nextExplanationMixed,
    retryExplanationMixed,
    backToExplanationMixedHub,
    goHomeFromExplanationMixed,
    selectExplanationSrsOption,
    checkExplanationSrsAnswer,
    skipExplanationSrs,
    nextExplanationSrs,
    backToExplanationSrsHub,
    goHomeFromExplanationSrs,
    backToExplanationHub,
    restoreExplanation,
    openPlan,
    planStart,
    planAdvance,
    planItem,
    planExtra,
    planRepeat,
    planReturn,
  });

  let previewScreen = null;
  try {
    const preview = new URLSearchParams(location.search).get("preview");
    if (preview && blockById(preview)) {
      previewScreen = "block";
      state.previewBlock = preview;
      state.screen = "block";
      state.practiceBlock = preview;
      history.replaceState({ screen: "block", block: preview }, "");
    } else if (preview === "theory") {
      previewScreen = "theory";
      const params = new URLSearchParams(location.search);
      const lecture = Number(params.get("lecture") ?? 1);
      const card = params.get("card") || null;
      const mode = params.get("mode") === "replay" ? "replay" : "session";
      if (theoryLectureValid(lecture) && THEORY[lecture]) {
        ensureLectureRead(lecture);
        setTheorySession({ lectureId: lecture, cardId: card, mode, returnTo: null });
        state.screen = "theory";
        history.replaceState(
          { screen: "theory", lecture, card, returnTo: null, preview: true },
          ""
        );
      }
    } else if (preview === "razbor" || preview === "code" || preview === "phrases") {
      setExplanationPreview(true);
      previewScreen = preview === "razbor" ? "explanation" : "explanation-section";
      const previous = history.state || {};
      if (preview === "code") {
        state.screen = "explanation-section";
        state.explanationSection = "code";
        history.replaceState({ screen: "explanation-section", section: "code" }, "");
      } else if (preview === "phrases") {
        state.screen = "explanation-section";
        state.explanationSection = "phrases";
        state.explanationPhraseMode = normalizeExplanationPhraseMode(
          previous.screen === "explanation-section" && previous.section === "phrases"
            ? previous.mode
            : null
        );
        history.replaceState(
          {
            screen: "explanation-section",
            section: "phrases",
            mode: state.explanationPhraseMode,
          },
          ""
        );
      } else {
        state.screen = "explanation";
        state.explanationSection = null;
        history.replaceState({ screen: "explanation" }, "");
      }
    }
  } catch (error) {
    /* некорректный query — обычный запуск */
  }

  migrateStorage();
  storageProbe();
  setupShell({ state, render });

  /* #47: тост «Уровень N» — только при повышении в результате действия.
     Стартовое значение запоминается без тоста; сброс понижает уровень молча. */
  let knownLevel = levelProgress(xpFrom(xpInputs())).level;
  document.addEventListener("javaquiz:changed", () => {
    const level = levelProgress(xpFrom(xpInputs())).level;
    if (level > knownLevel) toast(`Уровень ${level}`);
    knownLevel = level;
  });


  state.lecture = loadLectureFilter();

  /* Порядок §4.4: ?preview → start_param (?start=) → хаб из history.state →
     главная. Всё выбирается до первого render(), поэтому первого кадра
     «главная → хаб» или «хаб → квиз» нет (AC-31). */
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

  if (!previewScreen) {
    if (startView === "review") {
      startReview();
    } else if (startView === "plan") {
      openPlan();
    } else if (startView === "progress") {
      navigateTo("progress");
    } else if (history.state && history.state.screen === "practice") {
      restorePracticeFromHistory(history.state);
    }
  }

  initSplash();
  render();

  /* Reload на экране «Разбора» восстанавливает экран по history.state:
     сессии и mixed пересобирают очередь (ответы не сохраняются), раздел и
     режим «Фраз» возвращаются как были. */
  const startScreen = history.state && history.state.screen;
  if (startScreen && IS_EXPLANATION_SCREEN(startScreen)) {
    restoreExplanation(startScreen, history.state);
  }
  if (startScreen === "theory") restoreTheory(history.state);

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
