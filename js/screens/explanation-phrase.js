/* Раздел «Фразы» и экраны сессий.
   «Ситуации» — ситуация и 4 реальные фразы, «Карточки» — ситуация → эталон
   с самооценкой. Разминка из UI убрана: warmup-бакет остаётся в storage, но
   новый интерфейс его не показывает и не читает. Порции 9/9/9/8/8/8/8
   остаются данными; в интерфейсе подпись «Порция N» строится из order.
   Переиспользует компоненты «Разбора»: progressBar, option, feedback. */

import { EXPLANATION_PHRASE_SETS } from "../explanation-phrase-content.js?v=0.152";
import {
  EXPLANATION_PHRASE_MODES,
  explanationPhraseCardSummary,
  explanationPhraseCardsProgress,
  explanationPhraseModeTitle,
  explanationPhraseNextSetId,
  explanationPhraseProgress,
  explanationPhraseSet,
  explanationPhraseSummary,
  normalizeExplanationPhraseMode,
} from "../explanation-phrase-state.js?v=0.152";
import { loadExplanationPhrase } from "../storage.js?v=0.152";
import { escapeHtml, plural } from "../util.js?v=0.152";
import { isExplanationPreview } from "../explanation-state.js?v=0.152";
import { checkIcon } from "../icons.js?v=0.152";
import { progressBar } from "./explanation-code.js?v=0.152";

const LETTERS = ["A", "B", "C", "D"];

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const MODE_ICONS = { situations: "exam", cards: "review" };

const portionLabel = (set) => (set ? `Порция ${set.order}` : "Порция");

const sizesRange = () => {
  const sizes = EXPLANATION_PHRASE_SETS.map((set) => set.phraseIds.length);
  return `${Math.min(...sizes)}–${Math.max(...sizes)}`;
};

/* ---------- Экран раздела ---------- */

const modeProgressText = (mode, progress) =>
  mode === "cards"
    ? `${progress.viewed} из ${progress.total} просмотрено · знал ${progress.known}`
    : `${progress.overall} из ${progress.total} освоено`;

const modeCard = (mode, active, progress) => `
  <button class="phrase-mode${active ? " is-active" : ""}" type="button"
    data-action="explanation-phrase-mode" data-mode="${mode.id}" aria-pressed="${active}">
    <span class="phrase-mode__icon" aria-hidden="true">${checkIcon(MODE_ICONS[mode.id] || "all", 18)}</span>
    <span class="phrase-mode__body">
      <span class="phrase-mode__title">${escapeHtml(mode.title)}</span>
      <span class="phrase-mode__desc">${escapeHtml(mode.description)}</span>
      <span class="phrase-mode__progress">${escapeHtml(modeProgressText(mode.id, progress))}</span>
    </span>
    <span class="phrase-mode__arrow" aria-hidden="true">→</span>
  </button>`;

export const renderExplanationPhraseSection = ({ app, state }) => {
  const mode = normalizeExplanationPhraseMode(state && state.explanationPhraseMode);
  const situations = explanationPhraseProgress(loadExplanationPhrase());
  const cards = explanationPhraseCardsProgress(loadExplanationPhrase());
  const activeProgress = mode === "cards" ? cards : situations;
  const continueSet =
    activeProgress.sets.find((set) => set.id === activeProgress.continueSetId) ||
    activeProgress.sets[0];

  app.innerHTML = `
    <section class="explanation-section explanation-phrase-panel">
      ${previewNote()}
      <header class="lecture-head">
        <p class="lecture-kicker">Разбор · раздел</p>
        <h1 class="lecture-title" tabindex="-1" data-screen-focus>Фразы</h1>
        <p class="lecture-desc">${situations.total} ${plural(situations.total, "фраза", "фразы", "фраз")} для ситуаций: готовые формулировки и карточки для самопроверки.</p>
      </header>

      ${progressBar(situations.overall, situations.total, "Освоено", situations.overall === situations.total ? " block-progress--complete" : "")}
      <p class="block-note" role="note">Свободный режим: порции по ${sizesRange()} фраз, ошибки не блокируют. Прогресс хранится на этом устройстве.</p>

      <div class="explanation-primary">
        <button class="btn btn--primary" data-action="open-explanation-phrase-set" data-set="${continueSet.id}" data-mode="${mode}" type="button"
          aria-label="${escapeHtml(`Продолжить: ${explanationPhraseModeTitle(mode)}, ${portionLabel(continueSet)}`)}">
          Продолжить: ${escapeHtml(explanationPhraseModeTitle(mode))}
        </button>
      </div>

      <section class="block-group">
        <h2 class="section-title section-title--solo"><span>Режимы</span><span>свободный доступ</span></h2>
        <div class="phrase-modes">
          ${EXPLANATION_PHRASE_MODES.map((item) =>
            modeCard(item, item.id === mode, item.id === "cards" ? cards : situations)
          ).join("")}
        </div>
      </section>
    </section>`;
};

/* ---------- Сессия: общие части ---------- */

const sessionKicker = (state) => {
  const set = explanationPhraseSet(state.explanationPhraseSet);
  if (!set) return "";
  const mode = normalizeExplanationPhraseMode(state.explanationPhraseMode);
  return `${explanationPhraseModeTitle(mode)} · ${portionLabel(set)}`;
};

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.explanationPhraseChecked) {
    if (state.explanationPhraseSelected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (state.explanationPhraseSkipped) return classes.join(" ");
  if (option.ok) classes.push("is-correct");
  else if (state.explanationPhraseSelected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

const optionsHtml = (state, question) =>
  question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}"
              data-action="explanation-phrase-select"
              data-index="${index}"
              aria-pressed="${state.explanationPhraseSelected === index}"
              ${state.explanationPhraseChecked ? "disabled" : ""}>
        <span class="option__key"><span>${LETTERS[index]}</span></span>
        <span class="option__text">${escapeHtml(option.text)}</span>
      </button>`
    )
    .join("");

const correctOption = (question) =>
  question.options[question.correctIndex] || question.options.find((option) => option.ok) || null;

/* Фидбэк ситуаций: верная фраза и её группа. */
const phraseFeedbackHtml = (state, question) => {
  if (!state.explanationPhraseChecked) return "";
  const answer = state.explanationPhraseAnswers[state.explanationPhraseIndex];
  const skipped = state.explanationPhraseSkipped;
  const ok = Boolean(answer && answer.ok);
  const status = skipped ? "Пропущено" : ok ? "Верно" : "Неверно";
  const modifier = skipped ? "" : ok ? " is-ok" : " is-bad";
  const option = correctOption(question);

  return `
    <div class="feedback${modifier}">
      <div class="feedback__head"><span class="feedback__status">${status}</span></div>
      <div class="feedback__answer">
        <span class="feedback__label">Фраза</span>
        <p>${escapeHtml(option ? option.text : question.text)}</p>
      </div>
      <div class="feedback__answer">
        <span class="feedback__label">Группа</span>
        <p>${escapeHtml(question.groupTitle)}</p>
      </div>
    </div>`;
};

/* ---------- Сессия: ситуации ---------- */

const renderSituationQuestion = (app, state) => {
  const question = state.explanationPhraseQueue[state.explanationPhraseIndex];
  const total = state.explanationPhraseQueue.length;
  const percent = Math.round(((state.explanationPhraseIndex + 1) / total) * 100);
  const last = state.explanationPhraseIndex === total - 1;

  const actionButton = state.explanationPhraseChecked
    ? `<button class="btn btn--primary" data-action="explanation-phrase-next" type="button">${last ? "Результат" : "Далее"} →</button>`
    : `<button class="btn btn--primary" data-action="explanation-phrase-check" type="button" ${state.explanationPhraseSelected === null ? "disabled" : ""}>Ответить</button>`;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session">
      ${previewNote()}
      <p class="phrase-session__kicker">${escapeHtml(sessionKicker(state))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Ситуация ${state.explanationPhraseIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">Ситуация</div>
        <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.situation)}</h2>
        <p class="explanation-phrase-prompt">${escapeHtml(question.prompt)}</p>
        <div class="options">${optionsHtml(state, question)}</div>
        ${phraseFeedbackHtml(state, question)}
      </section>

      <div class="actions explanation-actions">
        ${
          state.explanationPhraseChecked
            ? actionButton
            : `<button class="btn" data-action="explanation-phrase-skip" type="button">Пропустить</button>${actionButton}`
        }
      </div>
    </section>`;
};

/* ---------- Сессия: карточки ---------- */

const renderCardQuestion = (app, state) => {
  const card = state.explanationPhraseQueue[state.explanationPhraseIndex];
  const total = state.explanationPhraseQueue.length;
  const percent = Math.round(((state.explanationPhraseIndex + 1) / total) * 100);

  let actions = "";
  if (state.explanationPhraseChecked) {
    const last = state.explanationPhraseIndex === total - 1;
    actions = `<button class="btn btn--primary" data-action="explanation-phrase-next" type="button">${last ? "Результат" : "Далее"} →</button>`;
  } else if (state.explanationPhraseRevealed) {
    actions = `
      <button class="btn phrase-card__known" data-action="explanation-phrase-known" type="button">Знал</button>
      <button class="btn" data-action="explanation-phrase-again" type="button">Ещё раз</button>`;
  } else {
    actions = `<button class="btn btn--primary" data-action="explanation-phrase-reveal" type="button">Показать эталон</button>`;
  }

  const reveal = state.explanationPhraseRevealed
    ? `
        <span class="phrase-card__divider" aria-hidden="true"></span>
        <span class="phrase-card__tag">Эталон</span>
        <p class="phrase-card__phrase">«${escapeHtml(card.text)}»</p>
        <p class="phrase-card__group">Группа · ${escapeHtml(card.groupTitle)}</p>`
    : `<p class="phrase-card__hint">Сначала проговори фразу вслух, потом открой эталон.</p>`;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-phrase-cards">
      ${previewNote()}
      <p class="phrase-session__kicker">${escapeHtml(sessionKicker(state))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Карточка ${state.explanationPhraseIndex + 1} из ${total}</span>
      </div>

      <p class="phrase-card__stage">Проговори вслух</p>
      <div class="phrase-card">
        <span class="phrase-card__tag">Ситуация</span>
        <h2 class="phrase-card__situation" tabindex="-1" data-question-focus>${escapeHtml(card.situation)}</h2>
        ${reveal}
      </div>

      <div class="actions explanation-actions explanation-phrase-cards__actions">${actions}</div>
      <p class="block-note" role="note">Карточки не блокируют прогресс — можно повторять.</p>
    </section>`;
};

/* ---------- Сводки ---------- */

const summaryActions = (nextSet) => `
  <div class="explanation-summary__actions">
    <button class="btn btn--primary" data-action="explanation-phrase-retry" type="button">Ещё раз</button>
    ${
      nextSet
        ? `<button class="btn" data-action="explanation-phrase-next-set" type="button">Следующая: ${portionLabel(nextSet)} →</button>`
        : ""
    }
    <button class="btn" data-action="explanation-phrase-hub" type="button">К порциям</button>
  </div>`;

const renderSituationsSummary = ({ app, state, set, nextSet }) => {
  const summary = explanationPhraseSummary(state.explanationPhraseAnswers);
  const progress = explanationPhraseProgress(loadExplanationPhrase());
  const complete = summary.correct === summary.total && summary.total > 0;
  const allDone = progress.overall === progress.total;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Ситуации · ${portionLabel(set)}</p>
        <h1 class="lecture-title">Верно ${summary.correct} из ${summary.total}</h1>
        <div class="lecture-meta">
          <span>верно ${summary.correct}</span>
          <span>ошибок ${summary.wrong}</span>
          <span>пропущено ${summary.skipped}</span>
        </div>
      </header>

      ${previewNote()}
      ${progressBar(summary.correct, summary.total, "Верно", complete ? " block-progress--complete" : "")}
      <p class="block-note${allDone ? " block-note--done" : ""}" role="note">${
        allDone
          ? `Все ${progress.total} фраз разобраны.`
          : "Ошибки не блокируют: порцию можно пройти ещё раз или открыть другую — доступ свободный."
      }</p>

      ${summaryActions(nextSet)}
    </section>`;
};

const renderCardsSummary = ({ app, state, set, nextSet }) => {
  const summary = explanationPhraseCardSummary(state.explanationPhraseAnswers);
  const progress = explanationPhraseCardsProgress(loadExplanationPhrase());
  const complete = summary.known === summary.total && summary.total > 0;
  const allDone = progress.viewed === progress.total;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Карточки · ${portionLabel(set)}</p>
        <h1 class="lecture-title">Знал ${summary.known} из ${summary.total}</h1>
        <div class="lecture-meta">
          <span>знал ${summary.known}</span>
          <span>ещё раз ${summary.again}</span>
        </div>
      </header>

      ${previewNote()}
      ${progressBar(summary.known, summary.total, "Знал", complete ? " block-progress--complete" : "")}
      <p class="block-note${allDone ? " block-note--done" : ""}" role="note">${
        allDone
          ? `Все ${progress.total} карточек просмотрены.`
          : "Карточки — самооценка: mastery не начисляется, можно повторять сколько угодно."
      }</p>

      ${summaryActions(nextSet)}
    </section>`;
};

export const renderExplanationPhraseSession = ({ app, state }) => {
  const mode = normalizeExplanationPhraseMode(state.explanationPhraseMode);
  const set = explanationPhraseSet(state.explanationPhraseSet);
  const nextSet = explanationPhraseSet(explanationPhraseNextSetId(state.explanationPhraseSet));

  if (state.explanationPhraseFinished) {
    if (mode === "cards") renderCardsSummary({ app, state, set, nextSet });
    else renderSituationsSummary({ app, state, set, nextSet });
    return;
  }

  const question = state.explanationPhraseQueue[state.explanationPhraseIndex];
  if (!question) {
    app.innerHTML = `
      <section class="explanation-session explanation-phrase-session">
        <div class="lecture-locked">Сессия не найдена — вернись к порциям.</div>
        <button class="btn" data-action="explanation-phrase-hub" type="button">К порциям</button>
      </section>`;
    return;
  }

  if (mode === "cards") renderCardQuestion(app, state);
  else renderSituationQuestion(app, state);
};
