/* Поток раздела «Код»: экран раздела → сессия из 5 сниппетов → сводка.
   Прогресс пишется сразу после «Ответить» в отдельный ключ
   explanation-code.v1; пропуск ok/bad не пишет. Все три сессии открыты:
   новых порогов и блокировок нет, вход ограничен общим гейтом «Разбора». */

import { EXPLANATION_CODE_SETS } from "./explanation-code-content.js?v=0.297";
import {
  explanationCodeNextSetId,
  explanationCodeSetQueue,
  explanationCodeLineSetQueue,
  explanationCodeSummary,
} from "./explanation-code-state.js?v=0.297";
import { explanationUnlockedNow, isExplanationPreview } from "./explanation-state.js?v=0.297";
import { explanationCodeLastSet, explanationCodeRecord, explanationSrsRecord, markPlanDone } from "./storage.js?v=0.297";

const focusQuestion = () => {
  window.requestAnimationFrame(() => {
    const heading = document.querySelector("#app .question__text");
    if (heading && typeof heading.focus === "function") heading.focus();
  });
};

export const createExplanationCodeFlow = ({ state, render, announce, returnToPlan }) => {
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

  const gotoSection = () => {
    resetSession();
    state.screen = "explanation-section";
    state.explanationSection = "code";
    history.replaceState({ screen: "explanation-section", section: "code" }, "");
    render();
  };

  /* Битый/потерянный набор из history.state или ручного вызова возвращает
     в раздел «Код», а не оставляет пустой экран. */
  const backToSection = () => {
    /* #128: из пункта плана Back — шит «Выйти из плана?», сессия цела. */
    if (state.explanationCodeReturnTo === "plan" && typeof returnToPlan === "function") {
      returnToPlan({ exit: true });
      return;
    }
    if (
      history.state &&
      history.state.screen === "explanation-code-session" &&
      history.state.parent === "explanation-section" &&
      history.length > 1
    ) {
      history.back();
      return;
    }
    gotoSection();
  };

  const startSession = (setId, variant = "output", options = {}) => {
    if (!explanationUnlockedNow()) {
      state.screen = "home";
      history.replaceState({ screen: "home" }, "");
      render();
      return;
    }
    if (!EXPLANATION_CODE_SETS.some((set) => set.id === setId)) {
      gotoSection();
      return;
    }

    if (!isExplanationPreview()) explanationCodeLastSet(setId);

    const previous = history.state || {};
    const parent =
      previous.screen === "explanation-section"
        ? "explanation-section"
        : previous.parent || null;

    state.screen = "explanation-code-session";
    state.explanationSection = "code";
    state.explanationCodeSet = setId;
    state.explanationCodeVariant = variant === "lines" ? "lines" : "output";
    state.explanationCodeQueue =
      Array.isArray(options.queue) && options.queue.length
        ? options.queue.slice()
        : state.explanationCodeVariant === "lines"
          ? explanationCodeLineSetQueue(setId)
          : explanationCodeSetQueue(setId);
    state.explanationCodeIndex = 0;
    state.explanationCodeAnswers = new Array(state.explanationCodeQueue.length).fill(null);
    state.explanationCodeSelected = null;
    state.explanationCodeChecked = false;
    state.explanationCodeSkipped = false;
    state.explanationCodeFinished = false;
    state.explanationCodeReturnTo = options.returnTo || null;

    if (!state.explanationCodeQueue.length) {
      gotoSection();
      return;
    }

    const method =
      previous.screen === "explanation-code-session" ? "replaceState" : "pushState";
    history[method](
      {
        screen: "explanation-code-session",
        set: setId,
        variant: state.explanationCodeVariant,
        section: "code",
        ...(parent ? { parent } : {}),
      },
      ""
    );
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
    if (!isExplanationPreview()) {
      explanationCodeRecord(current.exerciseId, ok);
      explanationSrsRecord("code", current.exerciseId, ok);
      markPlanDone(
        "code",
        current.exerciseId,
        Date.now(),
        state.planSessionDay || null,
        ok ? "ok" : "bad"
      );
    }
    announce(ok ? "Верно" : "Неверно");
    render();
  };

  const skip = () => {
    if (state.screen !== "explanation-code-session" || state.explanationCodeFinished) return;
    if (state.explanationCodeChecked) return;
    /* #128: пропуск не закрывает пункт плана, поэтому в прогоне его нет. */
    if (state.explanationCodeReturnTo === "plan") return;
    state.explanationCodeAnswers[state.explanationCodeIndex] = { skipped: true, selected: null, ok: false };
    state.explanationCodeChecked = true;
    state.explanationCodeSkipped = true;
    announce("Пропущено");
    render();
  };

  const next = () => {
    if (state.screen !== "explanation-code-session" || state.explanationCodeFinished) return;
    if (!state.explanationCodeChecked) return;

    /* #128: сводку сессии в плане не показываем. */
    if (state.explanationCodeReturnTo === "plan" && typeof returnToPlan === "function") {
      returnToPlan({ advance: true });
      return;
    }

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
  const retry = () => startSession(state.explanationCodeSet, state.explanationCodeVariant || "output");

  const nextSet = () =>
    startSession(explanationCodeNextSetId(state.explanationCodeSet), state.explanationCodeVariant || "output");

  const summary = () => explanationCodeSummary(state.explanationCodeAnswers);

  return {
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
  };
};
