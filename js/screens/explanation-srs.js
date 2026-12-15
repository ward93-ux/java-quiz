/* Экран SRS-повторения «Разбора»: просроченные термины/код/ситуации,
   фидбэк с датой следующего повтора и сводка. */

import { isExplanationPreview } from "../explanation-state.js?v=0.310";
import { explanationSrsSummary } from "../explanation-srs-state.js?v=0.310";
import { explanationSrsDue, loadExplanationSrs } from "../storage.js?v=0.310";
import { escapeHtml } from "../util.js?v=0.310";
import { planHeaderHtml, planStepLabel } from "../plan-run-ui.js?v=0.310";
import { progressBar } from "./explanation-code.js?v=0.310";

const LETTERS = ["A", "B", "C", "D"];
const BUCKET = { term: "terms", code: "code", situation: "phrases" };
const KIND_TITLE = { term: "Термин", code: "Код", situation: "Ситуация" };

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.explanationSrsChecked) {
    if (state.explanationSrsSelected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (state.explanationSrsSkipped) return classes.join(" ");
  if (option.ok) classes.push("is-correct");
  else if (state.explanationSrsSelected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

const optionsHtml = (state, question) =>
  question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}"
              data-action="explanation-srs-select"
              data-index="${index}"
              aria-pressed="${state.explanationSrsSelected === index}"
              ${state.explanationSrsChecked ? "disabled" : ""}>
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

const nextRepeatText = (question, ok) => {
  const data = loadExplanationSrs();
  const record = data[BUCKET[question.kind]] && data[BUCKET[question.kind]][question[BUCKET[question.kind] === "terms" ? "termId" : BUCKET[question.kind] === "code" ? "exerciseId" : "phraseId"]];
  if (!record || !record.due) return ok ? "Следующий повтор по расписанию." : "Ошибка вернётся на повторение.";
  const minutes = Math.max(1, Math.round((record.due - Date.now()) / 60000));
  if (minutes < 60) return ok ? `Следующий повтор через ${minutes} мин.` : `Ошибка вернётся через ${minutes} мин.`;
  const days = Math.max(1, Math.round(minutes / 1440));
  return ok ? `Следующий повтор через ${days} дн.` : `Ошибка вернётся через ${days} дн.`;
};

const feedbackHtml = (state, question) => {
  if (!state.explanationSrsChecked) return "";
  const answer = state.explanationSrsAnswers[state.explanationSrsIndex];
  const skipped = state.explanationSrsSkipped;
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
      ${skipped ? "" : `<p class="explanation-srs__next">${escapeHtml(nextRepeatText(question, ok))}</p>`}
    </div>`;
};

const reviewNote = (question) =>
  question.needsReview
    ? `<p class="explanation-code-review" role="note">В коде есть закомментированные строки — они не выполняются. Вывод считается для кода в текущем виде; разбор ниже объясняет, что изменится, если их раскомментировать.</p>`
    : "";

const nextDueText = () => {
  const due = explanationSrsDue();
  if (!due.length) return "Следующее повторение — когда появятся просроченные материалы.";
  const minutes = Math.max(1, Math.round((due[0].due - Date.now()) / 60000));
  if (minutes < 60) return `Следующее повторение через ${minutes} мин.`;
  return `Следующее повторение через ${Math.max(1, Math.round(minutes / 1440))} дн.`;
};

const renderSummary = ({ app, state }) => {
  const summary = explanationSrsSummary(state.explanationSrsAnswers);
  const complete = summary.total > 0 && summary.correct === summary.total;
  const breakdown = Object.entries(summary.byKind)
    .filter(([, bucket]) => bucket.total > 0)
    .map(
      ([kind, bucket]) => `
        <li class="explanation-mixed__kind">
          <span>${KIND_TITLE[kind] || kind}</span>
          <span>${bucket.correct} / ${bucket.total}</span>
        </li>`
    )
    .join("");

  app.innerHTML = `
    <section class="explanation-session explanation-srs-session explanation-summary">
      ${previewNote()}
      <header class="lecture-head">
        <p class="lecture-kicker">Повторение завершено</p>
        <h1 class="lecture-title">${summary.correct} из ${summary.total}</h1>
        <div class="lecture-meta">
          <span>верно ${summary.correct}</span>
          <span>ошибок ${summary.wrong}</span>
          <span>пропущено ${summary.skipped}</span>
        </div>
      </header>
      ${progressBar(summary.correct, summary.total, "Верно", complete ? " block-progress--complete" : "")}
      <ul class="explanation-mixed__breakdown" aria-label="Разбивка по видам">${breakdown}</ul>
      <p class="block-note" role="note">${escapeHtml(nextDueText())}</p>
      <div class="explanation-summary__actions">
        <button class="btn btn--primary" data-action="explanation-srs-hub" type="button">К разделам</button>
        <button class="btn" data-action="explanation-srs-home" type="button">На главную</button>
      </div>
    </section>`;
};

export const renderExplanationSrsSession = ({ app, state }) => {
  /* #128: в плане нет сводки пункта — она физически не рисуется. */
  const planMode = state.explanationSrsReturnTo === "plan" && Boolean(state.planRun);
  if (state.explanationSrsFinished && !planMode) {
    renderSummary({ app, state });
    return;
  }

  const question = state.explanationSrsQueue[state.explanationSrsIndex];
  if (!question) {
    app.innerHTML = `
      <section class="explanation-session explanation-srs-session">
        <div class="lecture-locked">Повторять пока нечего — вернись к разбору.</div>
        <button class="btn" data-action="explanation-srs-hub" type="button">К разделам</button>
      </section>`;
    return;
  }

  const total = state.explanationSrsQueue.length;
  const percent = Math.round(((state.explanationSrsIndex + 1) / total) * 100);
  const last = state.explanationSrsIndex === total - 1;
  const actionButton = state.explanationSrsChecked
    ? `<button class="btn btn--primary" data-action="explanation-srs-next" type="button">${
        planMode ? planStepLabel(state.planRun) : last ? "Результат" : "Далее →"
      }</button>`
    : `<button class="btn btn--primary" data-action="explanation-srs-check" type="button" ${state.explanationSrsSelected === null ? "disabled" : ""}>Ответить</button>`;

  const prompt =
    question.kind === "code"
      ? `<pre class="code-block"><code>${escapeHtml(question.code)}</code></pre>
         <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.prompt)}</h2>
         ${reviewNote(question)}`
      : question.kind === "situation"
        ? `<h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.situation)}</h2>
           <p class="explanation-phrase-prompt">${escapeHtml(question.prompt)}</p>`
        : `<h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.prompt)}</h2>`;

  const head = planMode
    ? planHeaderHtml(state.planRun)
    : `<p class="phrase-session__kicker">Повторение · ${total}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">${state.explanationSrsIndex + 1} из ${total} · ${escapeHtml(KIND_TITLE[question.kind])}</span>
      </div>`;

  app.innerHTML = `
    <section class="explanation-session explanation-srs-session${question.kind === "code" ? " explanation-code-session" : ""}${planMode ? " plan-item-screen" : ""}">
      ${previewNote()}
      ${head}

      <section class="question">
        <div class="question__tag">${escapeHtml(question.kindLabel)} · повторение</div>
        ${prompt}
        <div class="options">${optionsHtml(state, question)}</div>
        ${feedbackHtml(state, question)}
      </section>

      <div class="actions explanation-actions${planMode ? " plan-bar" : ""}">
        ${
          state.explanationSrsChecked
            ? actionButton
            : planMode
              ? actionButton
              : `<button class="btn" data-action="explanation-srs-skip" type="button">Пропустить</button>${actionButton}`
        }
      </div>
    </section>`;
};
