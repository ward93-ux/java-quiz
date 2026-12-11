/* Экраны «Разбора»: hub без вкладок, экран раздела и сессия терминов.
   Разделы «Код» и «Фразы» — отдельные панели из screens/explanation-code.js
   и screens/explanation-phrase.js; экран раздела выбирает нужную. */

import { EXPLANATION_SETS, EXPLANATION_TERMS } from "../explanation-content.js?v=0.266";
import {
  explanationNextSetId,
  explanationProgress,
  explanationSet,
  explanationSummary,
  isExplanationPreview,
} from "../explanation-state.js?v=0.266";
import {
  EXPLANATION_SECTIONS,
  explanationHubModel,
  explanationSection,
  normalizeExplanationSection,
} from "../explanation-hub.js?v=0.266";
import { loadExplanation } from "../storage.js?v=0.266";
import { escapeHtml, plural } from "../util.js?v=0.266";
import { progressBar, renderExplanationCodeSection } from "./explanation-code.js?v=0.266";
import { renderExplanationPhraseSection } from "./explanation-phrase.js?v=0.266";

const LETTERS = ["A", "B", "C", "D"];
const MIXED_SIZE = 7;

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const SET_STATUS = { none: "не начат", progress: "в процессе", done: "пройден" };

const sessionLabel = (setId) =>
  setId === "all" ? "Все термины" : (explanationSet(setId) || EXPLANATION_SETS[0]).title;

/* ---------- Hub ---------- */

const SECTION_ICONS = { terms: "A", code: "&lt;/&gt;", phrases: "≡" };

const sectionCard = (section, entry) => {
  const mastered = section.progressFn(entry);
  const percent = entry.total > 0 ? Math.round((mastered / entry.total) * 100) : 0;
  const units = plural(entry.unitsCount, ...section.unitForms);
  const aria = `${section.title}: ${mastered} из ${entry.total}, ${entry.unitsCount} ${units}, открыть раздел`;

  return `
    <button class="section-card" data-action="open-explanation-section" data-section="${section.id}"
      type="button" aria-label="${escapeHtml(aria)}">
      <span class="section-card__icon" aria-hidden="true">${SECTION_ICONS[section.id] || "•"}</span>
      <span class="section-card__body">
        <span class="section-card__title">${escapeHtml(section.title)}</span>
        <span class="section-card__meta">${mastered} из ${entry.total} · ${entry.unitsCount} ${units}</span>
        <span class="section-card__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
      </span>
      <span class="section-card__arrow" aria-hidden="true">→</span>
    </button>`;
};

export const renderExplanationHub = ({ app, state }) => {
  const model = explanationHubModel();
  const done = Math.max(0, Math.min(MIXED_SIZE, Number(state && state.explanationMixedDone) || 0));

  app.innerHTML = `
    <section class="explanation-hub">
      ${previewNote()}
      <header class="explanation-hero">
        <p class="lecture-kicker">Разбор · сегодня</p>
        <h1 class="explanation-hero__title" tabindex="-1" data-screen-focus>Один план на сегодня</h1>
        <p class="explanation-hero__lead">Короткая тренировка по коду — всего 5 минут.</p>
        <div class="explanation-hero__card">
          <p class="explanation-hero__eyebrow">5 минут сегодня</p>
          <h2 class="explanation-hero__headline">Смешанная тренировка</h2>
          <p class="explanation-hero__desc">3 термина · 1 разбор кода · 3 ситуации. Всё понемногу</p>
          <div class="explanation-hero__bottom">
            <span class="explanation-hero__meta">~5 минут · ${done} / ${MIXED_SIZE}</span>
            <button class="btn btn--primary explanation-hero__start" data-action="open-explanation-mixed" type="button"
              aria-label="Начать смешанную тренировку">Начать →</button>
          </div>
        </div>
      </header>

      ${model.due.total ? `
        <button class="explanation-due" data-action="open-explanation-srs" type="button"
          aria-label="Пора повторить: ${model.due.total}">
          <span class="explanation-due__icon" aria-hidden="true">↻</span>
          <span class="explanation-due__body">
            <span class="explanation-due__title">Пора повторить</span>
            <span class="explanation-due__meta">${[
              model.due.terms ? `${model.due.terms} ${plural(model.due.terms, "термин", "термина", "терминов")}` : "",
              model.due.phrases ? `${model.due.phrases} ${plural(model.due.phrases, "фраза", "фразы", "фраз")}` : "",
              model.due.code ? `${model.due.code} ${plural(model.due.code, "разбор", "разбора", "разборов")}` : "",
            ].filter(Boolean).join(" · ")}</span>
          </span>
          <span class="explanation-due__count">${model.due.total}</span>
          <span class="explanation-due__arrow" aria-hidden="true">→</span>
        </button>` : ""}

      <section class="block-group">
        <h2 class="section-title section-title--solo"><span>Разделы</span><span>свободный доступ</span></h2>
        <div class="explanation-section-cards">
          ${EXPLANATION_SECTIONS.map((section) => sectionCard(section, model[section.id])).join("")}
        </div>
      </section>

      <div class="explanation-guide block-note" role="note">
        <span class="explanation-guide__icon" aria-hidden="true">i</span>
        <div class="explanation-guide__body">
          <p class="explanation-guide__text"><b>Свободный режим.</b> Выбери раздел, пройди короткую порцию и возвращайся к слабым местам. Прогресс хранится на устройстве.</p>
          <p class="explanation-guide__steps">
            <span>термины</span><span aria-hidden="true">→</span><span>код</span><span aria-hidden="true">→</span><span>фразы</span><span aria-hidden="true">→</span><span>повторение</span>
          </p>
        </div>
      </div>
    </section>`;
};

/* ---------- Экран раздела ---------- */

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

const renderTermsSection = ({ app }) => {
  const progress = explanationProgress(loadExplanation());
  const total = EXPLANATION_TERMS.length;
  const section = explanationSection("terms");
  const continueSet = progress.sets.find((set) => set.id === progress.continueSetId) || progress.sets[0];

  app.innerHTML = `
    <section class="explanation-section explanation-terms-section">
      ${previewNote()}
      <header class="lecture-head">
        <p class="lecture-kicker">Разбор · Термины</p>
        <h1 class="lecture-title" tabindex="-1" data-screen-focus>Термины</h1>
        <p class="lecture-desc">${total} ${plural(total, "термин", "термина", "терминов")} в ${section.count} ${plural(section.count, ...section.unitForms)}: как называть вещи в коде.</p>
      </header>

      ${progressBar(progress.overall, total, "Термины", progress.overall === total ? " block-progress--complete" : "")}
      <p class="block-note" role="note">Свободный режим: все наборы открыты, ошибки ничего не блокируют. Прогресс хранится на этом устройстве.</p>

      <div class="explanation-primary">
        <button class="btn btn--primary" data-action="open-explanation-set" data-set="${continueSet.id}" type="button">
          Продолжить: ${escapeHtml(continueSet.title)}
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

export const renderExplanationSection = ({ app, state }) => {
  const section =
    normalizeExplanationSection(state && state.explanationSection) || "terms";
  if (section === "code") {
    renderExplanationCodeSection({ app });
    return;
  }
  if (section === "phrases") {
    renderExplanationPhraseSection({ app, state });
    return;
  }
  renderTermsSection({ app });
};

/* ---------- Сессия терминов ---------- */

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
      <p class="phrase-session__kicker">${escapeHtml(sessionLabel(state.explanationSet))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Термин ${state.explanationIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">Термин</div>
        <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.prompt)}</h2>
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
