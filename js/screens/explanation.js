/* Экраны «Разбора»: хаб с вкладками «Термины»/«Код»/«Фразы», сессия
   терминов и сводка. Вкладки «Код» и «Фразы» — отдельные панели из
   screens/explanation-code.js и screens/explanation-phrase.js. */

import {
  EXPLANATION_AFTER_LECTURE_ID,
  EXPLANATION_SETS,
  EXPLANATION_TERMS,
} from "../explanation-content.js?v=0.151";
import {
  explanationNextSetId,
  explanationProgress,
  explanationSet,
  explanationSummary,
  isExplanationPreview,
} from "../explanation-state.js?v=0.151";
import { EXPLANATION_CODE_EXERCISES } from "../explanation-code-content.js?v=0.151";
import { EXPLANATION_PHRASES } from "../explanation-phrase-content.js?v=0.151";
import { loadExplanation } from "../storage.js?v=0.151";
import { escapeHtml, plural } from "../util.js?v=0.151";
import { progressBar, renderExplanationCodePanel } from "./explanation-code.js?v=0.151";
import { renderExplanationPhrasePanel } from "./explanation-phrase.js?v=0.151";

const LETTERS = ["A", "B", "C", "D"];

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const SET_STATUS = { none: "не начат", progress: "в процессе", done: "пройден" };

const sessionLabel = (setId) =>
  setId === "all" ? "Все термины" : (explanationSet(setId) || EXPLANATION_SETS[0]).title;

const tabsHtml = (tab) => `
  <div class="explanation-tabs" role="tablist" aria-label="Разбор">
    <button class="explanation-tab${tab === "terms" ? " is-active" : ""}" role="tab" type="button"
      id="explanation-tab-terms" data-action="explanation-tab" data-tab="terms"
      aria-selected="${tab === "terms"}" aria-controls="explanation-panel-terms">Термины</button>
    <button class="explanation-tab${tab === "code" ? " is-active" : ""}" role="tab" type="button"
      id="explanation-tab-code" data-action="explanation-tab" data-tab="code"
      aria-selected="${tab === "code"}" aria-controls="explanation-panel-code">Код</button>
    <button class="explanation-tab${tab === "phrases" ? " is-active" : ""}" role="tab" type="button"
      id="explanation-tab-phrases" data-action="explanation-tab" data-tab="phrases"
      aria-selected="${tab === "phrases"}" aria-controls="explanation-panel-phrases">Фразы</button>
  </div>`;

/* ---------- Хаб ---------- */

const setRow = (set, index) => `
  <button class="task-row${set.status === "done" ? " task-row--solved" : ""}"
    data-action="open-explanation-set" data-set="${set.id}" type="button"
    aria-label="${escapeHtml(`${set.title}, набор ${index + 1} из ${EXPLANATION_SETS.length}, терминов ${set.total}, освоено ${set.mastered}, ${SET_STATUS[set.status]}, открыть`)}">
    <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
    <span class="task-row__body">
      <span class="task-row__title">${escapeHtml(set.title)}</span>
      <span class="task-row__meta">${set.total} ${plural(set.total, "термин", "термина", "терминов")} · ${set.mastered} / ${set.total} · ${SET_STATUS[set.status]}</span>
    </span>
    <span class="task-row__arrow">→</span>
  </button>`;

const termsPanel = (progress, total) => {
  const continueSet = progress.sets.find((set) => set.id === progress.continueSetId) || progress.sets[0];
  const verb = progress.overall === 0 ? "Начать" : progress.overall === total ? "Повторить" : "Продолжить";

  return `
  <section class="explanation-panel" role="tabpanel" id="explanation-panel-terms" aria-labelledby="explanation-tab-terms">
    ${progressBar(progress.overall, total, "Термины", progress.overall === total ? " block-progress--complete" : "")}
    <p class="block-note" role="note">Свободный режим: все наборы открыты, ошибки ничего не блокируют. Прогресс хранится на этом устройстве.</p>

    <div class="explanation-primary">
      <button class="btn btn--primary" data-action="open-explanation-set" data-set="${continueSet.id}" type="button">
        ${verb}: ${escapeHtml(continueSet.title)}
      </button>
    </div>

    <section class="block-group">
      <h2 class="section-title section-title--solo"><span>Наборы</span><span>свободный доступ</span></h2>
      <p class="task-list__note">Набор пройден, когда все его термины отвечены верно хотя бы раз; ошибки не блокируют.</p>
      <section class="task-list">${progress.sets.map(setRow).join("")}</section>
    </section>

    <div class="explanation-all">
      <button class="btn" data-action="open-explanation-all" type="button">Все термины</button>
      <p class="task-list__note">10 случайных из ${total}, можно повторять.</p>
    </div>
  </section>`;
};

export const renderExplanationHub = ({ app, state }) => {
  const tab =
    state && state.explanationTab === "code"
      ? "code"
      : state && state.explanationTab === "phrases"
        ? "phrases"
        : "terms";
  const progress = explanationProgress(loadExplanation());
  const total = EXPLANATION_TERMS.length;
  const sets = EXPLANATION_SETS.length;

  app.innerHTML = `
    <section class="explanation-hub">
      <header class="lecture-head">
        <p class="lecture-kicker">Дополнительно · после лекции ${EXPLANATION_AFTER_LECTURE_ID + 1}</p>
        <h1 class="lecture-title">Объяснение кода</h1>
        <p class="lecture-desc">Как называть вещи в коде и понимать чужие примеры.</p>
        <div class="lecture-meta">
          <span>${total} ${plural(total, "термин", "термина", "терминов")}</span>
          <span>${sets} ${plural(sets, "набор", "набора", "наборов")}</span>
          <span>${EXPLANATION_CODE_EXERCISES.length} ${plural(EXPLANATION_CODE_EXERCISES.length, "сниппет", "сниппета", "сниппетов")}</span>
          <span>${EXPLANATION_PHRASES.length} ${plural(EXPLANATION_PHRASES.length, "фраза", "фразы", "фраз")}</span>
        </div>
      </header>

      ${previewNote()}
      ${tabsHtml(tab)}
      ${
        tab === "phrases"
          ? renderExplanationPhrasePanel(state)
          : tab === "code"
            ? renderExplanationCodePanel()
            : termsPanel(progress, total)
      }
    </section>`;
};

/* ---------- Сессия ---------- */

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.explanationChecked) {
    if (state.explanationSelected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (state.explanationSkipped) return classes.join(" ");
  if (option.ok) classes.push("is-correct");
  else if (state.explanationSelected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

const feedbackHtml = (state, question) => {
  if (!state.explanationChecked) return "";
  const correctText = question.options[question.correctIndex].text;
  if (state.explanationSkipped) {
    return `
      <div class="feedback">
        <div class="feedback__head"><span class="feedback__status">Пропущено</span></div>
        <div class="feedback__answer">
          <span class="feedback__label">Определение</span>
          <p>${escapeHtml(correctText)}</p>
        </div>
      </div>`;
  }
  const answer = state.explanationAnswers[state.explanationIndex];
  const ok = Boolean(answer && answer.ok);
  return `
    <div class="feedback ${ok ? "is-ok" : "is-bad"}">
      <div class="feedback__head"><span class="feedback__status">${ok ? "Верно" : "Неверно"}</span></div>
      <div class="feedback__answer">
        <span class="feedback__label">Определение</span>
        <p>${escapeHtml(correctText)}</p>
      </div>
    </div>`;
};

const renderSessionSummary = ({ app, state }) => {
  const summary = explanationSummary(state.explanationAnswers);
  const progress = explanationProgress(loadExplanation());
  const label = sessionLabel(state.explanationSet);
  const complete = summary.correct === summary.total && summary.total > 0;
  const allDone = progress.overall === progress.total;
  const nextSet = explanationSet(explanationNextSetId(state.explanationSet));

  app.innerHTML = `
    <section class="explanation-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Набор пройден · ${escapeHtml(label)}</p>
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
          ? `Все ${progress.total} терминов разобраны.`
          : "Ошибки не блокируют: набор можно пройти ещё раз или открыть другой — доступ свободный."
      }</p>

      <div class="explanation-summary__actions">
        <button class="btn btn--primary" data-action="explanation-retry" type="button">Ещё раз</button>
        ${
          state.explanationSet === "all"
            ? ""
            : `<button class="btn" data-action="explanation-next-set" type="button">Следующий набор: ${escapeHtml(nextSet ? nextSet.title : "")} →</button>`
        }
        <button class="btn" data-action="explanation-hub" type="button">К наборам</button>
      </div>
    </section>`;
};

export const renderExplanationSession = ({ app, state }) => {
  if (state.explanationFinished) {
    renderSessionSummary({ app, state });
    return;
  }

  const question = state.explanationQueue[state.explanationIndex];
  if (!question) {
    app.innerHTML = `
      <section class="explanation-session">
        <div class="lecture-locked">Сессия не найдена — вернись к наборам.</div>
        <button class="btn" data-action="explanation-hub" type="button">К наборам</button>
      </section>`;
    return;
  }

  const total = state.explanationQueue.length;
  const percent = Math.round(((state.explanationIndex + 1) / total) * 100);
  const last = state.explanationIndex === total - 1;
  const options = question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}"
              data-action="explanation-select"
              data-index="${index}"
              aria-pressed="${state.explanationSelected === index}"
              ${state.explanationChecked ? "disabled" : ""}>
        <span class="option__key"><span>${LETTERS[index]}</span></span>
        <span class="option__text">${escapeHtml(option.text)}</span>
      </button>`
    )
    .join("");

  const actionButton = state.explanationChecked
    ? `<button class="btn btn--primary" data-action="explanation-next" type="button">${last ? "Результат" : "Далее"} →</button>`
    : `<button class="btn btn--primary" data-action="explanation-check" type="button" ${state.explanationSelected === null ? "disabled" : ""}>Ответить</button>`;

  app.innerHTML = `
    <section class="explanation-session">
      ${previewNote()}
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Термин ${state.explanationIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">Термин</div>
        <h2 class="question__text" tabindex="-1">${escapeHtml(question.prompt)}</h2>
        <div class="options">${options}</div>
        ${feedbackHtml(state, question)}
      </section>

      <div class="actions explanation-actions">
        ${
          state.explanationChecked
            ? actionButton
            : `<button class="btn" data-action="explanation-skip" type="button">Пропустить</button>${actionButton}`
        }
      </div>
    </section>`;
};
