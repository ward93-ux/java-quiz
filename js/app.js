import { LESSONS, TOPICS, ALL_QUESTIONS } from "./data.js?v=0.98";
import { topicIcon, checkIcon } from "./icons.js?v=0.98";
import { escapeHtml, shuffle, plural, formatTime } from "./util.js?v=0.98";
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
} from "./storage.js?v=0.98";
import { encodeProgress, decodeProgress, mergeProgress } from "./share.js?v=0.98";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "./practice.js?v=0.98";
import { runJava, checkOutput, RunnerError } from "./runner.js?v=0.98";
import { showModal, closeModal, toast, copyText, clearHash, isModalOpen, showUpdateBar } from "./ui.js?v=0.98";
import { isTelegram, setupTelegram, setBackButton, setClosingConfirmation, hapticSuccess, hapticError } from "./telegram.js?v=0.98";
import {
  loadCloud,
  mergeSnapshots,
  scheduleSave,
  flushCloud,
  hasPending,
  getReminders,
  setReminders,
  shouldTakeRemoteReset,
} from "./cloud.js?v=0.98";
import { initTheme, cycleTheme, themePref } from "./theme.js?v=0.98";
import { renderProgress as renderProgressScreen } from "./screens/progress.js?v=0.98";
import { renderHome as renderHomeScreen } from "./screens/home.js?v=0.98";
import { renderQuiz as renderQuizScreen, renderResult as renderResultScreen } from "./screens/quiz.js?v=0.98";
import { createQuizFlow } from "./screens/quiz-flow.js?v=0.98";
import { setupShell } from "./app-shell.js?v=0.98";
import {
  taskById,
  renderPractice as renderPracticeScreen,
  renderTask as renderTaskScreen,
  runTaskCheck as runTaskCheckScreen,
} from "./screens/practice.js?v=0.98";

(() => {
  "use strict";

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

  const renderHome = () =>
    renderHomeScreen({
      app,
      totalPill,
      activeLecture: state.lecture,
      examScope,
    });

  /* ---------- Экран вопроса ---------- */

  const renderQuiz = () => renderQuizScreen({ app, state });

  const renderResult = () => renderResultScreen({ app, state });



  /* ---------- Мой прогресс ---------- */

  const renderProgress = () =>
    renderProgressScreen({
      app,
      telegram: isTelegram(),
      lastCloudError,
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

  setupShell({ state, render });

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
