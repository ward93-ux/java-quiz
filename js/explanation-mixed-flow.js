/* Поток смешанной мини-сессии «5 минут»: hub → 7 шагов → сводка.
   Сессия ничего не сохраняет: здесь нет ни одного storage-writer'а и нет
   lastSetId. В preview ведёт себя так же — просто живёт в памяти экрана. */

import { explanationUnlockedNow } from "./explanation-state.js?v=0.232";
import { explanationMixedQueue, explanationMixedSummary } from "./explanation-mixed-state.js?v=0.232";

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app [data-question-focus]");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

export const createExplanationMixedFlow = ({ state, render, announce }) => {
  const resetSession = () => {
    state.explanationMixedQueue = [];
    state.explanationMixedIndex = 0;
    state.explanationMixedAnswers = [];
    state.explanationMixedSelected = null;
    state.explanationMixedChecked = false;
    state.explanationMixedSkipped = false;
    state.explanationMixedFinished = false;
  };

  const backToHub = () => {
    if (
      history.state &&
      history.state.screen === "explanation-mixed-session" &&
      history.state.parent === "explanation" &&
      history.length > 1
    ) {
      history.back();
      return;
    }
    resetSession();
    state.screen = "explanation";
    state.explanationSection = null;
    history.replaceState({ screen: "explanation" }, "");
    render();
  };

  const goHome = () => {
    resetSession();
    state.screen = "home";
    state.explanationSection = null;
    history.replaceState({ screen: "home" }, "");
    render();
  };

  const startSession = ({ restore = false } = {}) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }

    const queue = explanationMixedQueue();
    if (!queue.length) {
      backToHub();
      return;
    }

    const previous = history.state || {};
    const parent =
      previous.screen === "explanation"
        ? "explanation"
        : previous.screen === "explanation-mixed-session" && previous.parent
          ? previous.parent
          : null;

    state.screen = "explanation-mixed-session";
    state.explanationSection = null;
    state.explanationMixedQueue = queue;
    state.explanationMixedIndex = 0;
    state.explanationMixedAnswers = new Array(queue.length).fill(null);
    state.explanationMixedSelected = null;
    state.explanationMixedChecked = false;
    state.explanationMixedSkipped = false;
    state.explanationMixedFinished = false;
    state.explanationMixedDone = 0;

    const method =
      restore || previous.screen === "explanation-mixed-session" ? "replaceState" : "pushState";
    history[method](
      { screen: "explanation-mixed-session", ...(parent ? { parent } : {}) },
      ""
    );
    render();
    focusQuestion();
  };

  const current = () => state.explanationMixedQueue[state.explanationMixedIndex] || null;

  const selectOption = (index) => {
    if (state.screen !== "explanation-mixed-session" || state.explanationMixedFinished) return;
    if (state.explanationMixedChecked) return;
    state.explanationMixedSelected = index;
    render();
  };

  const checkAnswer = () => {
    if (state.screen !== "explanation-mixed-session" || state.explanationMixedFinished) return;
    if (state.explanationMixedChecked || state.explanationMixedSelected === null) return;

    const question = current();
    if (!question) return;
    const ok = state.explanationMixedSelected === question.correctIndex;
    state.explanationMixedAnswers[state.explanationMixedIndex] = {
      ok,
      selected: state.explanationMixedSelected,
      kind: question.kind,
    };
    state.explanationMixedChecked = true;
    state.explanationMixedDone = Math.min(
      state.explanationMixedQueue.length,
      state.explanationMixedIndex + 1
    );
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-mixed-session" || state.explanationMixedFinished) return;
    if (state.explanationMixedChecked) return;

    const question = current();
    if (!question) return;
    state.explanationMixedAnswers[state.explanationMixedIndex] = {
      skipped: true,
      selected: null,
      ok: false,
      kind: question.kind,
    };
    state.explanationMixedChecked = true;
    state.explanationMixedSkipped = true;
    state.explanationMixedDone = Math.min(
      state.explanationMixedQueue.length,
      state.explanationMixedIndex + 1
    );
    announce("Пропущено");
    render();
  };

  const next = () => {
    if (state.screen !== "explanation-mixed-session" || state.explanationMixedFinished) return;
    if (!state.explanationMixedChecked) return;

    if (state.explanationMixedIndex + 1 < state.explanationMixedQueue.length) {
      state.explanationMixedIndex += 1;
      state.explanationMixedSelected = null;
      state.explanationMixedChecked = false;
      state.explanationMixedSkipped = false;
      window.scrollTo(0, 0);
      render();
      focusQuestion();
      return;
    }

    state.explanationMixedFinished = true;
    window.scrollTo(0, 0);
    render();
  };

  /* «Ещё 5 минут»: пересборка очереди без новой записи истории. */
  const retry = () => startSession();

  const summary = () => explanationMixedSummary(state.explanationMixedAnswers);

  return {
    startSession,
    selectOption,
    checkAnswer,
    skip,
    next,
    retry,
    summary,
    backToHub,
    goHome,
    resetSession,
  };
};
