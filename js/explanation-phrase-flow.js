/* Поток вкладки «Фразы»: хаб с тремя режимами → сессия → сводка.
   «Ситуации» — основной режим с mastery (ok > 0), «Карточки» — самооценка
   known/again без mastery, «Разминка» — старый формат фраза → группа, только
   точность. Прогресс пишется в локальный ключ explanation-phrase.v2 сразу
   после действия; пропуск ничего не пишет. В preview (?preview=phrases) ни
   одно действие не создаёт ключ — единственная точка гарда ниже. Все семь
   сессий открыты: новых порогов и блокировок нет, вход ограничен общим
   гейтом «Разбора». */

import { EXPLANATION_PHRASE_SETS } from "./explanation-phrase-content.js?v=0.151";
import {
  EXPLANATION_PHRASE_MODES,
  explanationPhraseCardQueue,
  explanationPhraseCardSummary,
  explanationPhraseNextSetId,
  explanationPhraseSetSituationQueue,
  explanationPhraseSetQueue,
  explanationPhraseSummary,
  normalizeExplanationPhraseMode,
} from "./explanation-phrase-state.js?v=0.151";
import { explanationUnlockedNow, isExplanationPreview } from "./explanation-state.js?v=0.151";
import {
  explanationPhraseCardRecord,
  explanationPhraseLastSet,
  explanationPhraseSituationRecord,
  explanationPhraseWarmupRecord,
} from "./storage.js?v=0.151";

const SET_IDS = new Set(EXPLANATION_PHRASE_SETS.map((set) => set.id));

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app [data-question-focus]");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

const buildQueue = (setId, mode) => {
  if (mode === "cards") return explanationPhraseCardQueue(setId);
  if (mode === "warmup") return explanationPhraseSetQueue(setId);
  return explanationPhraseSetSituationQueue(setId);
};

export const createExplanationPhraseFlow = ({ state, render, announce }) => {
  const hubHistory = (mode) => ({ screen: "explanation", tab: "phrases", phraseMode: mode });

  const resetSession = () => {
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

  /* Битый/потерянный набор из history.state или ручного вызова возвращает
     в хаб на вкладку «Фразы» с текущим режимом, а не оставляет пустой экран. */
  const backToHub = () => {
    if (history.state && history.state.screen === "explanation-phrase-session" && history.length > 1) {
      history.back();
      return;
    }
    resetSession();
    state.screen = "explanation";
    state.explanationTab = "phrases";
    history.replaceState(hubHistory(state.explanationPhraseMode), "");
    render();
  };

  /* Переключение режима в хабе: только replaceState и память, без записи
     прогресса и без новой записи истории. */
  const setMode = (mode) => {
    if (state.screen !== "explanation" || state.explanationTab !== "phrases") return;
    const value = normalizeExplanationPhraseMode(mode);
    if (value === state.explanationPhraseMode) return;
    state.explanationPhraseMode = value;
    history.replaceState(hubHistory(value), "");
    render();
  };

  const startSession = (setId, mode = state.explanationPhraseMode) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    const value = normalizeExplanationPhraseMode(mode);
    if (!SET_IDS.has(setId)) {
      backToHub();
      return;
    }

    const queue = buildQueue(setId, value);
    if (!queue.length) {
      backToHub();
      return;
    }

    /* Единственная точка записи lastSetId; в preview ключ не создаётся. */
    if (!isExplanationPreview()) explanationPhraseLastSet(setId);

    state.screen = "explanation-phrase-session";
    state.explanationTab = "phrases";
    state.explanationPhraseMode = value;
    state.explanationPhraseSet = setId;
    state.explanationPhraseQueue = queue;
    state.explanationPhraseIndex = 0;
    state.explanationPhraseAnswers = new Array(queue.length).fill(null);
    state.explanationPhraseSelected = null;
    state.explanationPhraseChecked = false;
    state.explanationPhraseSkipped = false;
    state.explanationPhraseFinished = false;
    state.explanationPhraseRevealed = false;

    const method =
      history.state && history.state.screen === "explanation-phrase-session"
        ? "replaceState"
        : "pushState";
    history[method](
      { screen: "explanation-phrase-session", set: setId, mode: value, tab: "phrases" },
      ""
    );
    render();
    focusQuestion();
  };

  const current = () => state.explanationPhraseQueue[state.explanationPhraseIndex] || null;

  const selectOption = (index) => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (state.explanationPhraseMode === "cards") return;
    if (state.explanationPhraseChecked) return;
    state.explanationPhraseSelected = index;
    render();
  };

  /* Ситуации и разминка: ответ пишет свой бакет. */
  const checkAnswer = () => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (state.explanationPhraseMode === "cards") return;
    if (state.explanationPhraseChecked || state.explanationPhraseSelected === null) return;

    const question = current();
    if (!question) return;
    const ok = state.explanationPhraseSelected === question.correctIndex;
    state.explanationPhraseAnswers[state.explanationPhraseIndex] = {
      ok,
      selected: state.explanationPhraseSelected,
    };
    state.explanationPhraseChecked = true;
    if (!isExplanationPreview()) {
      if (state.explanationPhraseMode === "warmup") {
        explanationPhraseWarmupRecord(question.phraseId, ok);
      } else {
        explanationPhraseSituationRecord(question.phraseId, ok);
      }
    }
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  /* Карточки: «Показать эталон» ничего не пишет. */
  const revealCard = () => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseMode !== "cards") return;
    if (state.explanationPhraseFinished || state.explanationPhraseChecked) return;
    if (state.explanationPhraseRevealed) return;
    state.explanationPhraseRevealed = true;
    announce("Эталон открыт");
    render();
  };

  const rateCard = (known) => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseMode !== "cards") return;
    if (state.explanationPhraseFinished || state.explanationPhraseChecked) return;
    if (!state.explanationPhraseRevealed) return;

    const card = current();
    if (!card) return;
    state.explanationPhraseAnswers[state.explanationPhraseIndex] = { known: Boolean(known) };
    state.explanationPhraseChecked = true;
    if (!isExplanationPreview()) explanationPhraseCardRecord(card.phraseId, Boolean(known));
    announce(known ? "Знал" : "Ещё раз");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-phrase-session" || state.explanationPhraseFinished) return;
    if (state.explanationPhraseMode === "cards") return;
    if (state.explanationPhraseChecked) return;
    state.explanationPhraseAnswers[state.explanationPhraseIndex] = {
      skipped: true,
      selected: null,
      ok: false,
    };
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
      state.explanationPhraseRevealed = false;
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
  const retry = () => startSession(state.explanationPhraseSet, state.explanationPhraseMode);

  const nextSet = () =>
    startSession(explanationPhraseNextSetId(state.explanationPhraseSet), state.explanationPhraseMode);

  const summary = () =>
    state.explanationPhraseMode === "cards"
      ? explanationPhraseCardSummary(state.explanationPhraseAnswers)
      : explanationPhraseSummary(state.explanationPhraseAnswers);

  return {
    modes: EXPLANATION_PHRASE_MODES,
    setMode,
    startSession,
    selectOption,
    checkAnswer,
    revealCard,
    cardKnown: () => rateCard(true),
    cardAgain: () => rateCard(false),
    skip,
    next,
    retry,
    nextSet,
    backToHub,
    summary,
    resetSession,
  };
};
