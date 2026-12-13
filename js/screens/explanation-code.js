/* Экран раздела «Код» и экран сессии: разбор сниппета.
   Переиспользует компоненты и токены тем «Разбора»/квиза: progressBar,
   option, feedback, code-block. Код, output и lines экранируются. */

import {
  EXPLANATION_CODE_SETS,
} from "../explanation-code-content.js?v=0.296";
import {
  explanationCodeNextSetId,
  explanationCodeProgress,
  explanationCodeSet,
  explanationCodeSummary,
} from "../explanation-code-state.js?v=0.296";
import { loadExplanationCode } from "../storage.js?v=0.296";
import { escapeHtml, plural } from "../util.js?v=0.296";
import { isExplanationPreview } from "../explanation-state.js?v=0.296";
import { planHeaderHtml, planStepLabel } from "../plan-run-ui.js?v=0.296";

const LETTERS = ["A", "B", "C", "D"];

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const SET_STATUS = { none: "не начат", progress: "в процессе", done: "пройден" };

export const progressBar = (value, total, label, extraClass = "") => {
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

/* ---------- Экран раздела «Код» ---------- */

const setRow = (set, index) => {
  const percent = set.total > 0 ? Math.round((set.mastered / set.total) * 100) : 0;
  return `
  <button class="task-row${set.status === "done" ? " task-row--solved" : ""}"
    data-action="open-explanation-code-set" data-set="${set.id}" type="button"
    aria-label="${escapeHtml(`${set.title}, сессия ${index + 1} из ${EXPLANATION_CODE_SETS.length}, сниппетов ${set.total}, освоено ${set.mastered}, ${SET_STATUS[set.status]}, открыть`)}">
    <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
    <span class="task-row__body">
      <span class="task-row__title">${escapeHtml(set.title)}</span>
      <span class="task-row__meta">${set.total} ${plural(set.total, "сниппет", "сниппета", "сниппетов")} · ${set.mastered} / ${set.total} · ${SET_STATUS[set.status]}</span>
      <span class="task-row__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
    </span>
    <span class="task-row__arrow">→</span>
  </button>`;
};

export const renderExplanationCodeSection = ({ app }) => {
  const progress = explanationCodeProgress(loadExplanationCode());
  const total = progress.total;
  const complete = progress.overall === total;
  const continueSet = progress.sets.find((set) => set.id === progress.continueSetId) || progress.sets[0];
  const verb = progress.overall === 0 ? "Начать" : complete ? "Повторить" : "Продолжить";

  app.innerHTML = `
    <section class="explanation-section explanation-code-panel">
      ${previewNote()}
      <header class="lecture-head">
        <p class="lecture-kicker">Разбор · Код</p>
        <h1 class="lecture-title" tabindex="-1" data-screen-focus>Код</h1>
        <p class="lecture-desc">${total} ${plural(total, "сниппет", "сниппета", "сниппетов")} в ${EXPLANATION_CODE_SETS.length} ${plural(EXPLANATION_CODE_SETS.length, "сессии", "сессиях", "сессий")}: что выведет программа и почему.</p>
      </header>

      ${progressBar(progress.overall, total, "Код", complete ? " block-progress--complete" : "")}
      <p class="block-note" role="note">Свободный режим: все три сессии открыты, ошибки ничего не блокируют. Прогресс хранится на этом устройстве.</p>

      <div class="explanation-primary">
        <button class="btn btn--primary" data-action="open-explanation-code-set" data-set="${continueSet.id}" type="button">
          ${verb}: ${escapeHtml(continueSet.title)}
        </button>
        <button class="btn" data-action="open-explanation-code-lines" data-set="${continueSet.id}" type="button">
          Разбор по строкам →
        </button>
      </div>

      <section class="block-group">
        <h2 class="section-title section-title--solo"><span>Сессии</span><span>свободный доступ</span></h2>
        <p class="task-list__note">Сессия пройдена, когда все её сниппеты отвечены верно хотя бы раз; ошибки не блокируют.</p>
        <section class="task-list">${progress.sets.map(setRow).join("")}</section>
      </section>
    </section>`;
};

/* ---------- Сессия ---------- */

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.explanationCodeChecked) {
    if (state.explanationCodeSelected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (state.explanationCodeSkipped) return classes.join(" ");
  if (option.ok) classes.push("is-correct");
  else if (state.explanationCodeSelected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

const linesHtml = (question) => {
  if (!question.lines.length) return "";
  const items = question.lines
    .map((line) =>
      line.code
        ? `<li><code>${escapeHtml(line.code)}</code><span>${escapeHtml(line.text)}</span></li>`
        : `<li><span>${escapeHtml(line.text)}</span></li>`
    )
    .join("");
  return `
    <div class="feedback__lines">
      <span class="feedback__label">Разбор по строкам</span>
      <ol class="explanation-code-lines">${items}</ol>
    </div>`;
};

const feedbackHtml = (state, question) => {
  if (!state.explanationCodeChecked) return "";

  const answer = state.explanationCodeAnswers[state.explanationCodeIndex];
  const skipped = state.explanationCodeSkipped;
  const ok = Boolean(answer && answer.ok);
  const status = skipped ? "Пропущено" : ok ? "Верно" : "Неверно";
  const modifier = skipped ? "" : ok ? " is-ok" : " is-bad";

  if (question.variant === "lines") {
    return `
      <div class="feedback${modifier}">
        <div class="feedback__head"><span class="feedback__status">${status}</span></div>
        <div class="feedback__answer">
          <span class="feedback__label">Выделенная строка</span>
          <pre class="feedback__pre">${escapeHtml(question.highlightCode || "")}</pre>
        </div>
        <div class="feedback__answer">
          <span class="feedback__label">Что она делает</span>
          <p>${escapeHtml((correctOption(question) || {}).text || "")}</p>
        </div>
        ${linesHtml(question)}
      </div>`;
  }

  return `
    <div class="feedback${modifier}">
      <div class="feedback__head"><span class="feedback__status">${status}</span></div>
      <div class="feedback__answer">
        <span class="feedback__label">Вывод программы</span>
        <pre class="feedback__pre">${escapeHtml(question.output)}</pre>
      </div>
      ${linesHtml(question)}
    </div>`;
};

const correctOption = (question) =>
  question.options[question.correctIndex] || question.options.find((option) => option.ok) || null;

const codeWithHighlight = (question) => {
  if (question.variant !== "lines" || question.highlightIndex < 0) {
    return `<pre class="code-block"><code>${escapeHtml(question.code)}</code></pre>`;
  }
  const lines = String(question.code || "").split("\n");
  const html = lines
    .map((line, index) =>
      index === question.highlightIndex
        ? `<mark class="code-line-mark">${escapeHtml(line)}</mark>`
        : escapeHtml(line)
    )
    .join("\n");
  return `<pre class="code-block code-block--lines"><code>${html}</code></pre>`;
};

const reviewNote = (question) =>
  question.needsReview
    ? `<p class="explanation-code-review" role="note">В коде есть закомментированные строки — они не выполняются. Вывод считается для кода в текущем виде; разбор ниже объясняет, что изменится, если их раскомментировать.</p>`
    : "";

/* Подпись сессии вместо шапки: «Сессия 2 · что выведет» (ADR-114, этап 4) */
const sessionKicker = (state) => {
  const set = explanationCodeSet(state.explanationCodeSet);
  const name = set ? set.title : "Сессия";
  const lines = state.explanationCodeVariant === "lines";
  return `${name} · ${lines ? "по строкам" : "что выведет"}`;
};

const renderSessionSummary = ({ app, state }) => {
  const summary = explanationCodeSummary(state.explanationCodeAnswers);
  const progress = explanationCodeProgress(loadExplanationCode());
  const set = explanationCodeSet(state.explanationCodeSet);
  const label = set ? set.title : "Сессия";
  const complete = summary.correct === summary.total && summary.total > 0;
  const allDone = progress.overall === progress.total;
  const nextSet = explanationCodeSet(explanationCodeNextSetId(state.explanationCodeSet));

  app.innerHTML = `
    <section class="explanation-session explanation-code-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">${state.explanationCodeVariant === "lines" ? "Разбор по строкам" : "Сессия пройдена"} · ${escapeHtml(label)}</p>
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
          ? `Все ${progress.total} сниппетов разобраны.`
          : "Ошибки не блокируют: сессию можно пройти ещё раз или открыть другую — доступ свободный."
      }</p>

      <div class="explanation-summary__actions">
        <button class="btn btn--primary" data-action="explanation-code-retry" type="button">Ещё раз</button>
        ${
          nextSet
            ? `<button class="btn" data-action="explanation-code-next-set" type="button">Следующая сессия: ${escapeHtml(nextSet.title)} →</button>`
            : ""
        }
        <button class="btn" data-action="explanation-code-hub" type="button">К сессиям</button>
      </div>
    </section>`;
};

export const renderExplanationCodeSession = ({ app, state }) => {
  /* #128: в плане сводка сессии не рисуется. */
  const planMode = state.explanationCodeReturnTo === "plan" && Boolean(state.planRun);
  if (state.explanationCodeFinished && !planMode) {
    renderSessionSummary({ app, state });
    return;
  }

  const question = state.explanationCodeQueue[state.explanationCodeIndex];
  if (!question) {
    app.innerHTML = `
      <section class="explanation-session explanation-code-session">
        <div class="lecture-locked">Сессия не найдена — вернись к разбору.</div>
        <button class="btn" data-action="explanation-code-hub" type="button">К сессиям</button>
      </section>`;
    return;
  }

  const total = state.explanationCodeQueue.length;
  const percent = Math.round(((state.explanationCodeIndex + 1) / total) * 100);
  const last = state.explanationCodeIndex === total - 1;

  const options = question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}"
              data-action="explanation-code-select"
              data-index="${index}"
              aria-pressed="${state.explanationCodeSelected === index}"
              ${state.explanationCodeChecked ? "disabled" : ""}>
        <span class="option__key"><span>${LETTERS[index]}</span></span>
        <span class="option__text">${escapeHtml(option.text)}</span>
      </button>`
    )
    .join("");

  const actionButton = state.explanationCodeChecked
    ? `<button class="btn btn--primary" data-action="explanation-code-next" type="button">${
        planMode ? planStepLabel(state.planRun) : last ? "Результат" : "Далее →"
      }</button>`
    : `<button class="btn btn--primary" data-action="explanation-code-check" type="button" ${state.explanationCodeSelected === null ? "disabled" : ""}>Ответить</button>`;

  const head = planMode
    ? planHeaderHtml(state.planRun)
    : `<p class="phrase-session__kicker">${escapeHtml(sessionKicker(state))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Код ${state.explanationCodeIndex + 1} из ${total}</span>
      </div>`;

  app.innerHTML = `
    <section class="explanation-session explanation-code-session${planMode ? " plan-item-screen" : ""}">
      ${previewNote()}
      ${head}

      <section class="question">
        <div class="question__tag">${question.variant === "lines" ? "Строка кода" : "Код"}</div>
        ${codeWithHighlight(question)}
        <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.prompt)}</h2>
        ${reviewNote(question)}
        <div class="options">${options}</div>
        ${feedbackHtml(state, question)}
      </section>

      <div class="actions explanation-actions${planMode ? " plan-bar" : ""}">
        ${
          state.explanationCodeChecked
            ? actionButton
            : planMode
              ? actionButton
              : `<button class="btn" data-action="explanation-code-skip" type="button">Пропустить</button>${actionButton}`
        }
      </div>
    </section>`;
};
