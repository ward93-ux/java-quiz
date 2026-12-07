/* События приложения: клики, клавиатура, input кода, история. */

import { toast, closeModal, isModalOpen, showModal } from "./ui.js?v=0.206";
import {
  saveDraft,
  loadDraft,
  clearAll,
  saveLectureFilter,
  markReset,
  markLectureRead,
  snapshot,
} from "./storage.js?v=0.206";
import { scheduleSave } from "./cloud.js?v=0.206";
import { isTelegram } from "./telegram.js?v=0.206";
import {
  getTaskEditor,
  destroyTaskEditor,
  flushTaskDraft,
  isTaskCodeModified,
  isTaskRunning,
  applyTaskStarter,
  showTaskSolution,
  hideTaskSolution,
  toggleTaskWrap,
  toggleTaskCondition,
  toggleTaskDiff,
  toggleTaskConsole,
  closeTaskConsole,
  focusTaskCode,
  openTaskOutput,
  copyTaskOutput,
  closeTaskOutputView,
} from "./screens/practice.js?v=0.206";
import { resetTaskAssist } from "./practice-state.js?v=0.206";
import { lectureState } from "./lecture-state.js?v=0.206";
import {
  normalizePracticeFilter,
  practiceHistoryContext,
  practiceHistoryEntry,
} from "./navigation.js?v=0.206";

/* Guard от повторного перехода: второй клик по тому же действию и тем же
   данным после перерисовки игнорируется — история не растёт дважды (AC-23). */
const NAV_GUARD_ACTIONS = new Set([
  "open-lecture",
  "open-lecture-practice",
  "open-summary",
  "open-practice-block",
  "open-task",
  "next-task",
  "lecture-exam",
  "review",
  "resume",
  "start",
  /* Волна 2: двойной тап «Проверить»/«Дальше» в пределах 350 мс — один шаг
     (AC-64); последовательные check → next не блокируются: ключи разные. */
  "check",
  "next",
]);
const NAV_GUARD_MS = 350;

const LEAVE_TASK_ACTIONS = new Set([
  "exit-task",
  "nav-home",
  "nav-practice",
  "nav-progress",
  "nav-explanation",
  "home",
  "open-lecture",
  "open-summary",
  "open-practice",
  "open-lecture-practice",
  "open-practice-block",
  "lecture-back",
  "exit-practice",
]);
let lastNavigation = { key: "", at: 0 };

const navigationKey = (target) => {
  const data = { ...target.dataset };
  delete data.action;
  return `${target.dataset.action}|${JSON.stringify(data)}`;
};

const isRepeatedNavigation = (target) => {
  if (!NAV_GUARD_ACTIONS.has(target.dataset.action)) return false;
  if (!target.isConnected) return true;
  const key = navigationKey(target);
  const now = Date.now();
  if (key === lastNavigation.key && now - lastNavigation.at < NAV_GUARD_MS) return true;
  lastNavigation = { key, at: now };
  return false;
};

/* «Разбор ошибок»: состояние аккордеона живёт только в DOM (A9). Тумблер
   секции отражает, раскрыта ли хоть одна строка (3.6 правило 9). */
const setMistakesToggle = (toggle, expanded) => {
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.innerHTML = `${expanded ? "свернуть" : "развернуть"} <span aria-hidden="true">${
    expanded ? "⌃" : "⌄"
  }</span>`;
};

const syncMistakesToggle = (section) => {
  if (!section) return;
  const toggle = section.querySelector('[data-action="toggle-mistakes"]');
  if (!toggle) return;
  const expanded = [...section.querySelectorAll(".mistake")].some((row) =>
    row.classList.contains("is-open")
  );
  setMistakesToggle(toggle, expanded);
};

export const setupEvents = (deps) => {
  const {
    state,
    app,
    render,
    renderHome,
    navigateTo,
    openLecture,
    openSummary,
    returnFromSummary,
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
  } = deps;

  /* Тело сброса перенесено из прежнего нативного подтверждения дословно;
     разрешённые добавки — только history.replaceState + resetLessonGroups (3.7, L2). */
  const resetEverything = () => {
    clearAll();
    markReset();
    /* clearAll снимает флаги хранилища — сообщаем баннеру, иначе плашка
       остаётся видимой до перезагрузки (D4, AC-53). */
    document.dispatchEvent(new Event("javaquiz:changed"));
    resetLessonGroups();
    state.screen = "home";
    history.replaceState({ screen: "home" }, "");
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
        { saveDelay: 0, retryDelays: [2000, 10000], allowEmpty: true }
      );
    }
  };

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  if (isRepeatedNavigation(target)) return;

  /* Уход с экрана задачи: сначала сохраняем черновик и снимаем режим кода
     (is-code-mode / --vvh), потом навигация — иначе прокрутка может залипнуть. */
  if (state.screen === "task" && LEAVE_TASK_ACTIONS.has(target.dataset.action)) {
    flushTaskDraft();
    destroyTaskEditor();
  }

  switch (target.dataset.action) {
    case "start":
      state.quizLecture = target.dataset.lecture ? Number(target.dataset.lecture) : null;
      startQuiz(target.dataset.topic);
      break;
    case "open-lecture":
      openLecture(target.dataset.lecture);
      break;
    case "lecture-back":
      goHome();
      break;
    case "open-summary":
      openSummary(target.dataset.lecture);
      break;
    case "lecture-lock":
      openLectureLock(Number(target.dataset.lecture), target.dataset.lock || "lecture");
      break;
    case "summary-back":
      returnFromSummary();
      break;
    case "summary-locked-back":
      /* v0.191: из закрытого конспекта — только возврат к текущей лекции. */
      openLecture(target.dataset.lecture);
      break;
    case "mark-lecture-read": {
      /* Guard: у закрытой лекции прочтение игнорируется, данные не чистим. */
      const lecture = lectureState(Number(target.dataset.lecture));
      if (!lecture.unlocked) break;
      markLectureRead(Number(target.dataset.lecture));
      render();
      window.requestAnimationFrame(() => {
        const primary = app.querySelector(".summary-actions .btn--primary");
        if (primary && typeof primary.focus === "function") {
          primary.focus({ preventScroll: true });
        }
      });
      break;
    }
    case "lecture-exam":
      startExam(Number(target.dataset.lecture));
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
      /* C3: док — это openPractice(), а не navigateTo: при том же экране
         replaceState, фильтр «Все» и прокрутка в начало. */
      openPractice();
      break;
    case "nav-progress":
      navigateTo("progress");
      break;
    case "nav-explanation":
      navigateTo("explanation");
      break;
    case "open-explanation":
      openExplanation();
      break;
    case "open-explanation-section":
      openExplanationSection(target.dataset.section);
      break;
    case "open-explanation-mixed":
      openExplanationMixed();
      break;
    case "open-explanation-srs":
      openExplanationSrs();
      break;
    case "explanation-srs-select":
      selectExplanationSrsOption(Number(target.dataset.index));
      break;
    case "explanation-srs-check":
      checkExplanationSrsAnswer();
      break;
    case "explanation-srs-skip":
      skipExplanationSrs();
      break;
    case "explanation-srs-next":
      nextExplanationSrs();
      break;
    case "explanation-srs-hub":
      backToExplanationSrsHub();
      break;
    case "explanation-srs-home":
      goHomeFromExplanationSrs();
      break;
    case "explanation-mixed-select":
      selectExplanationMixedOption(Number(target.dataset.index));
      break;
    case "explanation-mixed-check":
      checkExplanationMixedAnswer();
      break;
    case "explanation-mixed-skip":
      skipExplanationMixed();
      break;
    case "explanation-mixed-next":
      nextExplanationMixed();
      break;
    case "explanation-mixed-retry":
      retryExplanationMixed();
      break;
    case "explanation-mixed-hub":
      backToExplanationMixedHub();
      break;
    case "explanation-mixed-home":
      goHomeFromExplanationMixed();
      break;
    case "open-explanation-set":
      openExplanationSet(target.dataset.set);
      break;
    case "open-explanation-code-set":
      openExplanationCodeSet(target.dataset.set);
      break;
    case "open-explanation-code-lines":
      openExplanationCodeLines(target.dataset.set);
      break;
    case "explanation-code-select":
      selectExplanationCodeOption(Number(target.dataset.index));
      break;
    case "explanation-code-check":
      checkExplanationCodeAnswer();
      break;
    case "explanation-code-skip":
      skipExplanationCode();
      break;
    case "explanation-code-next":
      nextExplanationCode();
      break;
    case "explanation-code-retry":
      retryExplanationCode();
      break;
    case "explanation-code-next-set":
      nextExplanationCodeSet();
      break;
    case "explanation-code-hub":
      backToExplanationCodeSection();
      break;
    case "open-explanation-phrase-set":
      openExplanationPhraseSet(target.dataset.set);
      break;
    case "explanation-phrase-mode":
      setExplanationPhraseMode(target.dataset.mode);
      break;
    case "explanation-phrase-select":
      selectExplanationPhraseOption(Number(target.dataset.index));
      break;
    case "explanation-phrase-reveal":
      revealExplanationPhraseCard();
      break;
    case "explanation-phrase-known":
      knownExplanationPhraseCard();
      break;
    case "explanation-phrase-again":
      againExplanationPhraseCard();
      break;
    case "explanation-phrase-check":
      checkExplanationPhraseAnswer();
      break;
    case "explanation-phrase-skip":
      skipExplanationPhrase();
      break;
    case "explanation-phrase-next":
      nextExplanationPhrase();
      break;
    case "explanation-phrase-retry":
      retryExplanationPhrase();
      break;
    case "explanation-phrase-next-set":
      nextExplanationPhraseSet();
      break;
    case "explanation-phrase-hub":
      backToExplanationPhraseSection();
      break;
    case "open-explanation-all":
      openExplanationAll();
      break;
    case "explanation-select":
      selectExplanationOption(Number(target.dataset.index));
      break;
    case "explanation-check":
      checkExplanationAnswer();
      break;
    case "explanation-skip":
      skipExplanation();
      break;
    case "explanation-next":
      nextExplanation();
      break;
    case "explanation-retry":
      retryExplanation();
      break;
    case "explanation-next-set":
      nextExplanationSet();
      break;
    case "explanation-hub":
      backToExplanationTermsSection();
      break;
    case "exit-progress":
      if (history.state && history.state.screen === "progress") history.back();
      else goHome();
      break;
    case "open-practice":
      openPractice();
      break;
    case "open-lecture-practice":
      openLecturePractice(target.dataset.lecture);
      break;
    case "open-practice-block":
      openPracticeBlock(target.dataset.block, target.dataset.focus || null);
      break;
    case "practice-filter": {
      /* Смена фильтра — replaceState (история не растёт), scrollTo(0,0),
         фокус на выбранном чипе после перерисовки (§3.5, AC-23/B17). */
      const filter = normalizePracticeFilter(target.dataset.filter);
      const same = filter === state.practiceFilter;
      state.practiceFilter = filter;
      if (!same) window.scrollTo(0, 0);
      history.replaceState(practiceHistoryEntry(state), "");
      render();
      window.requestAnimationFrame(() => {
        const chip =
          app.querySelector(`.practice-chip[data-filter="${filter}"]`) ||
          app.querySelector(`[data-action="practice-filter"][data-filter="${filter}"]`) ||
          app.querySelector("[data-screen-focus]");
        if (chip && typeof chip.focus === "function") {
          try {
            chip.focus({ preventScroll: true });
          } catch (error) {
            chip.focus();
          }
        }
      });
      break;
    }
    case "practice-continue":
      /* Тот же путь, что у строки: openTask снимет позицию/строку и запомнит
         practice-last; возврат — по истории на хаб в том же контексте. */
      openTask(target.dataset.task);
      break;
    case "open-task":
    case "next-task":
      openTask(
        target.dataset.task,
        target.dataset.lecture === undefined ? null : target.dataset.lecture,
        target.dataset.block === undefined ? null : target.dataset.block,
        { fromTask: target.dataset.action === "next-task" }
      );
      break;
    case "exit-practice":
      backFromPractice();
      break;
    case "exit-task":
      if (state.returnBlock) {
        if (history.state && history.state.screen === "task") {
          history.back();
        } else {
          state.screen = "block";
          state.practiceBlock = state.returnBlock;
          state.returnBlock = null;
          state.practiceId = null;
          state.returnLecture = null;
          render();
        }
        break;
      }
      if (state.returnLecture !== null && state.returnLecture !== undefined) {
        if (history.state && history.state.screen === "task") {
          history.back();
        } else {
          state.screen = "lecture";
          state.lectureId = state.returnLecture;
          state.returnLecture = null;
          render();
        }
        break;
      }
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
      if (!isTaskRunning() && showTaskSolution(state)) {
        toast("Решение вставлено — разберись, как оно работает");
      }
      break;
    }
    case "hide-solution": {
      /* «Скрыть и попробовать»: решение убирается, флаги сброшены, фокус — в
         редактор. Задача остаётся в очереди до чистого успеха (§7.2). */
      if (!isTaskRunning()) hideTaskSolution(state);
      break;
    }
    case "toggle-lesson": {
      /* Аккордеон групп тем: только DOM-тумблер, без render() и storage (3.5). */
      const lessonId = Number(target.dataset.lesson);
      if (Number.isFinite(lessonId)) toggleLessonGroup(lessonId);
      break;
    }
    case "reset-progress":
      showModal({
        sheet: true,
        title: "Сбросить прогресс?",
        body: '<p class="prg-sheet__lead">Ответы, прогресс тем, решённые задачи и интервальные повторения будут удалены. Это действие необратимо.</p><p class="prg-sheet__warn">Локально и в облаке Telegram — если синхронизация включена.</p>',
        actions: [
          { label: "Отмена" },
          { label: "Сбросить", variant: "danger", onClick: resetEverything },
        ],
        returnFocus: target,
      });
      break;
    case "reset-task": {
      const task = taskById(state.practiceId);
      if (!task || !getTaskEditor() || isTaskRunning()) break;
      /* код не менялся — сброс сразу, без листа (R-14) */
      if (!isTaskCodeModified()) {
        applyTaskStarter(state, { focus: false });
        break;
      }
      showModal({
        sheet: true,
        grab: true,
        title: "Сбросить код?",
        body: '<p class="modal__p">Код вернётся к заготовке. Изменения в редакторе будут потеряны.</p>',
        actions: [
          { label: "Отмена" },
          { label: "Сбросить", variant: "danger", onClick: () => applyTaskStarter(state) },
        ],
        returnFocus: app.querySelector(".code-editor"),
        onClose: () => {
          const editor = getTaskEditor();
          if (editor) editor.focusAt(editor.getCaret());
        },
      });
      break;
    }
    case "toggle-wrap":
      toggleTaskWrap();
      break;
    case "toggle-cond":
      toggleTaskCondition();
      break;
    case "toggle-diff":
      toggleTaskDiff();
      break;
    case "toggle-task-console":
      toggleTaskConsole();
      break;
    case "close-task-console":
      closeTaskConsole();
      break;
    case "focus-task-code":
      focusTaskCode(target.dataset.line);
      break;
    case "open-task-output":
      openTaskOutput();
      break;
    case "copy-task-output":
      copyTaskOutput();
      break;
    case "close-task-output":
      closeTaskOutputView();
      break;
    case "show-hint": {
      if (taskById(state.practiceId) && !isTaskRunning()) {
        flushTaskDraft();
        state.hintsShown += 1;
        render();
      }
      break;
    }
    case "review":
      state.quizLecture = null;
      startReview();
      break;
    case "resume": {
      const draft = loadDraft();
      if (draft && draft.topicId === target.dataset.topic) resumeDraft(draft);
      else {
        /* фолбэк без черновика — новый квиз, чужой лекции в шапке быть не должно */
        state.quizLecture = null;
        startQuiz(target.dataset.topic);
      }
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
      else {
        if (state.topicId === "all") state.quizLecture = null;
        startQuiz(state.topicId);
      }
      break;
    case "retry-mistakes":
      retryMistakes();
      break;
    case "toggle-mistake": {
      /* Аккордеон живёт только в DOM (A9): переключаем одну строку. */
      const row = target.closest(".mistake");
      if (!row) break;
      const open = row.classList.toggle("is-open");
      target.setAttribute("aria-expanded", String(open));
      const chevron = target.querySelector(".mistake__chev");
      if (chevron) chevron.textContent = open ? "⌃" : "⌄";
      syncMistakesToggle(target.closest(".mistakes"));
      break;
    }
    case "toggle-mistakes": {
      const section = target.closest(".mistakes");
      if (!section) break;
      const rows = [...section.querySelectorAll(".mistake")];
      const collapse = rows.some((row) => row.classList.contains("is-open"));
      rows.forEach((row) => {
        row.classList.toggle("is-open", !collapse);
        const button = row.querySelector(".mistake__row");
        if (button) button.setAttribute("aria-expanded", String(!collapse));
        const chevron = row.querySelector(".mistake__chev");
        if (chevron) chevron.textContent = collapse ? "⌄" : "⌃";
      });
      setMistakesToggle(target, !collapse);
      break;
    }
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

document.addEventListener("keydown", (event) => {
  if (isModalOpen()) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
    }
    return;
  }

  /* В «Разборе» клавиши 1–4/Enter не перехватываем: шорткаты остаются за
     квизом. Escape работает как back: сессия → свой раздел, раздел → hub,
     hub → главная. */
  if (event.key === "Escape") {
    if (state.screen === "explanation-mixed-session") {
      event.preventDefault();
      backToExplanationMixedHub();
      return;
    }
    if (state.screen === "explanation-srs-session") {
      event.preventDefault();
      backToExplanationSrsHub();
      return;
    }
    if (state.screen === "explanation-session") {
      event.preventDefault();
      backToExplanationTermsSection();
      return;
    }
    if (state.screen === "explanation-code-session") {
      event.preventDefault();
      backToExplanationCodeSection();
      return;
    }
    if (state.screen === "explanation-phrase-session") {
      event.preventDefault();
      backToExplanationPhraseSection();
      return;
    }
    if (state.screen === "explanation-section") {
      event.preventDefault();
      backToExplanationHub();
      return;
    }
    if (state.screen === "explanation") {
      event.preventDefault();
      goHome();
      return;
    }
    if (state.screen === "summary") {
      event.preventDefault();
      returnFromSummary();
      return;
    }
    if (state.screen === "lecture") {
      event.preventDefault();
      goHome();
      return;
    }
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
  destroyTaskEditor();
  saveDraft(state);
  stopTimer();
  closeModal();
  document.body.classList.remove("is-locked");

  const target = history.state && history.state.screen;

  /* Ушли с хаба не в задачу — возврат к строке/позиции больше не актуален. */
  if (target !== "practice" && target !== "task") {
    state.practiceLecture = null;
    state.practiceFilter = "all";
    state.practiceParent = null;
    state.practiceScrollY = null;
    state.practiceReturn = null;
  }

  if (
    target === "explanation" ||
    target === "explanation-section" ||
    target === "explanation-session" ||
    target === "explanation-code-session" ||
    target === "explanation-phrase-session" ||
    target === "explanation-mixed-session"
  ) {
    restoreExplanation(target, history.state || {});
    return;
  }
  if (target === "lecture") {
    state.screen = "lecture";
    state.lectureId = Number(history.state.lecture);
    render();
    return;
  }
  if (target === "summary") {
    state.screen = "summary";
    state.lectureId = Number(history.state.lecture);
    render();
    return;
  }
  if (target === "progress") {
    state.screen = "progress";
    render();
    return;
  }
  if (target === "practice") {
    /* §4.3: контекст/фильтр/родитель — из history.state, неизвестные
       значения нормализуются; практика лекции без задач → общий хаб (B22). */
    const context = practiceHistoryContext(history.state || {});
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
  if (target === "block") {
    state.screen = "block";
    state.practiceBlock = history.state.block ?? null;
    state.practiceId = null;
    state.returnLecture = null;
    state.returnBlock = null;
    state.blockFocus = history.state.focus ?? null;
    render();
    return;
  }
  if (target === "task") {
    const taskId = history.state.task ?? state.practiceId;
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
    state.returnLecture = history.state.returnLecture ?? null;
    state.returnBlock = history.state.returnBlock ?? null;
    state.practiceBlock = state.returnBlock;
    state.practiceLecture = history.state.practiceLecture ?? null;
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
});

document.querySelector('[data-action="home"]').addEventListener("click", (event) => {
  event.preventDefault();
  goHome();
});
};
