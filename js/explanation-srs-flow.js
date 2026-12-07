/* Поток SRS-повторения «Разбора»: hub → очередь просроченных → сводка.
   Ответы обновляют обычный прогресс и расписание SRS; preview не пишет. */

import { explanationUnlockedNow, isExplanationPreview } from "./explanation-state.js?v=0.222";
import { explanationSrsQueue, explanationSrsSummary } from "./explanation-srs-state.js?v=0.222";
import {
  explanationRecord,
  explanationCodeRecord,
  explanationPhraseSituationRecord,
  explanationSrsRecord,
} from "./storage.js?v=0.222";

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app [data-question-focus]");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

export const createExplanationSrsFlow = ({ state, render, announce }) => {
  const resetSession = () => {
    state.explanationSrsQueue = [];
    state.explanationSrsIndex = 0;
    state.explanationSrsAnswers = [];
    state.explanationSrsSelected = null;
    state.explanationSrsChecked = false;
    state.explanationSrsSkipped = false;
    state.explanationSrsFinished = false;
  };

  const backToHub = () => {
    if (
      history.state &&
      history.state.screen === "explanation-srs-session" &&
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

    const queue = explanationSrsQueue();
    if (!queue.length) {
      backToHub();
      return;
    }

    const previous = history.state || {};
    const parent =
      previous.screen === "explanation"
        ? "explanation"
        : previous.screen === "explanation-srs-session" && previous.parent
          ? previous.parent
          : null;

    state.screen = "explanation-srs-session";
    state.explanationSection = null;
    state.explanationSrsQueue = queue;
    state.explanationSrsIndex = 0;
    state.explanationSrsAnswers = new Array(queue.length).fill(null);
    state.explanationSrsSelected = null;
    state.explanationSrsChecked = false;
    state.explanationSrsSkipped = false;
    state.explanationSrsFinished = false;

    const method =
      restore || previous.screen === "explanation-srs-session" ? "replaceState" : "pushState";
    history[method](
      { screen: "explanation-srs-session", ...(parent ? { parent } : {}) },
      ""
    );
    render();
    focusQuestion();
  };

  const current = () => state.explanationSrsQueue[state.explanationSrsIndex] || null;

  const selectOption = (index) => {
    if (state.screen !== "explanation-srs-session" || state.explanationSrsFinished) return;
    if (state.explanationSrsChecked) return;
    state.explanationSrsSelected = index;
    render();
  };

  const saveAnswer = (question, ok) => {
    if (isExplanationPreview()) return;
    if (question.kind === "term") {
      explanationRecord(question.termId, ok);
      explanationSrsRecord("term", question.termId, ok);
    } else if (question.kind === "code") {
      explanationCodeRecord(question.exerciseId, ok);
      explanationSrsRecord("code", question.exerciseId, ok);
    } else if (question.kind === "situation") {
      explanationPhraseSituationRecord(question.phraseId, ok);
      explanationSrsRecord("situation", question.phraseId, ok);
    }
  };

  const checkAnswer = () => {
    if (state.screen !== "explanation-srs-session" || state.explanationSrsFinished) return;
    if (state.explanationSrsChecked || state.explanationSrsSelected === null) return;

    const question = current();
    if (!question) return;
    const ok = state.explanationSrsSelected === question.correctIndex;
    state.explanationSrsAnswers[state.explanationSrsIndex] = {
      ok,
      selected: state.explanationSrsSelected,
      kind: question.kind,
    };
    state.explanationSrsChecked = true;
    saveAnswer(question, ok);
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-srs-session" || state.explanationSrsFinished) return;
    if (state.explanationSrsChecked) return;

    const question = current();
    if (!question) return;
    state.explanationSrsAnswers[state.explanationSrsIndex] = {
      skipped: true,
      selected: null,
      ok: false,
      kind: question.kind,
    };
    state.explanationSrsChecked = true;
    state.explanationSrsSkipped = true;
    announce("Пропущено");
    render();
  };

  const next = () => {
    if (state.screen !== "explanation-srs-session" || state.explanationSrsFinished) return;
    if (!state.explanationSrsChecked) return;

    if (state.explanationSrsIndex + 1 < state.explanationSrsQueue.length) {
      state.explanationSrsIndex += 1;
      state.explanationSrsSelected = null;
      state.explanationSrsChecked = false;
      state.explanationSrsSkipped = false;
      window.scrollTo(0, 0);
      render();
      focusQuestion();
      return;
    }

    state.explanationSrsFinished = true;
    window.scrollTo(0, 0);
    render();
  };

  const retry = () => startSession();

  const summary = () => explanationSrsSummary(state.explanationSrsAnswers);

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
