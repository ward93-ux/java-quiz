/* Поток «Разбора»: хаб → сессия набора → сводка → хаб.
   Прогресс пишется сразу после «Ответить» в отдельный ключ explanation.v1;
   пропуск ok/bad не пишет. Выход свободный: confirm и блокировок нет. */

import { EXPLANATION_SETS } from "./explanation-content.js?v=0.149";
import {
  explanationMixedQueue,
  explanationNextSetId,
  explanationSetQueue,
  explanationSummary,
  explanationUnlockedNow,
  isExplanationPreview,
} from "./explanation-state.js?v=0.149";
import { explanationLastSet, loadExplanation, explanationRecord } from "./storage.js?v=0.149";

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

  const showHub = ({ push = false } = {}) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    const method =
      push || !(history.state && history.state.screen === "explanation") ? "pushState" : "replaceState";
    resetSession();
    state.screen = "explanation";
    history[method]({ screen: "explanation", tab: state.explanationTab || "terms" }, "");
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
    /* Битый/потерянный набор из history.state: возвращаемся в хаб, а не
       оставляем пустой экран сессии. */
    if (setId !== "all" && !EXPLANATION_SETS.some((set) => set.id === setId)) {
      state.screen = "explanation";
      history.replaceState({ screen: "explanation" }, "");
      render();
      return;
    }

    const progress = loadExplanation();
    if (setId !== "all" && !isExplanationPreview()) explanationLastSet(setId);

    state.screen = "explanation-session";
    state.explanationSet = setId;
    state.explanationQueue =
      setId === "all" ? explanationMixedQueue(progress) : explanationSetQueue(setId, progress);
    state.explanationIndex = 0;
    state.explanationAnswers = new Array(state.explanationQueue.length).fill(null);
    state.explanationSelected = null;
    state.explanationChecked = false;
    state.explanationSkipped = false;
    state.explanationFinished = false;

    const method =
      history.state && history.state.screen === "explanation-session" ? "replaceState" : "pushState";
    history[method]({ screen: "explanation-session", set: setId }, "");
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
    if (!isExplanationPreview()) explanationRecord(current.termId, ok);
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

  const backToHub = () => {
    if (history.state && history.state.screen === "explanation-session" && history.length > 1) {
      history.back();
      return;
    }
    resetSession();
    state.screen = "explanation";
    history.replaceState({ screen: "explanation", tab: state.explanationTab || "terms" }, "");
    render();
  };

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
    backToHub,
    summary,
    resetSession,
    close,
  };
};
