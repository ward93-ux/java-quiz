/* Поток вкладки «Фразы»: хаб (вкладка «Фразы») → сессия из 8–9 фраз →
   сводка. Прогресс пишется сразу после «Ответить» в отдельный ключ
   explanation-phrase.v1; пропуск ok/bad не пишет. Все семь сессий открыты:
   новых порогов и блокировок нет, вход ограничен общим гейтом «Разбора». */

import { EXPLANATION_PHRASE_SETS } from "./explanation-phrase-content.js?v=0.150";
import {
  explanationPhraseNextSetId,
  explanationPhraseSetQueue,
  explanationPhraseSummary,
} from "./explanation-phrase-state.js?v=0.150";
import { explanationUnlockedNow, isExplanationPreview } from "./explanation-state.js?v=0.150";
import { explanationPhraseLastSet, explanationPhraseRecord } from "./storage.js?v=0.150";

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app .question__text");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

export const createExplanationPhraseFlow = ({ state, render, announce }) => {
  const resetSession = () => {
    state.explanationPhraseSet = null;
    state.explanationPhraseQueue = [];
    state.explanationPhraseIndex = 0;
    state.explanationPhraseAnswers = [];
    state.explanationPhraseSelected = null;
    state.explanationPhraseChecked = false;
    state.explanationPhraseSkipped = false;
    state.explanationPhraseFinished = false;
  };

  /* Битый/потерянный набор из history.state или ручного вызова возвращает
     в хаб на вкладку «Фразы», а не оставляет пустой экран. */
  const backToHub = () => {
    if (history.state && history.state.screen === "explanation-phrase-session" && history.length > 1) {
      history.back();
      return;
    }
    resetSession();
    state.screen = "explanation";
    state.explanationTab = "phrases";
    history.replaceState({ screen: "explanation", tab: "phrases" }, "");
    render();
  };

  const startSession = (setId) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    if (!EXPLANATION_PHRASE_SETS.some((set) => set.id === setId)) {
      backToHub();
      return;
    }

    if (!isExplanationPreview()) explanationPhraseLastSet(setId);

    state.screen = "explanation-phrase-session";
    state.explanationTab = "phrases";
    state.explanationPhraseSet = setId;
    state.explanationPhraseQueue = explanationPhraseSetQueue(setId);
    state.explanationPhraseIndex = 0;
    state.explanationPhraseAnswers = new Array(state.explanationPhraseQueue.length).fill(null);
    state.explanationPhraseSelected = null;
    state.explanationPhraseChecked = false;
    state.explanationPhraseSkipped = false;
    state.explanationPhraseFinished = false;

    const method =
      history.state && history.state.screen === "explanation-phrase-session" ? "replaceState" : "pushState";
    history[method]({ screen: "explanation-phrase-session", set: setId, tab: "phrases" }, "");
    render();
    focusQuestion();
  };

  const selectOption = (index) => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (state.explanationPhraseChecked) return;
    state.explanationPhraseSelected = index;
    render();
  };

  const question = () => state.explanationPhraseQueue[state.explanationPhraseIndex] || null;

  const checkAnswer = () => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (state.explanationPhraseChecked || state.explanationPhraseSelected === null) return;

    const current = question();
    if (!current) return;
    const ok = state.explanationPhraseSelected === current.correctIndex;
    state.explanationPhraseAnswers[state.explanationPhraseIndex] = { ok, selected: state.explanationPhraseSelected };
    state.explanationPhraseChecked = true;
    if (!isExplanationPreview()) explanationPhraseRecord(current.phraseId, ok);
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (state.explanationPhraseChecked) return;
    state.explanationPhraseAnswers[state.explanationPhraseIndex] = { skipped: true, selected: null, ok: false };
    state.explanationPhraseChecked = true;
    state.explanationPhraseSkipped = true;
    announce("Пропущено");
    render();
  };

  const next = () => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (!state.explanationPhraseChecked) return;

    if (state.explanationPhraseIndex + 1 < state.explanationPhraseQueue.length) {
      state.explanationPhraseIndex += 1;
      state.explanationPhraseSelected = null;
      state.explanationPhraseChecked = false;
      state.explanationPhraseSkipped = false;
      window.scrollTo(0, 0);
      render();
      focusQuestion();
      return;
    }

    state.explanationPhraseFinished = true;
    window.scrollTo(0, 0);
    render();
  };

  /* Пересборка очереди на «Ещё раз» не плодит записи истории. */
  const retry = () => startSession(state.explanationPhraseSet);

  const nextSet = () => startSession(explanationPhraseNextSetId(state.explanationPhraseSet));

  const summary = () => explanationPhraseSummary(state.explanationPhraseAnswers);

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
