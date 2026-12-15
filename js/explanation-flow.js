/* Поток «Разбора»: hub → сессия набора → сводка → раздел «Термины».
   Прогресс пишется сразу после «Ответить» в отдельный ключ explanation.v1;
   пропуск ok/bad не пишет. Выход свободный: confirm и блокировок нет. */

import { EXPLANATION_SETS } from "./explanation-content.js?v=0.304";
import {
  explanationMixedQueue,
  explanationNextSetId,
  explanationSetQueue,
  explanationSummary,
  explanationUnlockedNow,
  isExplanationPreview,
} from "./explanation-state.js?v=0.304";
import { explanationLastSet, loadExplanation, explanationRecord, explanationSrsRecord, markPlanDone } from "./storage.js?v=0.304";

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app .question__text");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

export const createExplanationFlow = ({ state, render, announce }) => {
  const resetSession = () => {
    state.explanationSet = null;
    state.explanationQueue = [];
    state.explanationIndex = 0;
    state.explanationAnswers = [];
    state.explanationSelected = null;
    state.explanationChecked = false;
    state.explanationSkipped = false;
    state.explanationFinished = false;
  };

  /* Возврат в свой раздел: сначала история, если сессия была открыта из него,
     иначе замена записи. Пустой экран невозможен. */
  const gotoSection = () => {
    resetSession();
    state.screen = "explanation-section";
    state.explanationSection = "terms";
    history.replaceState({ screen: "explanation-section", section: "terms" }, "");
    render();
  };

  const backToSection = () => {
    if (
      history.state &&
      history.state.screen === "explanation-session" &&
      history.state.parent === "explanation-section" &&
      history.length > 1
    ) {
      history.back();
      return;
    }
    gotoSection();
  };

  const showHub = ({ push = false } = {}) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    resetSession();
    state.screen = "explanation";
    state.explanationSection = null;
    history[push ? "pushState" : "replaceState"]({ screen: "explanation" }, "");
    render();
  };

  /* Пересборка очереди на «Ещё раз» не должна плодить записи истории. */
  const startSession = (setId) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    /* Битый/потерянный набор: возвращаемся в раздел, а не оставляем пустую
       сессию. */
    if (setId !== "all" && !EXPLANATION_SETS.some((set) => set.id === setId)) {
      gotoSection();
      return;
    }

    const progress = loadExplanation();
    if (setId !== "all" && !isExplanationPreview()) explanationLastSet(setId);

    const previous = history.state || {};
    const parent =
      previous.screen === "explanation-section"
        ? "explanation-section"
        : previous.parent || null;

    state.screen = "explanation-session";
    state.explanationSection = "terms";
    state.explanationSet = setId;
    state.explanationQueue =
      setId === "all" ? explanationMixedQueue(progress) : explanationSetQueue(setId, progress);
    state.explanationIndex = 0;
    state.explanationAnswers = new Array(state.explanationQueue.length).fill(null);
    state.explanationSelected = null;
    state.explanationChecked = false;
    state.explanationSkipped = false;
    state.explanationFinished = false;

    if (!state.explanationQueue.length) {
      gotoSection();
      return;
    }

    const method =
      previous.screen === "explanation-session" ? "replaceState" : "pushState";
    history[method](
      {
        screen: "explanation-session",
        set: setId,
        section: "terms",
        ...(parent ? { parent } : {}),
      },
      ""
    );
    render();
  };

  const selectOption = (index) => {
    if (state.screen !== "explanation-session" || state.explanationFinished) return;
    if (state.explanationChecked) return;
    state.explanationSelected = index;
    render();
  };

  const question = () => state.explanationQueue[state.explanationIndex] || null;

  const checkAnswer = () => {
    if (state.screen !== "explanation-session" || state.explanationFinished) return;
    if (state.explanationChecked || state.explanationSelected === null) return;

    const current = question();
    if (!current) return;
    const ok = state.explanationSelected === current.correctIndex;
    state.explanationAnswers[state.explanationIndex] = { ok, selected: state.explanationSelected };
    state.explanationChecked = true;
    if (!isExplanationPreview()) {
      explanationRecord(current.termId, ok);
      explanationSrsRecord("term", current.termId, ok);
      /* #47: ответ в обычной сессии тоже закрывает пункт плана (C25). */
      markPlanDone("term", current.termId, Date.now(), state.planSessionDay || null, ok ? "ok" : "bad");
    }
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-session" || state.explanationFinished) return;
    if (state.explanationChecked) return;
    state.explanationAnswers[state.explanationIndex] = { skipped: true, selected: null, ok: false };
    state.explanationChecked = true;
    state.explanationSkipped = true;
    announce("Пропущено");
    render();
  };

  const next = () => {
    if (state.screen !== "explanation-session" || state.explanationFinished) return;
    if (!state.explanationChecked) return;

    if (state.explanationIndex + 1 < state.explanationQueue.length) {
      state.explanationIndex += 1;
      state.explanationSelected = null;
      state.explanationChecked = false;
      state.explanationSkipped = false;
      window.scrollTo(0, 0);
      render();
      focusQuestion();
      return;
    }

    state.explanationFinished = true;
    window.scrollTo(0, 0);
    render();
  };

  const retry = () => startSession(state.explanationSet);

  const nextSet = () => startSession(explanationNextSetId(state.explanationSet));

  const summary = () => explanationSummary(state.explanationAnswers);

  /* Сброс всего прогресса: экран закрывается вместе с гейтом. */
  const close = () => {
    resetSession();
    state.screen = "home";
    history.replaceState({ screen: "home" }, "");
    render();
  };

  return {
    showHub,
    startSession,
    selectOption,
    checkAnswer,
    skip,
    next,
    retry,
    nextSet,
    backToSection,
    summary,
    resetSession,
    close,
  };
};
