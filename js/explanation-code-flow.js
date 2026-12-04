/* Поток вкладки «Код»: хаб (вкладка «Код») → сессия из 5 сниппетов → сводка.
   Прогресс пишется сразу после «Ответить» в отдельный ключ
   explanation-code.v1; пропуск ok/bad не пишет. Все три сессии открыты:
   новых порогов и блокировок нет, вход ограничен общим гейтом «Разбора». */

import { EXPLANATION_CODE_SETS } from "./explanation-code-content.js?v=0.150";
import {
  explanationCodeNextSetId,
  explanationCodeSetQueue,
  explanationCodeSummary,
} from "./explanation-code-state.js?v=0.150";
import { explanationUnlockedNow, isExplanationPreview } from "./explanation-state.js?v=0.150";
import { explanationCodeLastSet, explanationCodeRecord } from "./storage.js?v=0.150";

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app .question__text");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

export const createExplanationCodeFlow = ({ state, render, announce }) => {
  const resetSession = () => {
    state.explanationCodeSet = null;
    state.explanationCodeQueue = [];
    state.explanationCodeIndex = 0;
    state.explanationCodeAnswers = [];
    state.explanationCodeSelected = null;
    state.explanationCodeChecked = false;
    state.explanationCodeSkipped = false;
    state.explanationCodeFinished = false;
  };

  /* Битый/потерянный набор из history.state или ручного вызова возвращает
     в хаб на вкладку «Код», а не оставляет пустой экран. */
  const backToHub = () => {
    if (history.state && history.state.screen === "explanation-code-session" && history.length > 1) {
      history.back();
      return;
    }
    resetSession();
    state.screen = "explanation";
    state.explanationTab = "code";
    history.replaceState({ screen: "explanation", tab: "code" }, "");
    render();
  };

  const startSession = (setId) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    if (!EXPLANATION_CODE_SETS.some((set) => set.id === setId)) {
      backToHub();
      return;
    }

    if (!isExplanationPreview()) explanationCodeLastSet(setId);

    state.screen = "explanation-code-session";
    state.explanationTab = "code";
    state.explanationCodeSet = setId;
    state.explanationCodeQueue = explanationCodeSetQueue(setId);
    state.explanationCodeIndex = 0;
    state.explanationCodeAnswers = new Array(state.explanationCodeQueue.length).fill(null);
    state.explanationCodeSelected = null;
    state.explanationCodeChecked = false;
    state.explanationCodeSkipped = false;
    state.explanationCodeFinished = false;

    const method =
      history.state && history.state.screen === "explanation-code-session" ? "replaceState" : "pushState";
    history[method]({ screen: "explanation-code-session", set: setId, tab: "code" }, "");
    render();
    focusQuestion();
  };

  const selectOption = (index) => {
    if (state.screen !== "explanation-code-session" || state.explanationCodeFinished) return;
    if (state.explanationCodeChecked) return;
    state.explanationCodeSelected = index;
    render();
  };

  const question = () => state.explanationCodeQueue[state.explanationCodeIndex] || null;

  const checkAnswer = () => {
    if (state.screen !== "explanation-code-session" || state.explanationCodeFinished) return;
    if (state.explanationCodeChecked || state.explanationCodeSelected === null) return;

    const current = question();
    if (!current) return;
    const ok = state.explanationCodeSelected === current.correctIndex;
    state.explanationCodeAnswers[state.explanationCodeIndex] = { ok, selected: state.explanationCodeSelected };
    state.explanationCodeChecked = true;
    if (!isExplanationPreview()) explanationCodeRecord(current.exerciseId, ok);
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-code-session" || state.explanationCodeFinished) return;
    if (state.explanationCodeChecked) return;
    state.explanationCodeAnswers[state.explanationCodeIndex] = { skipped: true, selected: null, ok: false };
    state.explanationCodeChecked = true;
    state.explanationCodeSkipped = true;
    announce("Пропущено");
    render();
  };

  const next = () => {
    if (state.screen !== "explanation-code-session" || state.explanationCodeFinished) return;
    if (!state.explanationCodeChecked) return;

    if (state.explanationCodeIndex + 1 < state.explanationCodeQueue.length) {
      state.explanationCodeIndex += 1;
      state.explanationCodeSelected = null;
      state.explanationCodeChecked = false;
      state.explanationCodeSkipped = false;
      window.scrollTo(0, 0);
      render();
      focusQuestion();
      return;
    }

    state.explanationCodeFinished = true;
    window.scrollTo(0, 0);
    render();
  };

  /* Пересборка очереди на «Ещё раз» не плодит записи истории. */
  const retry = () => startSession(state.explanationCodeSet);

  const nextSet = () => startSession(explanationCodeNextSetId(state.explanationCodeSet));

  const summary = () => explanationCodeSummary(state.explanationCodeAnswers);

  return {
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
  };
};
