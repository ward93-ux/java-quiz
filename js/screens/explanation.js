/* Экраны «Разбора»: хаб наборов, сессия терминов и сводка.
   Первый прогон — terms-only: код и фразы не выводятся даже заглушками. */

import {
  EXPLANATION_AFTER_LECTURE_ID,
  EXPLANATION_SETS,
  EXPLANATION_TERMS,
} from "../explanation-content.js?v=0.146";
import {
  explanationNextSetId,
  explanationProgress,
  explanationSet,
  explanationSummary,
} from "../explanation-state.js?v=0.146";
import { loadExplanation } from "../storage.js?v=0.146";
import { escapeHtml, plural } from "../util.js?v=0.146";

const LETTERS = ["A", "B", "C", "D"];

const SET_STATUS = { none: "не начат", progress: "в процессе", done: "пройден" };

const sessionLabel = (setId) =>
  setId === "all" ? "Все термины" : (explanationSet(setId) || EXPLANATION_SETS[0]).title;

const progressBar = (value, total, label, extraClass = "") => {
  const percent = total > 0 ? Math.round((value / total) * 100) : 0;
  return `
    <div class="block-progress${extraClass}" aria-label="${escapeHtml(label)}">
      <div class="block-progress__row">
        <span class="block-progress__top">
          <span class="block-progress__label">${escapeHtml(label)}</span>
          <span class="block-progress__value">${value} / ${total}</span>
        </span>
        <span class="block-progress__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
      </div>
    </div>`;
};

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

export const renderExplanationHub = ({ app }) => {
  const progress = explanationProgress(loadExplanation());
  const total = EXPLANATION_TERMS.length;
  const sets = EXPLANATION_SETS.length;
  const continueSet = progress.sets.find((set) => set.id === progress.continueSetId) || progress.sets[0];
  const verb = progress.overall === 0 ? "Начать" : progress.overall === total ? "Повторить" : "Продолжить";
  const complete = progress.overall === total;

  app.innerHTML = `
    <section class="explanation-hub">
      <header class="lecture-head">
        <p class="lecture-kicker">Дополнительно · после лекции ${EXPLANATION_AFTER_LECTURE_ID + 1}</p>
        <h1 class="lecture-title">Объяснение кода</h1>
        <p class="lecture-desc">Как называть вещи в коде и понимать чужие примеры.</p>
        <div class="lecture-meta">
          <span>${total} ${plural(total, "термин", "термина", "терминов")}</span>
          <span>${sets} ${plural(sets, "набор", "набора", "наборов")}</span>
        </div>
      </header>

      ${progressBar(progress.overall, total, "Термины", complete ? " block-progress--complete" : "")}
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
