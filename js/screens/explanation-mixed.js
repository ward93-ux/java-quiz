/* Экран смешанной мини-сессии «5 минут»: 7 шагов (3 термина → 1 код →
   3 ситуации) и сводка. Переиспользует существующие билдеры вопросов и
   разметку option/feedback/code-block. Ничего не пишет в storage. */

import {
  EXPLANATION_MIXED_KIND_GROUPS,
  EXPLANATION_MIXED_SIZE,
  explanationMixedSummary,
} from "../explanation-mixed-state.js?v=0.205";
import { isExplanationPreview } from "../explanation-state.js?v=0.205";
import { escapeHtml } from "../util.js?v=0.205";
import { progressBar } from "./explanation-code.js?v=0.205";

const LETTERS = ["A", "B", "C", "D"];

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.explanationMixedChecked) {
    if (state.explanationMixedSelected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (state.explanationMixedSkipped) return classes.join(" ");
  if (option.ok) classes.push("is-correct");
  else if (state.explanationMixedSelected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

const optionsHtml = (state, question) =>
  question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}"
              data-action="explanation-mixed-select"
              data-index="${index}"
              aria-pressed="${state.explanationMixedSelected === index}"
              ${state.explanationMixedChecked ? "disabled" : ""}>
        <span class="option__key"><span>${LETTERS[index]}</span></span>
        <span class="option__text">${escapeHtml(option.text)}</span>
      </button>`
    )
    .join("");

const linesHtml = (question) => {
  if (!question.lines || !question.lines.length) return "";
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

const correctOption = (question) =>
  question.options[question.correctIndex] || question.options.find((option) => option.ok) || null;

const feedbackHtml = (state, question) => {
  if (!state.explanationMixedChecked) return "";
  const answer = state.explanationMixedAnswers[state.explanationMixedIndex];
  const skipped = state.explanationMixedSkipped;
  const ok = Boolean(answer && answer.ok);
  const status = skipped ? "Пропущено" : ok ? "Верно" : "Неверно";
  const modifier = skipped ? "" : ok ? " is-ok" : " is-bad";

  let body = "";
  if (question.kind === "code") {
    body = `
      <div class="feedback__answer">
        <span class="feedback__label">Вывод программы</span>
        <pre class="feedback__pre">${escapeHtml(question.output)}</pre>
      </div>
      ${linesHtml(question)}`;
  } else if (question.kind === "situation") {
    const option = correctOption(question);
    body = `
      <div class="feedback__answer">
        <span class="feedback__label">Фраза</span>
        <p>${escapeHtml(option ? option.text : question.text)}</p>
      </div>
      <div class="feedback__answer">
        <span class="feedback__label">Группа</span>
        <p>${escapeHtml(question.groupTitle)}</p>
      </div>`;
  } else {
    body = `
      <div class="feedback__answer">
        <span class="feedback__label">Определение</span>
        <p>${escapeHtml((correctOption(question) || {}).text || "")}</p>
      </div>`;
  }

  return `
    <div class="feedback${modifier}">
      <div class="feedback__head"><span class="feedback__status">${status}</span></div>
      ${body}
    </div>`;
};

const reviewNote = (question) =>
  question.needsReview
    ? `<p class="explanation-code-review" role="note">В коде есть закомментированные строки — они не выполняются. Вывод считается для кода в текущем виде; разбор ниже объясняет, что изменится, если их раскомментировать.</p>`
    : "";

const renderSummary = ({ app, state }) => {
  const summary = explanationMixedSummary(state.explanationMixedAnswers);
  const complete = summary.correct === summary.total && summary.total > 0;

  const breakdown = Object.entries(summary.byKind)
    .filter(([, bucket]) => bucket.total > 0)
    .map(
      ([kind, bucket]) => `
        <li class="explanation-mixed__kind">
          <span>${escapeHtml(EXPLANATION_MIXED_KIND_GROUPS[kind] || kind)}</span>
          <span>${bucket.correct} / ${bucket.total}</span>
        </li>`
    )
    .join("");

  app.innerHTML = `
    <section class="explanation-session explanation-mixed-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Смешанная тренировка пройдена</p>
        <h1 class="lecture-title">Верно ${summary.correct} из ${summary.total}</h1>
        <div class="lecture-meta">
          <span>верно ${summary.correct}</span>
          <span>ошибок ${summary.wrong}</span>
          <span>пропущено ${summary.skipped}</span>
        </div>
      </header>

      ${previewNote()}
      ${progressBar(summary.correct, summary.total, "Верно", complete ? " block-progress--complete" : "")}
      <ul class="explanation-mixed__breakdown" aria-label="Разбивка по видам">${breakdown}</ul>
      <p class="block-note" role="note">Прогресс мини-сессии не сохраняется: это разминка на пять минут.</p>

      <div class="explanation-summary__actions">
        <button class="btn btn--primary" data-action="explanation-mixed-retry" type="button">Ещё 5 минут</button>
        <button class="btn" data-action="explanation-mixed-hub" type="button">К разделам</button>
        <button class="btn" data-action="explanation-mixed-home" type="button">На главную</button>
      </div>
    </section>`;
};

export const renderExplanationMixedSession = ({ app, state }) => {
  if (state.explanationMixedFinished) {
    renderSummary({ app, state });
    return;
  }

  const question = state.explanationMixedQueue[state.explanationMixedIndex];
  if (!question) {
    app.innerHTML = `
      <section class="explanation-session explanation-mixed-session">
        <div class="lecture-locked">Сессия не найдена — вернись к разбору.</div>
        <button class="btn" data-action="explanation-mixed-hub" type="button">К разделам</button>
      </section>`;
    return;
  }

  const total = state.explanationMixedQueue.length || EXPLANATION_MIXED_SIZE;
  const percent = Math.round(((state.explanationMixedIndex + 1) / total) * 100);
  const last = state.explanationMixedIndex === total - 1;

  const actionButton = state.explanationMixedChecked
    ? `<button class="btn btn--primary" data-action="explanation-mixed-next" type="button">${last ? "Результат" : "Далее"} →</button>`
    : `<button class="btn btn--primary" data-action="explanation-mixed-check" type="button" ${state.explanationMixedSelected === null ? "disabled" : ""}>Ответить</button>`;

  const prompt =
    question.kind === "code"
      ? `<pre class="code-block"><code>${escapeHtml(question.code)}</code></pre>
         <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.prompt)}</h2>
         ${reviewNote(question)}`
      : question.kind === "situation"
        ? `<h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.situation)}</h2>
           <p class="explanation-phrase-prompt">${escapeHtml(question.prompt)}</p>`
        : `<h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.prompt)}</h2>`;

  const sessionClass =
    question.kind === "code" ? " explanation-code-session" : "";

  app.innerHTML = `
    <section class="explanation-session explanation-mixed-session${sessionClass}">
      ${previewNote()}
      <p class="phrase-session__kicker">Смешанная тренировка · 5 минут</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Шаг ${state.explanationMixedIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">${escapeHtml(question.kindLabel)}</div>
        ${prompt}
        <div class="options">${optionsHtml(state, question)}</div>
        ${feedbackHtml(state, question)}
      </section>

      <div class="actions explanation-actions">
        ${
          state.explanationMixedChecked
            ? actionButton
            : `<button class="btn" data-action="explanation-mixed-skip" type="button">Пропустить</button>${actionButton}`
        }
      </div>
    </section>`;
};
